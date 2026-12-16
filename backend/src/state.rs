use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use std::time::Instant;

use sqlx::MySqlPool;
use tokio::sync::broadcast;

use crate::{config::Config, models::LiveEvent, storage::ReplayStorage};

#[derive(Clone)]
pub struct AppState {
    pub pool: MySqlPool,
    pub config: Arc<Config>,
    pub storage: Arc<ReplayStorage>,
    pub started_at: Instant,
    pub events_tx: broadcast::Sender<LiveEvent>,
    pub project_names: Arc<RwLock<HashMap<String, String>>>,
}

impl AppState {
    pub fn project_name(&self, project_id: &str) -> String {
        self.project_names
            .read()
            .ok()
            .and_then(|map| map.get(project_id).cloned())
            .unwrap_or_else(|| "Unknown project".to_string())
    }

    pub fn set_project_name(&self, project_id: String, name: String) {
        if let Ok(mut map) = self.project_names.write() {
            map.insert(project_id, name);
        }
    }

    pub fn remove_project_name(&self, project_id: &str) {
        if let Ok(mut map) = self.project_names.write() {
            map.remove(project_id);
        }
    }

    pub async fn reload_project_cache(&self) -> Result<(), sqlx::Error> {
        let rows: Vec<(String, String)> = sqlx::query_as("SELECT id, name FROM projects")
            .fetch_all(&self.pool)
            .await?;
        if let Ok(mut map) = self.project_names.write() {
            map.clear();
            for (id, name) in rows {
                map.insert(id, name);
            }
        }
        Ok(())
    }
}
