use chrono::{DateTime, NaiveDate, Utc};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct SessionSummaryView {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub visitor_key: String,
    pub external_user_id: Option<String>,
    pub user_email: Option<String>,
    pub user_agent: String,
    pub viewport_width: i32,
    pub viewport_height: i32,
    pub entry_url: String,
    pub entry_path: String,
    pub last_url: String,
    pub last_path: String,
    pub session_date: NaiveDate,
    pub started_at: DateTime<Utc>,
    pub last_seen_at: DateTime<Utc>,
    pub duration_ms: i64,
    pub event_count: i32,
    pub console_error_count: i32,
    pub js_exception_count: i32,
    pub http_4xx_count: i32,
    pub http_5xx_count: i32,
    pub rage_click_count: i32,
    pub dead_click_count: i32,
    pub loop_count: i32,
    pub friction_score: i32,
    pub blob_bytes: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LiveEvent {
    SessionUpsert { session: SessionSummaryView },
    SessionDeleted { session_id: String, project_id: String },
}

pub fn derive_visitor_key(
    external_user_id: Option<&str>,
    user_email: Option<&str>,
    session_id: &str,
) -> String {
    if let Some(email) = user_email.map(str::trim).filter(|s| !s.is_empty()) {
        return email.to_lowercase().chars().take(255).collect();
    }
    if let Some(uid) = external_user_id.map(str::trim).filter(|s| !s.is_empty()) {
        return uid.chars().take(255).collect();
    }
    format!("anon:{session_id}")
}
