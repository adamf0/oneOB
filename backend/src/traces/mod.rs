use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sqlx::{MySqlPool, QueryBuilder};

use crate::{
    auth::{find_project_by_key, is_origin_allowed, AuthUser},
    error::{AppError, AppResult},
    ingest::{
        apply_cors_headers, decode_body, extract_project_key, header_str, truncate_str,
        validate_session_id, IngestQuery,
    },
    state::AppState,
};

const MAX_SPANS_PER_REQUEST: usize = 1000;
const MAX_JSON_FIELD_BYTES: usize = 32 * 1024;
const MAX_ATTR_STR_CHARS: usize = 4096;
const SESSION_ATTR_KEYS: &[&str] = &[
    "session.replay.id",
    "session_replay.id",
    "session_replay_id",
    "x-session-replay-id",
    "http.request.header.x_session_replay_id",
];
const SENSITIVE_KEY_PARTS: &[&str] = &[
    "password",
    "passwd",
    "secret",
    "token",
    "authorization",
    "cookie",
    "api_key",
    "apikey",
    "x-api-key",
    "x-project-key",
    "credit_card",
    "card_number",
    "cvv",
    "ssn",
];

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpExportTraceRequest {
    #[serde(default)]
    resource_spans: Vec<OtlpResourceSpans>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpResourceSpans {
    #[serde(default)]
    resource: Option<OtlpResource>,
    #[serde(default)]
    scope_spans: Vec<OtlpScopeSpans>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpResource {
    #[serde(default)]
    attributes: Vec<OtlpKeyValue>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpScopeSpans {
    #[serde(default)]
    spans: Vec<OtlpSpan>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpSpan {
    #[serde(default)]
    trace_id: String,
    #[serde(default)]
    span_id: String,
    #[serde(default)]
    parent_span_id: Option<String>,
    #[serde(default)]
    name: String,
    #[serde(default)]
    kind: Value,
    #[serde(default)]
    start_time_unix_nano: Value,
    #[serde(default)]
    end_time_unix_nano: Value,
    #[serde(default)]
    attributes: Vec<OtlpKeyValue>,
    #[serde(default)]
    events: Vec<OtlpEvent>,
    #[serde(default)]
    status: Option<OtlpStatus>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpEvent {
    #[serde(default)]
    time_unix_nano: Value,
    #[serde(default)]
    name: String,
    #[serde(default)]
    attributes: Vec<OtlpKeyValue>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OtlpStatus {
    #[serde(default)]
    code: Value,
    #[serde(default)]
    message: String,
}

#[derive(Debug, Deserialize)]
struct OtlpKeyValue {
    key: String,
    #[serde(default)]
    value: Option<Value>,
}

#[derive(Debug)]
struct NormalizedSpan {
    trace_id: String,
    span_id: String,
    parent_span_id: Option<String>,
    session_id: Option<String>,
    service_name: String,
    name: String,
    kind: i8,
    status_code: i8,
    status_message: String,
    start_time_ns: i64,
    duration_ms: f64,
    db_system: Option<String>,
    db_statement: Option<String>,
    http_method: Option<String>,
    http_route: Option<String>,
    http_status: Option<i32>,
    attributes_json: String,
    events_json: String,
}

#[derive(Debug, Serialize)]
pub struct TraceSpanView {
    pub trace_id: String,
    pub span_id: String,
    pub parent_span_id: Option<String>,
    pub service_name: String,
    pub name: String,
    pub kind: i8,
    pub status_code: i8,
    pub status_message: String,
    pub start_time_ms: i64,
    pub offset_ms: f64,
    pub duration_ms: f64,
    pub db_system: Option<String>,
    pub db_statement: Option<String>,
    pub http_method: Option<String>,
    pub http_route: Option<String>,
    pub http_status: Option<i32>,
    pub attributes: Value,
    pub events: Value,
}

#[derive(Debug, Serialize)]
pub struct SessionTraceGroup {
    pub trace_id: String,
    pub service_name: String,
    pub root_name: String,
    pub http_method: Option<String>,
    pub http_route: Option<String>,
    pub http_status: Option<i32>,
    pub start_time_ms: i64,
    pub duration_ms: f64,
    pub span_count: usize,
    pub sql_count: usize,
    pub event_count: usize,
    pub has_error: bool,
    pub spans: Vec<TraceSpanView>,
}

#[derive(Debug, Serialize)]
pub struct SessionTracesResponse {
    pub session_id: String,
    pub traces: Vec<SessionTraceGroup>,
    pub query_ms: u64,
}

#[derive(sqlx::FromRow)]
struct SpanRow {
    trace_id: String,
    span_id: String,
    parent_span_id: Option<String>,
    service_name: String,
    name: String,
    kind: i8,
    status_code: i8,
    status_message: String,
    start_time_ns: i64,
    duration_ms: f64,
    db_system: Option<String>,
    db_statement: Option<String>,
    http_method: Option<String>,
    http_route: Option<String>,
    http_status: Option<i32>,
    attributes_json: String,
    events_json: String,
}

pub fn normalize_hex_id(raw: &str, expected_len: usize) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() != expected_len || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.bytes().all(|b| b == b'0') {
        return None;
    }
    Some(lower)
}

fn parse_nano(val: &Value) -> i64 {
    match val {
        Value::String(s) => s.trim().parse::<i64>().unwrap_or(0),
        Value::Number(n) => n.as_i64().unwrap_or(0),
        _ => 0,
    }
}

fn parse_span_kind(val: &Value) -> i8 {
    match val {
        Value::Number(n) => n.as_i64().unwrap_or(0).clamp(0, 5) as i8,
        Value::String(s) => match s.as_str() {
            "SPAN_KIND_INTERNAL" => 1,
            "SPAN_KIND_SERVER" => 2,
            "SPAN_KIND_CLIENT" => 3,
            "SPAN_KIND_PRODUCER" => 4,
            "SPAN_KIND_CONSUMER" => 5,
            _ => s.parse::<i8>().unwrap_or(0).clamp(0, 5),
        },
        _ => 0,
    }
}

fn parse_status_code(val: &Value) -> i8 {
    match val {
        Value::Number(n) => n.as_i64().unwrap_or(0).clamp(0, 2) as i8,
        Value::String(s) => match s.as_str() {
            "STATUS_CODE_OK" => 1,
            "STATUS_CODE_ERROR" => 2,
            _ => s.parse::<i8>().unwrap_or(0).clamp(0, 2),
        },
        _ => 0,
    }
}

fn is_sensitive_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    SENSITIVE_KEY_PARTS.iter().any(|part| lower.contains(part))
}

fn decode_any_value(val: &Value, depth: u8) -> Value {
    if depth >= 4 {
        return Value::String("[nested]".to_string());
    }
    let Some(obj) = val.as_object() else {
        return val.clone();
    };
    if let Some(s) = obj.get("stringValue").and_then(Value::as_str) {
        return Value::String(truncate_str(s, MAX_ATTR_STR_CHARS));
    }
    if let Some(b) = obj.get("boolValue").and_then(Value::as_bool) {
        return Value::Bool(b);
    }
    if let Some(i) = obj.get("intValue") {
        if let Some(n) = i.as_i64() {
            return json!(n);
        }
        if let Some(s) = i.as_str() {
            if let Ok(n) = s.parse::<i64>() {
                return json!(n);
            }
            return Value::String(truncate_str(s, 64));
        }
    }
    if let Some(d) = obj.get("doubleValue") {
        return d.clone();
    }
    if let Some(arr) = obj.get("arrayValue").and_then(|a| a.get("values")).and_then(Value::as_array) {
        let items: Vec<Value> = arr.iter().take(64).map(|v| decode_any_value(v, depth + 1)).collect();
        return Value::Array(items);
    }
    if let Some(kvs) = obj.get("kvlistValue").and_then(|a| a.get("values")).and_then(Value::as_array) {
        let mut map = Map::new();
        for item in kvs.iter().take(64) {
            if let Some(k) = item.get("key").and_then(Value::as_str) {
                let decoded = if is_sensitive_key(k) {
                    Value::String("[REDACTED]".to_string())
                } else {
                    item.get("value")
                        .map(|v| decode_any_value(v, depth + 1))
                        .unwrap_or(Value::Null)
                };
                map.insert(truncate_str(k, 128), decoded);
            }
        }
        return Value::Object(map);
    }
    if obj.contains_key("bytesValue") {
        return Value::String("[bytes]".to_string());
    }
    Value::Null
}

fn decode_attr_map(kvs: &[OtlpKeyValue]) -> Map<String, Value> {
    let mut map = Map::new();
    for kv in kvs.iter().take(128) {
        let key = truncate_str(&kv.key, 128);
        let decoded = if is_sensitive_key(&key) {
            Value::String("[REDACTED]".to_string())
        } else {
            kv.value
                .as_ref()
                .map(|v| decode_any_value(v, 0))
                .unwrap_or(Value::Null)
        };
        map.insert(key, decoded);
    }
    map
}

fn extract_session_from_map(attrs: &Map<String, Value>) -> Option<String> {
    for &key in SESSION_ATTR_KEYS {
        let Some(val) = attrs.get(key) else { continue };
        let candidate = match val {
            Value::String(s) => Some(s.trim()),
            Value::Array(arr) => arr.first().and_then(Value::as_str).map(str::trim),
            _ => None,
        };
        if let Some(id) = candidate {
            if validate_session_id(id).is_ok() {
                return Some(id.to_string());
            }
        }
    }
    None
}

fn first_str_attr(attrs: &Map<String, Value>, keys: &[&str], max_chars: usize) -> Option<String> {
    for &k in keys {
        if let Some(s) = attrs.get(k).and_then(Value::as_str) {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                return Some(truncate_str(trimmed, max_chars));
            }
        }
    }
    None
}

fn first_int_attr(attrs: &Map<String, Value>, keys: &[&str]) -> Option<i32> {
    for &k in keys {
        if let Some(n) = attrs.get(k).and_then(Value::as_i64) {
            return i32::try_from(n).ok();
        }
    }
    None
}

fn serialize_capped(val: &Value, fallback: &str) -> String {
    match serde_json::to_string(val) {
        Ok(s) if s.len() <= MAX_JSON_FIELD_BYTES => s,
        _ => fallback.to_string(),
    }
}

fn flatten_otlp_request(req: OtlpExportTraceRequest) -> Vec<NormalizedSpan> {
    let mut out = Vec::new();
    for rs in req.resource_spans {
        let res_attrs = rs
            .resource
            .map(|r| decode_attr_map(&r.attributes))
            .unwrap_or_default();
        let service_name = first_str_attr(&res_attrs, &["service.name"], 128).unwrap_or_default();
        let res_session = extract_session_from_map(&res_attrs);

        for ss in rs.scope_spans {
            for sp in ss.spans {
                if out.len() >= MAX_SPANS_PER_REQUEST {
                    return out;
                }
                let Some(trace_id) = normalize_hex_id(&sp.trace_id, 32) else {
                    continue;
                };
                let Some(span_id) = normalize_hex_id(&sp.span_id, 16) else {
                    continue;
                };
                let parent_span_id = sp
                    .parent_span_id
                    .as_deref()
                    .and_then(|p| normalize_hex_id(p, 16));

                let attrs = decode_attr_map(&sp.attributes);
                let session_id = extract_session_from_map(&attrs).or_else(|| res_session.clone());
                let start_ns = parse_nano(&sp.start_time_unix_nano);
                let end_ns = parse_nano(&sp.end_time_unix_nano);
                let duration_ms = ((end_ns.saturating_sub(start_ns)).max(0) as f64) / 1_000_000.0;
                let (status_code, status_message) = match sp.status {
                    Some(st) => (parse_status_code(&st.code), truncate_str(&st.message, 512)),
                    None => (0, String::new()),
                };

                let events: Vec<Value> = sp
                    .events
                    .iter()
                    .take(64)
                    .map(|ev| {
                        let ev_ns = parse_nano(&ev.time_unix_nano);
                        let offset_ms =
                            ((ev_ns.saturating_sub(start_ns)).max(0) as f64) / 1_000_000.0;
                        json!({
                            "name": truncate_str(&ev.name, 128),
                            "offset_ms": (offset_ms * 100.0).round() / 100.0,
                            "attributes": Value::Object(decode_attr_map(&ev.attributes)),
                        })
                    })
                    .collect();

                let db_system = first_str_attr(&attrs, &["db.system.name", "db.system"], 64);
                let db_statement =
                    first_str_attr(&attrs, &["db.query.text", "db.statement"], 4096);
                let http_method =
                    first_str_attr(&attrs, &["http.request.method", "http.method"], 16)
                        .map(|m| m.to_ascii_uppercase());
                let http_route =
                    first_str_attr(&attrs, &["http.route", "url.path", "http.target"], 255);
                let http_status =
                    first_int_attr(&attrs, &["http.response.status_code", "http.status_code"]);

                out.push(NormalizedSpan {
                    trace_id,
                    span_id,
                    parent_span_id,
                    session_id,
                    service_name: service_name.clone(),
                    name: truncate_str(&sp.name, 255),
                    kind: parse_span_kind(&sp.kind),
                    status_code,
                    status_message,
                    start_time_ns: start_ns,
                    duration_ms,
                    db_system,
                    db_statement,
                    http_method,
                    http_route,
                    http_status,
                    attributes_json: serialize_capped(
                        &Value::Object(attrs),
                        r#"{"_truncated":true}"#,
                    ),
                    events_json: serialize_capped(&Value::Array(events), "[]"),
                });
            }
        }
    }
    out
}

fn extract_trace_project_key(headers: &HeaderMap, query: &IngestQuery) -> Option<String> {
    if let Some(key) = extract_project_key(headers, query) {
        return Some(key);
    }
    let auth = header_str(headers, header::AUTHORIZATION)?;
    let token = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer "))?.trim();
    if token.starts_with("pk_") {
        Some(token.to_string())
    } else {
        None
    }
}

pub async fn link_session_traces(
    pool: &MySqlPool,
    project_id: &str,
    session_id: &str,
    trace_ids: &[String],
) -> Result<(), sqlx::Error> {
    if trace_ids.is_empty() {
        return Ok(());
    }
    let mut seen = HashSet::new();
    for raw in trace_ids {
        let Some(tid) = normalize_hex_id(raw, 32) else {
            continue;
        };
        if !seen.insert(tid.clone()) {
            continue;
        }
        sqlx::query(
            "INSERT INTO session_traces (trace_id, project_id, session_id) \
             VALUES (?, ?, ?) \
             ON DUPLICATE KEY UPDATE session_id = VALUES(session_id)",
        )
        .bind(&tid)
        .bind(project_id)
        .bind(session_id)
        .execute(pool)
        .await?;

        sqlx::query(
            "UPDATE trace_spans SET session_id = ? \
             WHERE project_id = ? AND trace_id = ? AND session_id IS NULL",
        )
        .bind(session_id)
        .bind(project_id)
        .bind(&tid)
        .execute(pool)
        .await?;
    }
    Ok(())
}

/// OTLP/HTTP JSON trace receiver (`POST /v1/traces`) for hybrid OpenTelemetry Collector fan-out.
pub async fn ingest_traces(
    State(state): State<AppState>,
    Query(query): Query<IngestQuery>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Response> {
    if body.is_empty() {
        return Ok((StatusCode::OK, Json(json!({ "acceptedSpans": 0 }))).into_response());
    }
    if body.len() > state.config.max_ingest_bytes {
        return Err(AppError::PayloadTooLarge("Trace payload exceeds limit".to_string()));
    }

    if let Some(ct) = header_str(&headers, header::CONTENT_TYPE) {
        if ct.to_ascii_lowercase().contains("protobuf") {
            return Err(AppError::BadRequest(
                "Only OTLP/HTTP JSON is supported; set encoding: json on your OTel Collector otlphttp exporter"
                    .to_string(),
            ));
        }
    }

    let api_key = extract_trace_project_key(&headers, &query).ok_or_else(|| {
        AppError::Unauthorized("Missing X-Project-Key header, Bearer pk_ token, or pk query param".to_string())
    })?;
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
    let payload: OtlpExportTraceRequest = serde_json::from_slice(&raw_json)
        .map_err(|e| AppError::BadRequest(format!("Invalid OTLP JSON trace payload: {e}")))?;

    let spans = flatten_otlp_request(payload);
    if spans.is_empty() {
        let mut resp = (StatusCode::OK, Json(json!({ "acceptedSpans": 0 }))).into_response();
        apply_cors_headers(&mut resp, origin.as_deref());
        return Ok(resp);
    }

    let mut discovered_links: HashMap<String, String> = HashMap::new();
    let mut all_trace_ids: HashSet<String> = HashSet::new();
    for sp in &spans {
        all_trace_ids.insert(sp.trace_id.clone());
        if let Some(ref sid) = sp.session_id {
            discovered_links.entry(sp.trace_id.clone()).or_insert_with(|| sid.clone());
        }
    }

    // Resolve any trace_ids already linked by earlier browser /v1/ingest or root-span batches.
    let mut resolved_links = discovered_links.clone();
    let unresolved: Vec<&String> = all_trace_ids
        .iter()
        .filter(|tid| !resolved_links.contains_key(*tid))
        .collect();
    if !unresolved.is_empty() {
        let mut qb = QueryBuilder::new(
            "SELECT trace_id, session_id FROM session_traces WHERE project_id = ",
        );
        qb.push_bind(&project.id);
        qb.push(" AND trace_id IN (");
        {
            let mut sep = qb.separated(", ");
            for tid in unresolved {
                sep.push_bind(tid);
            }
        }
        qb.push(")");
        let rows: Vec<(String, String)> = qb.build_query_as().fetch_all(&state.pool).await?;
        for (tid, sid) in rows {
            resolved_links.insert(tid, sid);
        }
    }

    let mut linked_count = 0usize;
    for sp in &spans {
        let sid = sp
            .session_id
            .as_ref()
            .or_else(|| resolved_links.get(&sp.trace_id));
        if sid.is_some() {
            linked_count += 1;
        }
        sqlx::query(
            "INSERT INTO trace_spans \
             (project_id, trace_id, span_id, parent_span_id, session_id, service_name, name, kind, \
              status_code, status_message, start_time_ns, duration_ms, db_system, db_statement, \
              http_method, http_route, http_status, attributes_json, events_json) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE \
              session_id = COALESCE(session_id, VALUES(session_id)), \
              duration_ms = VALUES(duration_ms), \
              status_code = VALUES(status_code), \
              status_message = VALUES(status_message), \
              attributes_json = VALUES(attributes_json), \
              events_json = VALUES(events_json)",
        )
        .bind(&project.id)
        .bind(&sp.trace_id)
        .bind(&sp.span_id)
        .bind(&sp.parent_span_id)
        .bind(sid)
        .bind(&sp.service_name)
        .bind(&sp.name)
        .bind(sp.kind)
        .bind(sp.status_code)
        .bind(&sp.status_message)
        .bind(sp.start_time_ns)
        .bind(sp.duration_ms)
        .bind(&sp.db_system)
        .bind(&sp.db_statement)
        .bind(&sp.http_method)
        .bind(&sp.http_route)
        .bind(sp.http_status)
        .bind(&sp.attributes_json)
        .bind(&sp.events_json)
        .execute(&state.pool)
        .await?;
    }

    // Persist newly discovered session.replay.id links and backfill any out-of-order child spans.
    let mut by_session: HashMap<String, Vec<String>> = HashMap::new();
    for (tid, sid) in discovered_links {
        by_session.entry(sid).or_default().push(tid);
    }
    for (sid, tids) in by_session {
        link_session_traces(&state.pool, &project.id, &sid, &tids).await?;
    }

    let mut resp = (
        StatusCode::OK,
        Json(json!({ "acceptedSpans": spans.len(), "linkedSpans": linked_count })),
    )
        .into_response();
    apply_cors_headers(&mut resp, origin.as_deref());
    Ok(resp)
}

/// Returns all backend OpenTelemetry traces linked to a session UUID, grouped by trace_id.
pub async fn get_session_traces(
    State(state): State<AppState>,
    _user: AuthUser,
    Path(session_id): Path<String>,
) -> AppResult<Json<SessionTracesResponse>> {
    let started = Instant::now();

    let project_id: Option<(String,)> =
        sqlx::query_as("SELECT project_id FROM sessions WHERE id = ?")
            .bind(&session_id)
            .fetch_optional(&state.pool)
            .await?;
    let Some((project_id,)) = project_id else {
        return Err(AppError::NotFound("Session not found".to_string()));
    };

    let tids_fut = sqlx::query_as::<_, (String,)>(
        "SET STATEMENT max_statement_time=5 FOR \
         SELECT trace_id FROM session_traces \
         WHERE session_id = ? AND project_id = ? \
         ORDER BY created_at ASC LIMIT 200",
    )
    .bind(&session_id)
    .bind(&project_id)
    .fetch_all(&state.pool);

    let trace_ids: Vec<String> = tokio::time::timeout(Duration::from_secs(5), tids_fut)
        .await
        .map_err(|_| AppError::Internal("Trace lookup timed out".to_string()))??
        .into_iter()
        .map(|(id,)| id)
        .collect();

    if trace_ids.is_empty() {
        return Ok(Json(SessionTracesResponse {
            session_id,
            traces: Vec::new(),
            query_ms: started.elapsed().as_millis() as u64,
        }));
    }

    let mut qb = QueryBuilder::new(
        "SET STATEMENT max_statement_time=5 FOR \
         SELECT trace_id, span_id, parent_span_id, service_name, name, kind, status_code, \
         status_message, start_time_ns, duration_ms, db_system, db_statement, \
         http_method, http_route, http_status, attributes_json, events_json \
         FROM trace_spans WHERE project_id = ",
    );
    qb.push_bind(&project_id);
    qb.push(" AND trace_id IN (");
    {
        let mut sep = qb.separated(", ");
        for tid in &trace_ids {
            sep.push_bind(tid);
        }
    }
    qb.push(") ORDER BY start_time_ns ASC LIMIT 1000");

    let rows: Vec<SpanRow> = tokio::time::timeout(
        Duration::from_secs(5),
        qb.build_query_as::<SpanRow>().fetch_all(&state.pool),
    )
    .await
    .map_err(|_| AppError::Internal("Trace span query timed out".to_string()))??;

    let mut grouped: HashMap<String, Vec<SpanRow>> = HashMap::new();
    for row in rows {
        grouped.entry(row.trace_id.clone()).or_default().push(row);
    }

    let mut traces = Vec::with_capacity(grouped.len());
    for (trace_id, mut group_rows) in grouped {
        group_rows.sort_by_key(|r| r.start_time_ns);
        let min_start_ns = group_rows.first().map(|r| r.start_time_ns).unwrap_or(0);
        let max_end_ns = group_rows
            .iter()
            .map(|r| r.start_time_ns.saturating_add((r.duration_ms.max(0.0) * 1_000_000.0) as i64))
            .max()
            .unwrap_or(min_start_ns);

        let span_id_set: HashSet<&str> = group_rows.iter().map(|r| r.span_id.as_str()).collect();
        let root_row = group_rows
            .iter()
            .find(|r| {
                r.kind == 2
                    && r.parent_span_id
                        .as_deref()
                        .map_or(true, |p| !span_id_set.contains(p))
            })
            .or_else(|| {
                group_rows.iter().find(|r| {
                    r.parent_span_id
                        .as_deref()
                        .map_or(true, |p| !span_id_set.contains(p))
                })
            })
            .or_else(|| group_rows.first());

        let service_name = root_row
            .map(|r| r.service_name.clone())
            .filter(|s| !s.is_empty())
            .or_else(|| group_rows.iter().find(|r| !r.service_name.is_empty()).map(|r| r.service_name.clone()))
            .unwrap_or_else(|| "backend".to_string());
        let root_name = root_row.map(|r| r.name.clone()).unwrap_or_default();
        let http_method = root_row.and_then(|r| r.http_method.clone());
        let http_route = root_row.and_then(|r| r.http_route.clone());
        let http_status = root_row.and_then(|r| r.http_status);

        let mut sql_count = 0usize;
        let mut event_count = 0usize;
        let mut has_error = false;
        let mut spans = Vec::with_capacity(group_rows.len());

        for r in group_rows {
            if r.db_statement.is_some() || r.db_system.is_some() {
                sql_count += 1;
            }
            if r.status_code == 2 || r.http_status.map_or(false, |s| s >= 500) {
                has_error = true;
            }
            let attributes: Value = serde_json::from_str(&r.attributes_json).unwrap_or_else(|_| json!({}));
            let events: Value = serde_json::from_str(&r.events_json).unwrap_or_else(|_| json!([]));
            if let Some(arr) = events.as_array() {
                event_count += arr.len();
            }
            let offset_ms = ((r.start_time_ns.saturating_sub(min_start_ns)) as f64) / 1_000_000.0;
            spans.push(TraceSpanView {
                trace_id: r.trace_id,
                span_id: r.span_id,
                parent_span_id: r.parent_span_id,
                service_name: r.service_name,
                name: r.name,
                kind: r.kind,
                status_code: r.status_code,
                status_message: r.status_message,
                start_time_ms: r.start_time_ns / 1_000_000,
                offset_ms,
                duration_ms: r.duration_ms,
                db_system: r.db_system,
                db_statement: r.db_statement,
                http_method: r.http_method,
                http_route: r.http_route,
                http_status: r.http_status,
                attributes,
                events,
            });
        }

        traces.push(SessionTraceGroup {
            trace_id,
            service_name,
            root_name,
            http_method,
            http_route,
            http_status,
            start_time_ms: min_start_ns / 1_000_000,
            duration_ms: ((max_end_ns.saturating_sub(min_start_ns)) as f64) / 1_000_000.0,
            span_count: spans.len(),
            sql_count,
            event_count,
            has_error,
            spans,
        });
    }

    traces.sort_by_key(|t| t.start_time_ms);

    Ok(Json(SessionTracesResponse {
        session_id,
        traces,
        query_ms: started.elapsed().as_millis() as u64,
    }))
}

pub async fn delete_session_traces(pool: &MySqlPool, session_id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM trace_spans WHERE session_id = ?")
        .bind(session_id)
        .execute(pool)
        .await?;
    sqlx::query("DELETE FROM session_traces WHERE session_id = ?")
        .bind(session_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn prune_orphan_and_expired_traces(
    pool: &MySqlPool,
    retention_days: i64,
    include_expired: bool,
) -> Result<u64, sqlx::Error> {
    let mut deleted = 0u64;
    // Drop unlinked background spans (healthchecks/cronjobs) after 15 minutes so MariaDB stays lean.
    loop {
        let res = sqlx::query(
            "DELETE FROM trace_spans \
             WHERE session_id IS NULL \
               AND received_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE) \
             LIMIT 2000",
        )
        .execute(pool)
        .await?;
        let n = res.rows_affected();
        deleted += n;
        if n < 2000 {
            break;
        }
    }

    if include_expired {
        loop {
            let res = sqlx::query(
                "DELETE FROM trace_spans \
                 WHERE received_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL ? DAY) \
                 LIMIT 2000",
            )
            .bind(retention_days)
            .execute(pool)
            .await?;
            let n = res.rows_affected();
            deleted += n;
            if n < 2000 {
                break;
            }
        }
        loop {
            let res = sqlx::query(
                "DELETE FROM session_traces \
                 WHERE created_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL ? DAY) \
                 LIMIT 2000",
            )
            .bind(retention_days)
            .execute(pool)
            .await?;
            let n = res.rows_affected();
            deleted += n;
            if n < 2000 {
                break;
            }
        }
    }

    Ok(deleted)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_otlp_json_and_redacts_sensitive_dump_fields() {
        let raw = json!({
            "resourceSpans": [{
                "resource": {
                    "attributes": [
                        { "key": "service.name", "value": { "stringValue": "orders-api" } }
                    ]
                },
                "scopeSpans": [{
                    "spans": [
                        {
                            "traceId": "4BF92F3577B34DA6A3CE929D0E0E4736",
                            "spanId": "00f067aa0ba902b7",
                            "parentSpanId": "0000000000000000",
                            "name": "POST /api/orders",
                            "kind": "SPAN_KIND_SERVER",
                            "startTimeUnixNano": "1734320000000000000",
                            "endTimeUnixNano": "1734320000450500000",
                            "attributes": [
                                { "key": "http.request.method", "value": { "stringValue": "post" } },
                                { "key": "http.route", "value": { "stringValue": "/api/orders" } },
                                { "key": "http.response.status_code", "value": { "intValue": "201" } },
                                { "key": "http.request.header.x_session_replay_id", "value": { "arrayValue": { "values": [{ "stringValue": "a1249eb1-de62-422d-8d72-674bdac13786" }] } } },
                                { "key": "user.password", "value": { "stringValue": "hunter2" } }
                            ],
                            "events": [{
                                "timeUnixNano": "1734320000100000000",
                                "name": "debug.dump",
                                "attributes": [
                                    { "key": "order_total", "value": { "intValue": 250000 } },
                                    { "key": "auth_token", "value": { "stringValue": "secret-jwt" } }
                                ]
                            }],
                            "status": { "code": "STATUS_CODE_OK" }
                        },
                        {
                            "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
                            "spanId": "11f067aa0ba902b8",
                            "parentSpanId": "00f067aa0ba902b7",
                            "name": "SELECT orders",
                            "kind": 3,
                            "startTimeUnixNano": "1734320000120000000",
                            "endTimeUnixNano": "1734320000320000000",
                            "attributes": [
                                { "key": "db.system.name", "value": { "stringValue": "mysql" } },
                                { "key": "db.query.text", "value": { "stringValue": "SELECT * FROM orders WHERE user_id = ?" } }
                            ],
                            "status": { "code": 2, "message": "lock wait timeout" }
                        },
                        {
                            "traceId": "invalid",
                            "spanId": "11f067aa0ba902b9",
                            "name": "dropped"
                        }
                    ]
                }]
            }]
        });

        let parsed: OtlpExportTraceRequest = serde_json::from_value(raw).unwrap();
        let spans = flatten_otlp_request(parsed);
        assert_eq!(spans.len(), 2);

        let root = &spans[0];
        assert_eq!(root.trace_id, "4bf92f3577b34da6a3ce929d0e0e4736");
        assert!(root.parent_span_id.is_none());
        assert_eq!(root.session_id.as_deref(), Some("a1249eb1-de62-422d-8d72-674bdac13786"));
        assert_eq!(root.http_method.as_deref(), Some("POST"));
        assert_eq!(root.http_status, Some(201));
        assert_eq!(root.kind, 2);
        assert_eq!(root.status_code, 1);
        assert!((root.duration_ms - 450.5).abs() < 0.01);
        let attrs: Value = serde_json::from_str(&root.attributes_json).unwrap();
        assert_eq!(attrs["user.password"], "[REDACTED]");
        let events: Value = serde_json::from_str(&root.events_json).unwrap();
        assert_eq!(events[0]["name"], "debug.dump");
        assert_eq!(events[0]["attributes"]["order_total"], 250000);
        assert_eq!(events[0]["attributes"]["auth_token"], "[REDACTED]");

        let child = &spans[1];
        assert_eq!(child.parent_span_id.as_deref(), Some("00f067aa0ba902b7"));
        assert_eq!(child.db_system.as_deref(), Some("mysql"));
        assert!(child.db_statement.as_deref().unwrap().starts_with("SELECT"));
        assert_eq!(child.status_code, 2);
    }
}
