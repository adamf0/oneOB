use std::time::{Duration, Instant};

use axum::{
    body::Body,
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::{header, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, NaiveDate, NaiveDateTime, TimeZone, Utc};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::QueryBuilder;
use tokio::sync::broadcast::error::RecvError;
use uuid::Uuid;

use crate::{
    auth::{
        generate_project_api_key, hash_password, issue_jwt, normalize_origin, parse_origins,
        verify_jwt, verify_password, AuthUser, Role,
    },
    error::{AppError, AppResult},
    models::{LiveEvent, SessionSummaryView},
    state::AppState,
};

#[derive(Debug, Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub uptime_seconds: u64,
    pub retention_days: i64,
}

pub async fn health(State(state): State<AppState>) -> AppResult<Json<HealthResponse>> {
    sqlx::query("SELECT 1").execute(&state.pool).await?;
    Ok(Json(HealthResponse {
        status: "ok",
        uptime_seconds: state.started_at.elapsed().as_secs(),
        retention_days: state.config.retention_days,
    }))
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
pub struct UserView {
    pub id: String,
    pub email: String,
    pub name: String,
    pub role: Role,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub user: UserView,
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> AppResult<Json<LoginResponse>> {
    let email = req.email.trim().to_lowercase();
    if email.is_empty() || req.password.is_empty() {
        return Err(AppError::BadRequest("Email and password are required".to_string()));
    }

    let row: Option<(String, String, String, String, String, bool, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, email, name, password_hash, role, is_active, created_at FROM users WHERE LOWER(email) = ?",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?;

    let Some((id, db_email, name, password_hash, role_str, is_active, created_at)) = row else {
        return Err(AppError::Unauthorized("Invalid email or password".to_string()));
    };

    if !is_active {
        return Err(AppError::Forbidden("Account is deactivated".to_string()));
    }

    if !verify_password(&req.password, &password_hash) {
        return Err(AppError::Unauthorized("Invalid email or password".to_string()));
    }

    let role = Role::from_db(&role_str);
    let auth_user = AuthUser {
        id: id.clone(),
        email: db_email.clone(),
        name: name.clone(),
        role,
    };
    let token = issue_jwt(&auth_user, &state.config.jwt_secret)?;

    Ok(Json(LoginResponse {
        token,
        user: UserView {
            id,
            email: db_email,
            name,
            role,
            is_active,
            created_at: Utc.from_utc_datetime(&created_at),
        },
    }))
}

pub async fn me(State(state): State<AppState>, user: AuthUser) -> AppResult<Json<UserView>> {
    let (id, email, name, role_str, is_active, created_at): (
        String,
        String,
        String,
        String,
        bool,
        NaiveDateTime,
    ) = sqlx::query_as(
        "SELECT id, email, name, role, is_active, created_at FROM users WHERE id = ?",
    )
    .bind(&user.id)
    .fetch_one(&state.pool)
    .await?;

    Ok(Json(UserView {
        id,
        email,
        name,
        role: Role::from_db(&role_str),
        is_active,
        created_at: Utc.from_utc_datetime(&created_at),
    }))
}

#[derive(Debug, Serialize)]
pub struct ProjectView {
    pub id: String,
    pub name: String,
    pub api_key: String,
    pub allowed_origins: Vec<String>,
    pub retention_days: i32,
    pub session_count: i64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateProjectRequest {
    pub name: String,
    pub allowed_origins: Vec<String>,
    pub retention_days: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProjectRequest {
    pub name: Option<String>,
    pub allowed_origins: Option<Vec<String>>,
    pub retention_days: Option<i32>,
}

pub async fn list_projects(
    State(state): State<AppState>,
    _user: AuthUser,
) -> AppResult<Json<Vec<ProjectView>>> {
    let rows: Vec<(String, String, String, String, i32, NaiveDateTime, i64)> = sqlx::query_as(
        "SELECT p.id, p.name, p.api_key, p.allowed_origins, p.retention_days, p.created_at, \
         (SELECT COUNT(*) FROM sessions s WHERE s.project_id = p.id) AS session_count \
         FROM projects p ORDER BY p.created_at DESC",
    )
    .fetch_all(&state.pool)
    .await?;

    let items = rows
        .into_iter()
        .map(|(id, name, api_key, origins_raw, retention_days, created_at, session_count)| {
            ProjectView {
                id,
                name,
                api_key,
                allowed_origins: parse_origins(&origins_raw),
                retention_days,
                session_count,
                created_at: Utc.from_utc_datetime(&created_at),
            }
        })
        .collect();

    Ok(Json(items))
}

pub async fn create_project(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreateProjectRequest>,
) -> AppResult<(StatusCode, Json<ProjectView>)> {
    user.require_writer()?;

    let name = req.name.trim().to_string();
    if name.len() < 2 || name.len() > 120 {
        return Err(AppError::BadRequest("Project name must be 2 to 120 characters".to_string()));
    }

    let origins = sanitize_origins(&req.allowed_origins)?;
    let retention_days = req
        .retention_days
        .unwrap_or(state.config.retention_days as i32)
        .clamp(1, 30);

    let id = Uuid::new_v4().to_string();
    let api_key = generate_project_api_key();
    let origins_json = serde_json::to_string(&origins)
        .map_err(|e| AppError::Internal(format!("origin serialize error: {e}")))?;

    sqlx::query(
        "INSERT INTO projects (id, name, api_key, allowed_origins, retention_days, created_by) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&name)
    .bind(&api_key)
    .bind(&origins_json)
    .bind(retention_days)
    .bind(&user.id)
    .execute(&state.pool)
    .await?;

    state.set_project_name(id.clone(), name.clone());

    Ok((
        StatusCode::CREATED,
        Json(ProjectView {
            id,
            name,
            api_key,
            allowed_origins: origins,
            retention_days,
            session_count: 0,
            created_at: Utc::now(),
        }),
    ))
}

pub async fn update_project(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<String>,
    Json(req): Json<UpdateProjectRequest>,
) -> AppResult<Json<ProjectView>> {
    user.require_writer()?;

    let existing: Option<(String, String, String, i32, NaiveDateTime)> = sqlx::query_as(
        "SELECT name, api_key, allowed_origins, retention_days, created_at FROM projects WHERE id = ?",
    )
    .bind(&project_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((cur_name, api_key, cur_origins, cur_retention, created_at)) = existing else {
        return Err(AppError::NotFound("Project not found".to_string()));
    };

    let next_name = match req.name {
        Some(v) => {
            let trimmed = v.trim().to_string();
            if trimmed.len() < 2 || trimmed.len() > 120 {
                return Err(AppError::BadRequest("Project name must be 2 to 120 characters".to_string()));
            }
            trimmed
        }
        None => cur_name,
    };

    let next_origins = match req.allowed_origins {
        Some(list) => sanitize_origins(&list)?,
        None => parse_origins(&cur_origins),
    };

    let next_retention = req.retention_days.unwrap_or(cur_retention).clamp(1, 30);
    let origins_json = serde_json::to_string(&next_origins)
        .map_err(|e| AppError::Internal(format!("origin serialize error: {e}")))?;

    sqlx::query(
        "UPDATE projects SET name = ?, allowed_origins = ?, retention_days = ? WHERE id = ?",
    )
    .bind(&next_name)
    .bind(&origins_json)
    .bind(next_retention)
    .bind(&project_id)
    .execute(&state.pool)
    .await?;

    state.set_project_name(project_id.clone(), next_name.clone());

    let (session_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM sessions WHERE project_id = ?")
        .bind(&project_id)
        .fetch_one(&state.pool)
        .await?;

    Ok(Json(ProjectView {
        id: project_id,
        name: next_name,
        api_key,
        allowed_origins: next_origins,
        retention_days: next_retention,
        session_count,
        created_at: Utc.from_utc_datetime(&created_at),
    }))
}

pub async fn rotate_project_key(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    user.require_writer()?;

    let new_key = generate_project_api_key();
    let res = sqlx::query("UPDATE projects SET api_key = ? WHERE id = ?")
        .bind(&new_key)
        .bind(&project_id)
        .execute(&state.pool)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Project not found".to_string()));
    }

    state.remove_project_name(&project_id);

    Ok(Json(json!({ "id": project_id, "api_key": new_key })))
}

pub async fn delete_project(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<String>,
) -> AppResult<StatusCode> {
    user.require_admin()?;

    let blobs: Vec<(String,)> = sqlx::query_as("SELECT blob_path FROM sessions WHERE project_id = ?")
        .bind(&project_id)
        .fetch_all(&state.pool)
        .await?;

    let res = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(&project_id)
        .execute(&state.pool)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Project not found".to_string()));
    }

    state.remove_project_name(&project_id);

    for (path,) in blobs {
        let _ = state.storage.delete_blob(&path).await;
    }

    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct ProblemsQuery {
    pub project_id: Option<String>,
    pub kind: Option<String>,
    pub days: Option<i64>,
    pub search: Option<String>,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct ProblemPageItem {
    pub project_id: String,
    pub project_name: String,
    pub page_path: String,
    pub total_sessions: i64,
    pub affected_sessions: i64,
    pub problem_rate_pct: f64,
    pub total_problems: i64,
    pub rage_clicks: i64,
    pub dead_clicks: i64,
    pub loop_sessions: i64,
    pub js_exceptions: i64,
    pub http_5xx: i64,
    pub http_4xx: i64,
    pub max_friction_score: i32,
    pub last_seen_at: DateTime<Utc>,
    pub sample_session_id: String,
}

#[derive(Debug, Serialize)]
pub struct ProblemsSummary {
    pub window_days: i64,
    pub pages_with_problems: usize,
    pub total_problem_events: i64,
    pub rage_clicks: i64,
    pub dead_clicks: i64,
    pub loop_sessions: i64,
    pub js_exceptions: i64,
    pub http_5xx: i64,
    pub http_4xx: i64,
}

#[derive(Debug, Serialize)]
pub struct ProblemsResponse {
    pub summary: ProblemsSummary,
    pub pages: Vec<ProblemPageItem>,
}

pub async fn list_problem_pages(
    State(state): State<AppState>,
    _user: AuthUser,
    Query(q): Query<ProblemsQuery>,
) -> AppResult<Json<ProblemsResponse>> {
    let days = q.days.unwrap_or(7).clamp(1, 30);
    let limit = q.limit.unwrap_or(50).clamp(1, 200);
    let cutoff = (Utc::now() - chrono::Duration::days(days)).naive_utc();

    let mut qb = QueryBuilder::new(
        "SET STATEMENT max_statement_time=5 FOR \
         SELECT sp.project_id, pr.name, sp.page_path, \
         COUNT(DISTINCT sp.session_id) AS affected_sessions, \
         COUNT(*) AS total_problems, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'rage_click' THEN 1 ELSE 0 END) AS SIGNED), 0) AS rage_clicks, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'dead_click' THEN 1 ELSE 0 END) AS SIGNED), 0) AS dead_clicks, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'loop_session' THEN 1 ELSE 0 END) AS SIGNED), 0) AS loop_sessions, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'js_exception' THEN 1 ELSE 0 END) AS SIGNED), 0) AS js_exceptions, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'http_5xx' THEN 1 ELSE 0 END) AS SIGNED), 0) AS http_5xx, \
         COALESCE(CAST(SUM(CASE WHEN sp.kind = 'http_4xx' THEN 1 ELSE 0 END) AS SIGNED), 0) AS http_4xx, \
         COALESCE(CAST(MAX(s.friction_score) AS SIGNED), 0) AS max_friction_score, \
         MAX(sp.occurred_at) AS last_seen_at, \
         COALESCE(CAST(SUM(CASE \
             WHEN sp.kind IN ('http_5xx', 'js_exception') THEN 3 \
             WHEN sp.kind IN ('rage_click', 'loop_session') THEN 2 \
             ELSE 1 END) AS SIGNED), 0) AS impact_weight \
         FROM session_problems sp \
         JOIN sessions s ON s.id = sp.session_id \
         JOIN projects pr ON pr.id = sp.project_id \
         WHERE sp.occurred_at >= ",
    );
    qb.push_bind(cutoff);

    if let Some(ref pid) = q.project_id {
        if !pid.trim().is_empty() {
            qb.push(" AND sp.project_id = ");
            qb.push_bind(pid.trim().to_string());
        }
    }

    if let Some(ref kind) = q.kind {
        let k = kind.trim();
        if matches!(
            k,
            "rage_click" | "dead_click" | "loop_session" | "js_exception" | "http_4xx" | "http_5xx"
        ) {
            qb.push(" AND sp.kind = ");
            qb.push_bind(k.to_string());
        }
    }

    if let Some(ref search) = q.search {
        let s = search.trim();
        if !s.is_empty() {
            qb.push(" AND sp.page_path LIKE ");
            qb.push_bind(format!("%{s}%"));
        }
    }

    qb.push(
        " GROUP BY sp.project_id, pr.name, sp.page_path \
          ORDER BY impact_weight DESC, last_seen_at DESC \
          LIMIT ",
    );
    qb.push_bind(limit);

    type Row = (
        String,
        String,
        String,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        NaiveDateTime,
        i64,
    );
    let rows: Vec<Row> = qb.build_query_as().fetch_all(&state.pool).await?;

    let mut pages = Vec::with_capacity(rows.len());
    let mut sum_total = 0i64;
    let mut sum_rage = 0i64;
    let mut sum_dead = 0i64;
    let mut sum_loop = 0i64;
    let mut sum_js = 0i64;
    let mut sum_5xx = 0i64;
    let mut sum_4xx = 0i64;

    for (
        project_id,
        project_name,
        page_path,
        affected_sessions,
        total_problems,
        rage_clicks,
        dead_clicks,
        loop_sessions,
        js_exceptions,
        http_5xx,
        http_4xx,
        max_friction_score,
        last_seen_at,
        _impact_weight,
    ) in rows
    {
        let (page_total_sessions,): (i64,) = sqlx::query_as(
            "SELECT COUNT(DISTINCT session_id) FROM session_pages \
             WHERE project_id = ? AND page_path = ? AND last_seen_at >= ?",
        )
        .bind(&project_id)
        .bind(&page_path)
        .bind(cutoff)
        .fetch_one(&state.pool)
        .await?;

        let sample_row: Option<(String,)> = sqlx::query_as(
            "SELECT sp.session_id FROM session_problems sp \
             JOIN sessions s ON s.id = sp.session_id \
             WHERE sp.project_id = ? AND sp.page_path = ? AND sp.occurred_at >= ? \
             ORDER BY s.friction_score DESC, sp.occurred_at DESC LIMIT 1",
        )
        .bind(&project_id)
        .bind(&page_path)
        .bind(cutoff)
        .fetch_optional(&state.pool)
        .await?;

        let total_sessions = page_total_sessions.max(affected_sessions).max(1);
        let problem_rate_pct = ((affected_sessions as f64 / total_sessions as f64) * 1000.0).round() / 10.0;

        sum_total += total_problems;
        sum_rage += rage_clicks;
        sum_dead += dead_clicks;
        sum_loop += loop_sessions;
        sum_js += js_exceptions;
        sum_5xx += http_5xx;
        sum_4xx += http_4xx;

        pages.push(ProblemPageItem {
            project_id,
            project_name,
            page_path,
            total_sessions,
            affected_sessions,
            problem_rate_pct,
            total_problems,
            rage_clicks,
            dead_clicks,
            loop_sessions,
            js_exceptions,
            http_5xx,
            http_4xx,
            max_friction_score: max_friction_score as i32,
            last_seen_at: Utc.from_utc_datetime(&last_seen_at),
            sample_session_id: sample_row.map(|(id,)| id).unwrap_or_default(),
        });
    }

    let summary = ProblemsSummary {
        window_days: days,
        pages_with_problems: pages.len(),
        total_problem_events: sum_total,
        rage_clicks: sum_rage,
        dead_clicks: sum_dead,
        loop_sessions: sum_loop,
        js_exceptions: sum_js,
        http_5xx: sum_5xx,
        http_4xx: sum_4xx,
    };

    Ok(Json(ProblemsResponse { summary, pages }))
}

#[derive(Debug, Deserialize)]
pub struct SessionsQuery {
    pub project_id: Option<String>,
    pub user_id: Option<String>,
    pub page_path: Option<String>,
    pub date: Option<String>,
    pub has_error: Option<bool>,
    pub has_rage_click: Option<bool>,
    pub has_dead_click: Option<bool>,
    pub has_http_5xx: Option<bool>,
    pub has_http_4xx: Option<bool>,
    pub has_loop: Option<bool>,
    pub min_friction: Option<i32>,
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SessionsListResponse {
    pub items: Vec<SessionSummaryView>,
    pub next_cursor: Option<String>,
    pub has_more: bool,
    pub query_ms: u64,
}

fn decode_session_cursor(cursor: &str) -> Option<(NaiveDateTime, String)> {
    let (ts_str, id) = cursor.split_once(':')?;
    let ms: i64 = ts_str.parse().ok()?;
    let dt = DateTime::<Utc>::from_timestamp_millis(ms)?.naive_utc();
    if id.is_empty() || id.len() > 36 {
        return None;
    }
    Some((dt, id.to_string()))
}

fn encode_session_cursor(session: &SessionSummaryView) -> String {
    format!("{}:{}", session.started_at.timestamp_millis(), session.id)
}

/// Extreme-read keyset cursor query: no COUNT(*), no OFFSET, no JOIN projects,
/// no correlated EXISTS subqueries, and a hard 5s MariaDB + Tokio statement cap.
pub async fn list_sessions(
    State(state): State<AppState>,
    _user: AuthUser,
    Query(q): Query<SessionsQuery>,
) -> AppResult<Json<SessionsListResponse>> {
    let started = Instant::now();
    let limit = q.limit.unwrap_or(60).clamp(1, 150);

    let mut qb = QueryBuilder::new(
        "SET STATEMENT max_statement_time=5 FOR \
         SELECT s.id, s.project_id, s.visitor_key, s.external_user_id, s.user_email, s.user_agent, \
         s.viewport_width, s.viewport_height, s.entry_url, s.entry_path, s.last_url, s.last_path, \
         s.session_date, s.started_at, s.last_seen_at, s.duration_ms, s.event_count, \
         s.console_error_count, s.js_exception_count, s.http_4xx_count, s.http_5xx_count, \
         s.rage_click_count, s.dead_click_count, s.loop_count, s.friction_score, s.blob_bytes, s.is_active \
         FROM sessions s WHERE 1=1",
    );
    apply_session_filters(&mut qb, &q);

    if let Some(ref cur) = q.cursor {
        if let Some((cur_dt, cur_id)) = decode_session_cursor(cur.trim()) {
            qb.push(" AND (s.started_at < ");
            qb.push_bind(cur_dt);
            qb.push(" OR (s.started_at = ");
            qb.push_bind(cur_dt);
            qb.push(" AND s.id < ");
            qb.push_bind(cur_id);
            qb.push("))");
        }
    }

    qb.push(" ORDER BY s.started_at DESC, s.id DESC LIMIT ");
    qb.push_bind(limit + 1);

    let fetch_fut = qb.build_query_as::<SessionRow>().fetch_all(&state.pool);
    let mut rows = tokio::time::timeout(Duration::from_secs(5), fetch_fut)
        .await
        .map_err(|_| AppError::Internal("Session query timed out".to_string()))??;

    let has_more = (rows.len() as i64) > limit;
    if has_more {
        rows.truncate(limit as usize);
    }

    let items: Vec<SessionSummaryView> = rows
        .into_iter()
        .map(|r| r.into_view(&state))
        .collect();

    let next_cursor = if has_more {
        items.last().map(encode_session_cursor)
    } else {
        None
    };

    Ok(Json(SessionsListResponse {
        items,
        next_cursor,
        has_more,
        query_ms: started.elapsed().as_millis() as u64,
    }))
}

fn apply_session_filters<'a>(qb: &mut QueryBuilder<'a, sqlx::MySql>, q: &SessionsQuery) {
    if let Some(ref pid) = q.project_id {
        if !pid.trim().is_empty() {
            qb.push(" AND s.project_id = ");
            qb.push_bind(pid.trim().to_string());
        }
    }
    if let Some(ref date_str) = q.date {
        if let Ok(parsed_date) = NaiveDate::parse_from_str(date_str.trim(), "%Y-%m-%d") {
            qb.push(" AND s.session_date = ");
            qb.push_bind(parsed_date);
        }
    }
    // Prefix LIKE uses the B-Tree index on visitor_key instead of a full-table scan.
    if let Some(ref uid) = q.user_id {
        let trimmed = uid.trim().to_lowercase();
        if !trimmed.is_empty() {
            qb.push(" AND s.visitor_key LIKE ");
            qb.push_bind(format!("{trimmed}%"));
        }
    }
    // Prefix LIKE uses idx_sessions_entry_path_keyset cleanly.
    if let Some(ref path) = q.page_path {
        let trimmed = path.trim();
        if !trimmed.is_empty() {
            qb.push(" AND s.entry_path LIKE ");
            qb.push_bind(format!("{trimmed}%"));
        }
    }
    if q.has_error == Some(true) {
        qb.push(" AND s.has_error = TRUE");
    }
    if q.has_rage_click == Some(true) {
        qb.push(" AND s.rage_click_count > 0");
    }
    if q.has_dead_click == Some(true) {
        qb.push(" AND s.dead_click_count > 0");
    }
    if q.has_http_5xx == Some(true) {
        qb.push(" AND s.http_5xx_count > 0");
    }
    if q.has_http_4xx == Some(true) {
        qb.push(" AND s.http_4xx_count > 0");
    }
    if q.has_loop == Some(true) {
        qb.push(" AND s.loop_count > 0");
    }
    if let Some(min_score) = q.min_friction {
        if min_score > 0 {
            qb.push(" AND s.friction_score >= ");
            qb.push_bind(min_score);
        }
    }
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    id: String,
    project_id: String,
    visitor_key: String,
    external_user_id: Option<String>,
    user_email: Option<String>,
    user_agent: String,
    viewport_width: i32,
    viewport_height: i32,
    entry_url: String,
    entry_path: String,
    last_url: String,
    last_path: String,
    session_date: NaiveDate,
    started_at: NaiveDateTime,
    last_seen_at: NaiveDateTime,
    duration_ms: i64,
    event_count: i32,
    console_error_count: i32,
    js_exception_count: i32,
    http_4xx_count: i32,
    http_5xx_count: i32,
    rage_click_count: i32,
    dead_click_count: i32,
    loop_count: i32,
    friction_score: i32,
    blob_bytes: i64,
    is_active: bool,
}

impl SessionRow {
    fn into_view(self, state: &AppState) -> SessionSummaryView {
        let project_name = state.project_name(&self.project_id);
        SessionSummaryView {
            id: self.id,
            project_id: self.project_id,
            project_name,
            visitor_key: self.visitor_key,
            external_user_id: self.external_user_id,
            user_email: self.user_email,
            user_agent: self.user_agent,
            viewport_width: self.viewport_width,
            viewport_height: self.viewport_height,
            entry_url: self.entry_url,
            entry_path: self.entry_path,
            last_url: self.last_url,
            last_path: self.last_path,
            session_date: self.session_date,
            started_at: Utc.from_utc_datetime(&self.started_at),
            last_seen_at: Utc.from_utc_datetime(&self.last_seen_at),
            duration_ms: self.duration_ms,
            event_count: self.event_count,
            console_error_count: self.console_error_count,
            js_exception_count: self.js_exception_count,
            http_4xx_count: self.http_4xx_count,
            http_5xx_count: self.http_5xx_count,
            rage_click_count: self.rage_click_count,
            dead_click_count: self.dead_click_count,
            loop_count: self.loop_count,
            friction_score: self.friction_score,
            blob_bytes: self.blob_bytes,
            is_active: self.is_active,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct WsSessionsQuery {
    pub token: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WsClientCommand {
    #[serde(rename = "type")]
    kind: String,
    project_id: Option<String>,
}

/// Real-time WebSocket stream pushing live session upserts/deletes directly from ingest
/// with a 25-second ping keepalive so Cloudflare/Caddy proxies never drop idle sockets.
pub async fn ws_sessions(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(q): Query<WsSessionsQuery>,
) -> AppResult<Response> {
    let claims = verify_jwt(q.token.trim(), &state.config.jwt_secret)?;
    let active: Option<(bool,)> = sqlx::query_as("SELECT is_active FROM users WHERE id = ?")
        .bind(&claims.sub)
        .fetch_optional(&state.pool)
        .await?;

    if !matches!(active, Some((true,))) {
        return Err(AppError::Unauthorized("Account inactive or removed".to_string()));
    }

    let initial_project = q.project_id.filter(|s| !s.trim().is_empty());
    Ok(ws.on_upgrade(move |socket| handle_sessions_socket(socket, state, initial_project)))
}

async fn handle_sessions_socket(
    socket: WebSocket,
    state: AppState,
    mut project_filter: Option<String>,
) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = state.events_tx.subscribe();
    let mut ping_interval = tokio::time::interval(Duration::from_secs(25));
    ping_interval.tick().await;

    let hello = json!({
        "type": "connected",
        "server_time": Utc::now().to_rfc3339(),
    })
    .to_string();
    if sender.send(Message::Text(hello.into())).await.is_err() {
        return;
    }

    loop {
        tokio::select! {
            _ = ping_interval.tick() => {
                if sender.send(Message::Ping(Vec::new().into())).await.is_err() {
                    break;
                }
            }
            incoming = receiver.next() => {
                match incoming {
                    Some(Ok(Message::Text(txt))) => {
                        if let Ok(cmd) = serde_json::from_str::<WsClientCommand>(&txt) {
                            if cmd.kind == "subscribe" {
                                project_filter = cmd.project_id.filter(|s| !s.trim().is_empty());
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
            live = rx.recv() => {
                match live {
                    Ok(ev) => {
                        let ev_project_id = match &ev {
                            LiveEvent::SessionUpsert { session } => &session.project_id,
                            LiveEvent::SessionDeleted { project_id, .. } => project_id,
                        };
                        if let Some(ref filter) = project_filter {
                            if ev_project_id != filter {
                                continue;
                            }
                        }
                        if let Ok(payload) = serde_json::to_string(&ev) {
                            if sender.send(Message::Text(payload.into())).await.is_err() {
                                break;
                            }
                        }
                    }
                    Err(RecvError::Lagged(_)) => {
                        let notice = json!({ "type": "resync_required" }).to_string();
                        if sender.send(Message::Text(notice.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(RecvError::Closed) => break,
                }
            }
        }
    }
}

#[derive(Debug, Serialize)]
pub struct SessionProblemView {
    pub id: i64,
    pub kind: String,
    pub page_url: String,
    pub page_path: String,
    pub target_selector: Option<String>,
    pub summary: String,
    pub severity: i8,
    pub occurred_at: DateTime<Utc>,
    pub offset_ms: i64,
}

#[derive(Debug, Serialize)]
pub struct SessionDetailResponse {
    pub session: SessionSummaryView,
    pub problems: Vec<SessionProblemView>,
}

pub async fn get_session(
    State(state): State<AppState>,
    _user: AuthUser,
    Path(session_id): Path<String>,
) -> AppResult<Json<SessionDetailResponse>> {
    let row: Option<SessionRow> = sqlx::query_as(
        "SET STATEMENT max_statement_time=5 FOR \
         SELECT s.id, s.project_id, s.visitor_key, s.external_user_id, s.user_email, s.user_agent, \
         s.viewport_width, s.viewport_height, s.entry_url, s.entry_path, s.last_url, s.last_path, \
         s.session_date, s.started_at, s.last_seen_at, s.duration_ms, s.event_count, \
         s.console_error_count, s.js_exception_count, s.http_4xx_count, s.http_5xx_count, \
         s.rage_click_count, s.dead_click_count, s.loop_count, s.friction_score, s.blob_bytes, s.is_active \
         FROM sessions s WHERE s.id = ?",
    )
    .bind(&session_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some(session_row) = row else {
        return Err(AppError::NotFound("Session not found".to_string()));
    };

    let prob_rows: Vec<(i64, String, String, String, Option<String>, String, i8, NaiveDateTime, i64)> =
        sqlx::query_as(
            "SET STATEMENT max_statement_time=5 FOR \
             SELECT id, kind, page_url, page_path, target_selector, summary, severity, occurred_at, offset_ms \
             FROM session_problems WHERE session_id = ? ORDER BY offset_ms ASC, id ASC",
        )
        .bind(&session_id)
        .fetch_all(&state.pool)
        .await?;

    let problems = prob_rows
        .into_iter()
        .map(
            |(id, kind, page_url, page_path, target_selector, summary, severity, occurred_at, offset_ms)| {
                SessionProblemView {
                    id,
                    kind,
                    page_url,
                    page_path,
                    target_selector,
                    summary,
                    severity,
                    occurred_at: Utc.from_utc_datetime(&occurred_at),
                    offset_ms,
                }
            },
        )
        .collect();

    Ok(Json(SessionDetailResponse {
        session: session_row.into_view(&state),
        problems,
    }))
}

#[derive(Debug, Deserialize)]
pub struct EventsFormatQuery {
    pub format: Option<String>,
}

pub async fn stream_session_events(
    State(state): State<AppState>,
    _user: AuthUser,
    Path(session_id): Path<String>,
    Query(q): Query<EventsFormatQuery>,
) -> AppResult<Response> {
    let row: Option<(String,)> = sqlx::query_as("SELECT blob_path FROM sessions WHERE id = ?")
        .bind(&session_id)
        .fetch_optional(&state.pool)
        .await?;

    let Some((blob_path,)) = row else {
        return Err(AppError::NotFound("Session not found".to_string()));
    };

    let as_ndjson = q.format.as_deref() == Some("ndjson");
    let body: Body = state.storage.stream_events(&blob_path, as_ndjson)?;

    let mut resp = body.into_response();
    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(if as_ndjson {
            "application/x-ndjson; charset=utf-8"
        } else {
            "application/json; charset=utf-8"
        }),
    );
    resp.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=60"),
    );
    Ok(resp)
}

pub async fn delete_session(
    State(state): State<AppState>,
    user: AuthUser,
    Path(session_id): Path<String>,
) -> AppResult<StatusCode> {
    user.require_writer()?;

    let row: Option<(String, String)> =
        sqlx::query_as("SELECT project_id, blob_path FROM sessions WHERE id = ?")
            .bind(&session_id)
            .fetch_optional(&state.pool)
            .await?;

    let Some((project_id, blob_path)) = row else {
        return Err(AppError::NotFound("Session not found".to_string()));
    };

    sqlx::query("DELETE FROM sessions WHERE id = ?")
        .bind(&session_id)
        .execute(&state.pool)
        .await?;
    let _ = crate::traces::delete_session_traces(&state.pool, &session_id).await;

    let _ = state.storage.delete_blob(&blob_path).await;
    let _ = state.events_tx.send(LiveEvent::SessionDeleted {
        session_id,
        project_id,
    });
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct CreateUserRequest {
    pub email: String,
    pub name: String,
    pub password: String,
    pub role: Role,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserRequest {
    pub name: Option<String>,
    pub role: Option<Role>,
    pub is_active: Option<bool>,
    pub password: Option<String>,
}

pub async fn list_users(
    State(state): State<AppState>,
    _user: AuthUser,
) -> AppResult<Json<Vec<UserView>>> {
    let rows: Vec<(String, String, String, String, bool, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, email, name, role, is_active, created_at FROM users ORDER BY created_at ASC",
    )
    .fetch_all(&state.pool)
    .await?;

    let users = rows
        .into_iter()
        .map(|(id, email, name, role_str, is_active, created_at)| UserView {
            id,
            email,
            name,
            role: Role::from_db(&role_str),
            is_active,
            created_at: Utc.from_utc_datetime(&created_at),
        })
        .collect();

    Ok(Json(users))
}

pub async fn create_user(
    State(state): State<AppState>,
    actor: AuthUser,
    Json(req): Json<CreateUserRequest>,
) -> AppResult<(StatusCode, Json<UserView>)> {
    actor.require_admin()?;

    let email = req.email.trim().to_lowercase();
    let name = req.name.trim().to_string();
    if !email.contains('@') || email.len() < 5 || email.len() > 255 {
        return Err(AppError::BadRequest("Enter a valid email address".to_string()));
    }
    if name.len() < 2 || name.len() > 120 {
        return Err(AppError::BadRequest("Name must be 2 to 120 characters".to_string()));
    }
    if req.password.len() < 8 {
        return Err(AppError::BadRequest("Password must be at least 8 characters".to_string()));
    }

    let existing: Option<(String,)> =
        sqlx::query_as("SELECT id FROM users WHERE LOWER(email) = ?")
            .bind(&email)
            .fetch_optional(&state.pool)
            .await?;
    if existing.is_some() {
        return Err(AppError::Conflict("A user with this email already exists".to_string()));
    }

    let id = Uuid::new_v4().to_string();
    let hash = hash_password(&req.password)?;

    sqlx::query(
        "INSERT INTO users (id, email, name, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, TRUE)",
    )
    .bind(&id)
    .bind(&email)
    .bind(&name)
    .bind(&hash)
    .bind(req.role.as_str())
    .execute(&state.pool)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(UserView {
            id,
            email,
            name,
            role: req.role,
            is_active: true,
            created_at: Utc::now(),
        }),
    ))
}

pub async fn update_user(
    State(state): State<AppState>,
    actor: AuthUser,
    Path(target_id): Path<String>,
    Json(req): Json<UpdateUserRequest>,
) -> AppResult<Json<UserView>> {
    actor.require_admin()?;

    let existing: Option<(String, String, String, bool, NaiveDateTime)> = sqlx::query_as(
        "SELECT email, name, role, is_active, created_at FROM users WHERE id = ?",
    )
    .bind(&target_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((email, cur_name, cur_role_str, cur_active, created_at)) = existing else {
        return Err(AppError::NotFound("User not found".to_string()));
    };

    let cur_role = Role::from_db(&cur_role_str);
    let next_role = req.role.unwrap_or(cur_role);
    let next_active = req.is_active.unwrap_or(cur_active);
    let next_name = match req.name {
        Some(n) => {
            let trimmed = n.trim().to_string();
            if trimmed.len() < 2 || trimmed.len() > 120 {
                return Err(AppError::BadRequest("Name must be 2 to 120 characters".to_string()));
            }
            trimmed
        }
        None => cur_name,
    };

    if cur_role.is_admin() && cur_active && (!next_role.is_admin() || !next_active) {
        let (active_admins,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = TRUE",
        )
        .fetch_one(&state.pool)
        .await?;
        if active_admins <= 1 {
            return Err(AppError::BadRequest(
                "Cannot demote or deactivate the last active admin".to_string(),
            ));
        }
    }

    if let Some(ref new_password) = req.password {
        if !new_password.is_empty() {
            if new_password.len() < 8 {
                return Err(AppError::BadRequest("Password must be at least 8 characters".to_string()));
            }
            let hash = hash_password(new_password)?;
            sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
                .bind(&hash)
                .bind(&target_id)
                .execute(&state.pool)
                .await?;
        }
    }

    sqlx::query("UPDATE users SET name = ?, role = ?, is_active = ? WHERE id = ?")
        .bind(&next_name)
        .bind(next_role.as_str())
        .bind(next_active)
        .bind(&target_id)
        .execute(&state.pool)
        .await?;

    Ok(Json(UserView {
        id: target_id,
        email,
        name: next_name,
        role: next_role,
        is_active: next_active,
        created_at: Utc.from_utc_datetime(&created_at),
    }))
}

pub async fn delete_user(
    State(state): State<AppState>,
    actor: AuthUser,
    Path(target_id): Path<String>,
) -> AppResult<StatusCode> {
    actor.require_admin()?;

    if actor.id == target_id {
        return Err(AppError::BadRequest("You cannot delete your own account".to_string()));
    }

    let existing: Option<(String, bool)> =
        sqlx::query_as("SELECT role, is_active FROM users WHERE id = ?")
            .bind(&target_id)
            .fetch_optional(&state.pool)
            .await?;

    let Some((role_str, is_active)) = existing else {
        return Err(AppError::NotFound("User not found".to_string()));
    };

    if Role::from_db(&role_str).is_admin() && is_active {
        let (active_admins,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = TRUE",
        )
        .fetch_one(&state.pool)
        .await?;
        if active_admins <= 1 {
            return Err(AppError::BadRequest(
                "Cannot delete the last active admin".to_string(),
            ));
        }
    }

    sqlx::query("DELETE FROM users WHERE id = ?")
        .bind(&target_id)
        .execute(&state.pool)
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

fn sanitize_origins(raw_list: &[String]) -> AppResult<Vec<String>> {
    let mut cleaned = Vec::new();
    for item in raw_list {
        let norm = normalize_origin(item);
        if norm.is_empty() {
            continue;
        }
        if norm != "*" && !norm.starts_with("http://") && !norm.starts_with("https://") {
            return Err(AppError::BadRequest(format!(
                "Origin '{item}' must start with http://, https://, or be '*'"
            )));
        }
        if !cleaned.contains(&norm) {
            cleaned.push(norm);
        }
    }
    if cleaned.is_empty() {
        return Err(AppError::BadRequest(
            "At least one allowed origin is required".to_string(),
        ));
    }
    Ok(cleaned)
}
