use std::collections::HashMap;
use std::io::Read;

use axum::{
    body::Bytes,
    extract::{Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, TimeZone, Utc};
use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use url::Url;

use crate::{
    auth::{find_project_by_key, is_origin_allowed, ProjectRecord},
    error::{AppError, AppResult},
    models::{derive_visitor_key, LiveEvent, SessionSummaryView},
    state::AppState,
    storage::ReplayStorage,
};

#[derive(Debug, Deserialize)]
pub struct IngestQuery {
    pub pk: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct IngestPayload {
    pub session_id: String,
    pub user_id: Option<String>,
    pub user_email: Option<String>,
    pub url: Option<String>,
    pub user_agent: Option<String>,
    pub viewport: Option<ViewportPayload>,
    pub started_at: Option<i64>,
    pub events: Vec<TelemetryEvent>,
}

#[derive(Debug, Deserialize)]
pub struct ViewportPayload {
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetryEvent {
    pub channel: String,
    pub ts: i64,
    pub data: Value,
}

#[derive(Debug, Clone)]
pub struct DetectedProblem {
    pub kind: &'static str,
    pub page_url: String,
    pub page_path: String,
    pub target_selector: Option<String>,
    pub summary: String,
    pub severity: i8,
    pub occurred_at: DateTime<Utc>,
    pub offset_ms: i64,
}

#[derive(Debug, Default)]
pub struct ChunkAnalysis {
    pub console_errors: i32,
    pub js_exceptions: i32,
    pub http_4xx: i32,
    pub http_5xx: i32,
    pub rage_clicks: i32,
    pub dead_clicks: i32,
    pub problems: Vec<DetectedProblem>,
    pub page_transitions: HashMap<String, i32>,
    pub trace_ids: Vec<String>,
    pub last_url: Option<String>,
    pub max_ts: Option<i64>,
}

pub async fn ingest_preflight(
    State(state): State<AppState>,
    Query(query): Query<IngestQuery>,
    headers: HeaderMap,
) -> Response {
    let origin = header_str(&headers, header::ORIGIN);
    let key = extract_project_key(&headers, &query);

    let allow_origin = if let (Some(origin_val), Some(api_key)) = (origin, key) {
        match find_project_by_key(&state.pool, &api_key).await {
            Ok(Some(project)) if is_origin_allowed(origin_val, &project.allowed_origins) => {
                Some(origin_val.to_string())
            }
            _ => None,
        }
    } else {
        // Browsers omit custom headers like X-Project-Key during CORS preflight;
        // echo requested Origin on OPTIONS and enforce strict allowlist on POST.
        origin.map(|o| o.to_string())
    };

    let mut resp = StatusCode::NO_CONTENT.into_response();
    apply_cors_headers(&mut resp, allow_origin.as_deref());
    resp
}

pub async fn ingest_events(
    State(state): State<AppState>,
    Query(query): Query<IngestQuery>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Response> {
    if body.is_empty() {
        return Err(AppError::BadRequest("Empty ingest payload".to_string()));
    }
    if body.len() > state.config.max_ingest_bytes {
        return Err(AppError::PayloadTooLarge("Ingest payload exceeds limit".to_string()));
    }

    let api_key = extract_project_key(&headers, &query)
        .ok_or_else(|| AppError::Unauthorized("Missing X-Project-Key header or pk query param".to_string()))?;

    let project = find_project_by_key(&state.pool, &api_key)
        .await?
        .ok_or_else(|| AppError::Unauthorized("Invalid project API key".to_string()))?;

    let origin = header_str(&headers, header::ORIGIN).map(|s| s.to_string());
    if let Some(ref origin_val) = origin {
        if !is_origin_allowed(origin_val, &project.allowed_origins) {
            return Err(AppError::Forbidden(format!(
                "Origin '{origin_val}' is not allowed for this project"
            )));
        }
    }

    let raw_json = decode_body(&headers, &body, state.config.max_ingest_bytes * 4)?;
    let payload: IngestPayload = serde_json::from_slice(&raw_json)
        .map_err(|e| AppError::BadRequest(format!("Invalid JSON payload: {e}")))?;

    validate_session_id(&payload.session_id)?;
    if payload.events.is_empty() {
        let mut resp = (StatusCode::ACCEPTED, Json(json!({ "accepted": 0 }))).into_response();
        apply_cors_headers(&mut resp, origin.as_deref());
        return Ok(resp);
    }

    let now = Utc::now();
    let started_at = payload
        .started_at
        .and_then(ms_to_datetime)
        .or_else(|| payload.events.first().and_then(|e| ms_to_datetime(e.ts)))
        .unwrap_or(now);

    let entry_url = payload
        .url
        .as_deref()
        .unwrap_or("/")
        .chars()
        .take(1024)
        .collect::<String>();
    let entry_path = normalize_page_path(&entry_url);

    let analysis = analyze_chunk(&payload.events, &entry_url, started_at);
    let last_url = analysis.last_url.clone().unwrap_or_else(|| entry_url.clone());
    let last_path = normalize_page_path(&last_url);
    let last_seen_at = analysis
        .max_ts
        .and_then(ms_to_datetime)
        .unwrap_or(now);

    // Serialize incoming events to NDJSON and append as a single compressed Zstd frame.
    let mut ndjson = Vec::with_capacity(raw_json.len().min(512 * 1024));
    for event in &payload.events {
        serde_json::to_writer(&mut ndjson, event)
            .map_err(|e| AppError::Internal(format!("event serialize error: {e}")))?;
        ndjson.push(b'\n');
    }

    // Reuse existing blob path when session already exists so day-boundary sessions keep one file.
    #[allow(clippy::type_complexity)]
    let existing_session: Option<(
        String,
        chrono::NaiveDateTime,
        Option<String>,
        Option<String>,
        String,
        String,
        i32,
        i32,
        i32,
        i32,
        i32,
        i32,
        i32,
        i32,
        i64,
    )> = sqlx::query_as(
        "SELECT blob_path, started_at, external_user_id, user_email, entry_url, entry_path, \
         event_count, console_error_count, js_exception_count, http_4xx_count, \
         http_5xx_count, rage_click_count, dead_click_count, loop_count, blob_bytes \
         FROM sessions WHERE id = ? AND project_id = ?",
    )
    .bind(&payload.session_id)
    .bind(&project.id)
    .fetch_optional(&state.pool)
    .await?;

    let (blob_path, session_started_at) = match &existing_session {
        Some((path, started, ..)) => (path.clone(), Utc.from_utc_datetime(started)),
        None => {
            let date_bucket = started_at.format("%Y-%m-%d").to_string();
            let path = ReplayStorage::build_relative_path(&date_bucket, &project.id, &payload.session_id)?;
            (path, started_at)
        }
    };

    let bytes_written = state
        .storage
        .append_ndjson_frame(&payload.session_id, &blob_path, ndjson)
        .await?;

    let user_agent = payload
        .user_agent
        .as_deref()
        .or_else(|| header_str(&headers, header::USER_AGENT))
        .unwrap_or("")
        .chars()
        .take(512)
        .collect::<String>();

    let viewport_w = payload.viewport.as_ref().map(|v| v.width).unwrap_or(0);
    let viewport_h = payload.viewport.as_ref().map(|v| v.height).unwrap_or(0);

    let duration_ms = (last_seen_at - session_started_at).num_milliseconds().max(0);
    let event_count_delta = payload.events.len() as i32;
    let session_date = session_started_at.date_naive();

    let req_uid = payload.user_id.as_deref().map(|s| truncate_str(s, 191));
    let req_email = payload.user_email.as_deref().map(|s| truncate_str(s, 255));

    let is_new_session = existing_session.is_none();
    let (
        final_uid,
        final_email,
        final_visitor_key,
        final_entry_url,
        final_entry_path,
        final_events,
        final_ce,
        final_je,
        final_h4,
        final_h5,
        final_rc,
        final_dc,
        mut final_lc,
        mut final_score,
        final_blob_bytes,
    );

    if is_new_session {
        final_uid = req_uid;
        final_email = req_email;
        final_visitor_key = derive_visitor_key(final_uid.as_deref(), final_email.as_deref(), &payload.session_id);
        final_entry_url = entry_url.clone();
        final_entry_path = entry_path.clone();
        final_events = event_count_delta;
        final_ce = analysis.console_errors;
        final_je = analysis.js_exceptions;
        final_h4 = analysis.http_4xx;
        final_h5 = analysis.http_5xx;
        final_rc = analysis.rage_clicks;
        final_dc = analysis.dead_clicks;
        final_lc = 0;
        final_score = compute_friction_score(
            final_ce, final_je, final_h4, final_h5, final_rc, final_dc, 0,
        );
        final_blob_bytes = bytes_written as i64;
        let has_error = final_je > 0 || final_ce > 0;
        let has_friction = final_rc > 0 || final_dc > 0 || final_h5 > 0 || final_h4 > 0;

        sqlx::query(
            "INSERT INTO sessions \
             (id, project_id, external_user_id, user_email, visitor_key, user_agent, viewport_width, viewport_height, \
              entry_url, entry_path, last_url, last_path, started_at, session_date, last_seen_at, duration_ms, event_count, \
              console_error_count, js_exception_count, http_4xx_count, http_5xx_count, rage_click_count, \
              dead_click_count, loop_count, friction_score, has_error, has_friction, blob_path, blob_bytes, is_active) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, TRUE)",
        )
        .bind(&payload.session_id)
        .bind(&project.id)
        .bind(&final_uid)
        .bind(&final_email)
        .bind(&final_visitor_key)
        .bind(&user_agent)
        .bind(viewport_w)
        .bind(viewport_h)
        .bind(&final_entry_url)
        .bind(&final_entry_path)
        .bind(&last_url)
        .bind(&last_path)
        .bind(session_started_at.naive_utc())
        .bind(session_date)
        .bind(last_seen_at.naive_utc())
        .bind(duration_ms)
        .bind(final_events)
        .bind(final_ce)
        .bind(final_je)
        .bind(final_h4)
        .bind(final_h5)
        .bind(final_rc)
        .bind(final_dc)
        .bind(final_score)
        .bind(has_error)
        .bind(has_friction)
        .bind(&blob_path)
        .bind(final_blob_bytes)
        .execute(&state.pool)
        .await?;
    } else {
        let (_, _, old_uid, old_email, old_entry_url, old_entry_path, old_ev, ce, je, h4, h5, rc, dc, lc, old_bytes) =
            existing_session.unwrap();
        final_uid = req_uid.or(old_uid);
        final_email = req_email.or(old_email);
        final_visitor_key = derive_visitor_key(final_uid.as_deref(), final_email.as_deref(), &payload.session_id);
        final_entry_url = old_entry_url;
        final_entry_path = old_entry_path;
        final_events = old_ev + event_count_delta;
        final_ce = ce + analysis.console_errors;
        final_je = je + analysis.js_exceptions;
        final_h4 = h4 + analysis.http_4xx;
        final_h5 = h5 + analysis.http_5xx;
        final_rc = rc + analysis.rage_clicks;
        final_dc = dc + analysis.dead_clicks;
        final_lc = lc;
        final_score = compute_friction_score(
            final_ce, final_je, final_h4, final_h5, final_rc, final_dc, final_lc,
        );
        final_blob_bytes = old_bytes + bytes_written as i64;
        let has_error = final_je > 0 || final_ce > 0;
        let has_friction = final_rc > 0 || final_dc > 0 || final_lc > 0 || final_h5 > 0 || final_h4 > 0;

        sqlx::query(
            "UPDATE sessions SET \
             external_user_id = ?, \
             user_email = ?, \
             visitor_key = ?, \
             last_url = ?, last_path = ?, \
             last_seen_at = GREATEST(last_seen_at, ?), \
             duration_ms = GREATEST(duration_ms, ?), \
             event_count = event_count + ?, \
             console_error_count = console_error_count + ?, \
             js_exception_count = js_exception_count + ?, \
             http_4xx_count = http_4xx_count + ?, \
             http_5xx_count = http_5xx_count + ?, \
             rage_click_count = rage_click_count + ?, \
             dead_click_count = dead_click_count + ?, \
             friction_score = ?, \
             has_error = ?, \
             has_friction = ?, \
             blob_bytes = blob_bytes + ?, \
             is_active = TRUE \
             WHERE id = ? AND project_id = ?",
        )
        .bind(&final_uid)
        .bind(&final_email)
        .bind(&final_visitor_key)
        .bind(&last_url)
        .bind(&last_path)
        .bind(last_seen_at.naive_utc())
        .bind(duration_ms)
        .bind(event_count_delta)
        .bind(analysis.console_errors)
        .bind(analysis.js_exceptions)
        .bind(analysis.http_4xx)
        .bind(analysis.http_5xx)
        .bind(analysis.rage_clicks)
        .bind(analysis.dead_clicks)
        .bind(final_score)
        .bind(has_error)
        .bind(has_friction)
        .bind(bytes_written as i64)
        .bind(&payload.session_id)
        .bind(&project.id)
        .execute(&state.pool)
        .await?;
    }

    // Only count entry_path on the initial chunk when no explicit nav event arrived,
    // so subsequent flush chunks on the same page do not trigger false loop alerts.
    let mut page_visits = analysis.page_transitions;
    if page_visits.is_empty() && is_new_session {
        page_visits.insert(entry_path.clone(), 1);
    }

    let new_loops = record_page_visits_and_detect_loops(
        &state,
        &project,
        &payload.session_id,
        session_started_at,
        last_seen_at,
        &page_visits,
    )
    .await?;

    if !analysis.problems.is_empty() {
        insert_problems(&state, &project.id, &payload.session_id, session_started_at, &analysis.problems).await?;
    }

    if !analysis.trace_ids.is_empty() {
        crate::traces::link_session_traces(
            &state.pool,
            &project.id,
            &payload.session_id,
            &analysis.trace_ids,
        )
        .await?;
    }

    if new_loops > 0 {
        final_lc += new_loops;
        final_score = (final_score + new_loops * 15).min(100);
        sqlx::query(
            "UPDATE sessions SET \
             loop_count = loop_count + ?, \
             friction_score = LEAST(100, friction_score + (? * 15)), \
             has_friction = TRUE \
             WHERE id = ? AND project_id = ?",
        )
        .bind(new_loops)
        .bind(new_loops)
        .bind(&payload.session_id)
        .bind(&project.id)
        .execute(&state.pool)
        .await?;
    }

    // Push live session update over WebSocket broadcast without any follow-up DB read.
    let _ = state.events_tx.send(LiveEvent::SessionUpsert {
        session: SessionSummaryView {
            id: payload.session_id.clone(),
            project_id: project.id.clone(),
            project_name: state.project_name(&project.id),
            visitor_key: final_visitor_key,
            external_user_id: final_uid,
            user_email: final_email,
            user_agent,
            viewport_width: viewport_w,
            viewport_height: viewport_h,
            entry_url: final_entry_url,
            entry_path: final_entry_path,
            last_url,
            last_path,
            session_date,
            started_at: session_started_at,
            last_seen_at,
            duration_ms,
            event_count: final_events,
            console_error_count: final_ce,
            js_exception_count: final_je,
            http_4xx_count: final_h4,
            http_5xx_count: final_h5,
            rage_click_count: final_rc,
            dead_click_count: final_dc,
            loop_count: final_lc,
            friction_score: final_score,
            blob_bytes: final_blob_bytes,
            is_active: true,
        },
    });

    let mut resp = (
        StatusCode::ACCEPTED,
        Json(json!({
            "accepted": event_count_delta,
            "problems_detected": analysis.problems.len() + (new_loops as usize),
            "bytes_stored": bytes_written
        })),
    )
        .into_response();
    apply_cors_headers(&mut resp, origin.as_deref());
    Ok(resp)
}

async fn record_page_visits_and_detect_loops(
    state: &AppState,
    project: &ProjectRecord,
    session_id: &str,
    session_started_at: DateTime<Utc>,
    last_seen_at: DateTime<Utc>,
    page_visits: &HashMap<String, i32>,
) -> AppResult<i32> {
    let mut newly_flagged_loops = 0i32;

    for (path, visits) in page_visits {
        sqlx::query(
            "INSERT INTO session_pages (project_id, session_id, page_path, visit_count, loop_flagged, first_seen_at, last_seen_at) \
             VALUES (?, ?, ?, ?, FALSE, ?, ?) \
             ON DUPLICATE KEY UPDATE \
             visit_count = visit_count + VALUES(visit_count), \
             last_seen_at = GREATEST(last_seen_at, VALUES(last_seen_at))",
        )
        .bind(&project.id)
        .bind(session_id)
        .bind(path)
        .bind(*visits)
        .bind(last_seen_at.naive_utc())
        .bind(last_seen_at.naive_utc())
        .execute(&state.pool)
        .await?;

        let row: Option<(i32, bool)> = sqlx::query_as(
            "SELECT visit_count, loop_flagged FROM session_pages WHERE session_id = ? AND page_path = ?",
        )
        .bind(session_id)
        .bind(path)
        .fetch_optional(&state.pool)
        .await?;

        if let Some((total_visits, false)) = row {
            if total_visits >= 3 {
                sqlx::query(
                    "UPDATE session_pages SET loop_flagged = TRUE WHERE session_id = ? AND page_path = ?",
                )
                .bind(session_id)
                .bind(path)
                .execute(&state.pool)
                .await?;

                let offset_ms = (last_seen_at - session_started_at).num_milliseconds().max(0);
                sqlx::query(
                    "INSERT INTO session_problems \
                     (project_id, session_id, kind, page_url, page_path, target_selector, summary, severity, occurred_at, offset_ms) \
                     VALUES (?, ?, 'loop_session', ?, ?, NULL, ?, 2, ?, ?)",
                )
                .bind(&project.id)
                .bind(session_id)
                .bind(path)
                .bind(path)
                .bind(format!("Repeated navigation loop on {path} ({total_visits} visits)"))
                .bind(last_seen_at.naive_utc())
                .bind(offset_ms)
                .execute(&state.pool)
                .await?;

                newly_flagged_loops += 1;
            }
        }
    }

    Ok(newly_flagged_loops)
}

async fn insert_problems(
    state: &AppState,
    project_id: &str,
    session_id: &str,
    session_started_at: DateTime<Utc>,
    problems: &[DetectedProblem],
) -> AppResult<()> {
    for p in problems {
        let offset_ms = (p.occurred_at - session_started_at)
            .num_milliseconds()
            .max(p.offset_ms)
            .max(0);

        sqlx::query(
            "INSERT INTO session_problems \
             (project_id, session_id, kind, page_url, page_path, target_selector, summary, severity, occurred_at, offset_ms) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(project_id)
        .bind(session_id)
        .bind(p.kind)
        .bind(truncate_str(&p.page_url, 1024))
        .bind(truncate_str(&p.page_path, 255))
        .bind(p.target_selector.as_deref().map(|s| truncate_str(s, 255)))
        .bind(truncate_str(&p.summary, 512))
        .bind(p.severity)
        .bind(p.occurred_at.naive_utc())
        .bind(offset_ms)
        .execute(&state.pool)
        .await?;
    }
    Ok(())
}

pub fn analyze_chunk(
    events: &[TelemetryEvent],
    default_url: &str,
    session_started_at: DateTime<Utc>,
) -> ChunkAnalysis {
    let mut out = ChunkAnalysis::default();
    let mut current_url = default_url.to_string();

    for ev in events {
        out.max_ts = Some(out.max_ts.map_or(ev.ts, |prev| prev.max(ev.ts)));
        let occurred_at = ms_to_datetime(ev.ts).unwrap_or(session_started_at);
        let offset_ms = (occurred_at - session_started_at).num_milliseconds().max(0);

        match ev.channel.as_str() {
            "nav" => {
                if let Some(url) = ev.data.get("url").and_then(Value::as_str) {
                    current_url = url.to_string();
                    out.last_url = Some(current_url.clone());
                    let path = normalize_page_path(url);
                    *out.page_transitions.entry(path).or_insert(0) += 1;
                }
            }
            "friction" => {
                let kind = ev.data.get("kind").and_then(Value::as_str).unwrap_or("");
                let page_url = ev
                    .data
                    .get("url")
                    .and_then(Value::as_str)
                    .unwrap_or(&current_url)
                    .to_string();
                let page_path = normalize_page_path(&page_url);
                let selector = ev
                    .data
                    .get("selector")
                    .and_then(Value::as_str)
                    .map(|s| s.to_string());
                let text = ev
                    .data
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();

                if kind == "rage_click" {
                    out.rage_clicks += 1;
                    let count = ev.data.get("count").and_then(Value::as_i64).unwrap_or(3);
                    let label = if !text.is_empty() {
                        format!("Rage click ({count}x) on \"{text}\"")
                    } else if let Some(ref sel) = selector {
                        format!("Rage click ({count}x) on {sel}")
                    } else {
                        format!("Rage click ({count}x)")
                    };
                    out.problems.push(DetectedProblem {
                        kind: "rage_click",
                        page_url,
                        page_path,
                        target_selector: selector,
                        summary: label,
                        severity: 2,
                        occurred_at,
                        offset_ms,
                    });
                } else if kind == "dead_click" {
                    out.dead_clicks += 1;
                    let label = if !text.is_empty() {
                        format!("Dead click on \"{text}\"")
                    } else if let Some(ref sel) = selector {
                        format!("Dead click on {sel}")
                    } else {
                        "Dead click (no UI or network response)".to_string()
                    };
                    out.problems.push(DetectedProblem {
                        kind: "dead_click",
                        page_url,
                        page_path,
                        target_selector: selector,
                        summary: label,
                        severity: 1,
                        occurred_at,
                        offset_ms,
                    });
                }
            }
            "console" => {
                let level = ev.data.get("level").and_then(Value::as_str).unwrap_or("log");
                let kind = ev.data.get("kind").and_then(Value::as_str).unwrap_or("console");
                let msg = ev
                    .data
                    .get("message")
                    .and_then(Value::as_str)
                    .or_else(|| {
                        ev.data
                            .get("args")
                            .and_then(Value::as_array)
                            .and_then(|arr| arr.first())
                            .and_then(Value::as_str)
                    })
                    .unwrap_or("Uncaught error");

                if kind == "exception" || kind == "unhandledrejection" {
                    out.js_exceptions += 1;
                    out.console_errors += 1;
                    let page_url = ev
                        .data
                        .get("url")
                        .and_then(Value::as_str)
                        .unwrap_or(&current_url)
                        .to_string();
                    let page_path = normalize_page_path(&page_url);
                    out.problems.push(DetectedProblem {
                        kind: "js_exception",
                        page_url,
                        page_path,
                        target_selector: None,
                        summary: format!("{kind}: {msg}"),
                        severity: 3,
                        occurred_at,
                        offset_ms,
                    });
                } else if level == "error" {
                    out.console_errors += 1;
                }
            }
            "network" => {
                if let Some(tid) = ev
                    .data
                    .get("trace_id")
                    .and_then(Value::as_str)
                    .and_then(|s| crate::traces::normalize_hex_id(s, 32))
                {
                    out.trace_ids.push(tid);
                }
                let status = ev.data.get("status").and_then(Value::as_i64).unwrap_or(200);
                let method = ev.data.get("method").and_then(Value::as_str).unwrap_or("GET");
                let req_url = ev.data.get("url").and_then(Value::as_str).unwrap_or("");
                let page_url = ev
                    .data
                    .get("page_url")
                    .and_then(Value::as_str)
                    .unwrap_or(&current_url)
                    .to_string();
                let page_path = normalize_page_path(&page_url);

                if status >= 500 || status == 0 {
                    out.http_5xx += 1;
                    out.problems.push(DetectedProblem {
                        kind: "http_5xx",
                        page_url,
                        page_path,
                        target_selector: None,
                        summary: format!("{method} {req_url} -> HTTP {status}"),
                        severity: 3,
                        occurred_at,
                        offset_ms,
                    });
                } else if (400..500).contains(&status) {
                    out.http_4xx += 1;
                    out.problems.push(DetectedProblem {
                        kind: "http_4xx",
                        page_url,
                        page_path,
                        target_selector: None,
                        summary: format!("{method} {req_url} -> HTTP {status}"),
                        severity: 2,
                        occurred_at,
                        offset_ms,
                    });
                }
            }
            _ => {}
        }
    }

    out
}

pub fn compute_friction_score(
    console_errors: i32,
    js_exceptions: i32,
    http_4xx: i32,
    http_5xx: i32,
    rage_clicks: i32,
    dead_clicks: i32,
    loops: i32,
) -> i32 {
    let non_exception_console = (console_errors - js_exceptions).max(0);
    let raw = js_exceptions * 20
        + http_5xx * 25
        + rage_clicks * 15
        + loops * 15
        + http_4xx * 8
        + dead_clicks * 8
        + non_exception_console * 4;
    raw.clamp(0, 100)
}

pub fn normalize_page_path(raw: &str) -> String {
    if raw.is_empty() {
        return "/".to_string();
    }
    let path = if let Ok(parsed) = Url::parse(raw) {
        parsed.path().to_string()
    } else {
        raw.split('?').next().unwrap_or("/").split('#').next().unwrap_or("/").to_string()
    };

    if path.is_empty() {
        "/".to_string()
    } else if path.len() > 255 {
        path.chars().take(255).collect()
    } else {
        path
    }
}

pub(crate) fn decode_body(headers: &HeaderMap, body: &Bytes, max_uncompressed: usize) -> AppResult<Vec<u8>> {
    let encoding = header_str(headers, header::CONTENT_ENCODING)
        .unwrap_or("")
        .to_lowercase();

    if encoding.contains("gzip") {
        let mut decoder = GzDecoder::new(&body[..]).take((max_uncompressed + 1) as u64);
        let mut out = Vec::new();
        decoder
            .read_to_end(&mut out)
            .map_err(|e| AppError::BadRequest(format!("Invalid gzip body: {e}")))?;
        if out.len() > max_uncompressed {
            return Err(AppError::PayloadTooLarge("Decompressed payload exceeds limit".to_string()));
        }
        Ok(out)
    } else {
        Ok(body.to_vec())
    }
}

pub(crate) fn extract_project_key(headers: &HeaderMap, query: &IngestQuery) -> Option<String> {
    if let Some(val) = headers.get("x-project-key").and_then(|v| v.to_str().ok()) {
        let trimmed = val.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    query.pk.as_ref().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub(crate) fn header_str(headers: &HeaderMap, name: header::HeaderName) -> Option<&str> {
    headers.get(name).and_then(|v| v.to_str().ok())
}

pub(crate) fn apply_cors_headers(resp: &mut Response, origin: Option<&str>) {
    let headers = resp.headers_mut();
    if let Some(orig) = origin {
        if let Ok(val) = HeaderValue::from_str(orig) {
            headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, val);
        }
    }
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("POST, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Content-Type, Content-Encoding, X-Project-Key, Authorization"),
    );
    headers.insert(
        header::ACCESS_CONTROL_MAX_AGE,
        HeaderValue::from_static("600"),
    );
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
}

pub(crate) fn validate_session_id(id: &str) -> AppResult<()> {
    if id.is_empty()
        || id.len() > 36
        || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err(AppError::BadRequest("Invalid session_id format".to_string()));
    }
    Ok(())
}

fn ms_to_datetime(ms: i64) -> Option<DateTime<Utc>> {
    DateTime::<Utc>::from_timestamp_millis(ms)
}

pub(crate) fn truncate_str(input: &str, max_chars: usize) -> String {
    input.chars().take(max_chars).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{write::GzEncoder, Compression};
    use std::io::Write;

    #[test]
    fn analyzer_detects_friction_and_computes_score() {
        let started = Utc::now();
        let base_ts = started.timestamp_millis();
        let events = vec![
            TelemetryEvent {
                channel: "nav".into(),
                ts: base_ts + 100,
                data: json!({ "url": "https://shop.test/checkout?step=2" }),
            },
            TelemetryEvent {
                channel: "friction".into(),
                ts: base_ts + 500,
                data: json!({ "kind": "rage_click", "selector": "#pay-btn", "text": "Pay now", "count": 4 }),
            },
            TelemetryEvent {
                channel: "console".into(),
                ts: base_ts + 800,
                data: json!({ "kind": "exception", "level": "error", "message": "TypeError: card is undefined" }),
            },
            TelemetryEvent {
                channel: "network".into(),
                ts: base_ts + 1200,
                data: json!({ "method": "POST", "url": "/api/charge", "status": 502 }),
            },
        ];

        let res = analyze_chunk(&events, "https://shop.test/cart", started);
        assert_eq!(res.rage_clicks, 1);
        assert_eq!(res.js_exceptions, 1);
        assert_eq!(res.http_5xx, 1);
        assert_eq!(res.problems.len(), 3);
        assert_eq!(res.problems[0].page_path, "/checkout");

        let score = compute_friction_score(
            res.console_errors,
            res.js_exceptions,
            res.http_4xx,
            res.http_5xx,
            res.rage_clicks,
            res.dead_clicks,
            0,
        );
        assert_eq!(score, 60);
    }

    #[test]
    fn gzip_decoder_enforces_size_cap() {
        let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
        encoder.write_all(br#"{"ok":true}"#).unwrap();
        let gz = Bytes::from(encoder.finish().unwrap());

        let mut headers = HeaderMap::new();
        headers.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));

        let decoded = decode_body(&headers, &gz, 1024).expect("decode ok");
        assert_eq!(decoded, br#"{"ok":true}"#);

        let err = decode_body(&headers, &gz, 4);
        assert!(matches!(err, Err(AppError::PayloadTooLarge(_))));
    }
}
