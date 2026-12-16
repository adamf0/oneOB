use std::time::Duration;

use chrono::Utc;
use tokio::time::interval;

use crate::state::AppState;

/// Spawns daily retention cleanup and periodic session aggregation background workers.
pub fn spawn_background_workers(state: AppState) {
    let retention_state = state.clone();
    tokio::spawn(async move {
        // Run once shortly after boot, then every 6 hours to enforce the 30-day rolling policy.
        let mut ticker = interval(Duration::from_secs(6 * 60 * 60));
        loop {
            ticker.tick().await;
            if let Err(err) = run_retention_sweep(&retention_state).await {
                tracing::error!(error = %err, "retention sweep failed");
            }
        }
    });

    let agg_state = state;
    tokio::spawn(async move {
        let mut ticker = interval(Duration::from_secs(5 * 60));
        loop {
            ticker.tick().await;
            if let Err(err) = run_session_aggregator(&agg_state).await {
                tracing::error!(error = %err, "session aggregator failed");
            }
        }
    });
}

pub async fn run_retention_sweep(state: &AppState) -> Result<usize, sqlx::Error> {
    let mut total_deleted = 0usize;

    // Delete in bounded batches so cleanup never holds large locks or spikes memory.
    loop {
        let expired: Vec<(String, String)> = sqlx::query_as(
            "SELECT s.id, s.blob_path \
             FROM sessions s \
             JOIN projects p ON p.id = s.project_id \
             WHERE s.started_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL LEAST(p.retention_days, ?) DAY) \
             LIMIT 250",
        )
        .bind(state.config.retention_days)
        .fetch_all(&state.pool)
        .await?;

        if expired.is_empty() {
            break;
        }

        for (session_id, blob_path) in expired {
            let _ = state.storage.delete_blob(&blob_path).await;
            let _ = crate::traces::delete_session_traces(&state.pool, &session_id).await;
            sqlx::query("DELETE FROM sessions WHERE id = ?")
                .bind(&session_id)
                .execute(&state.pool)
                .await?;
            total_deleted += 1;
        }
    }

    let _ = crate::traces::prune_orphan_and_expired_traces(
        &state.pool,
        state.config.retention_days,
        true,
    )
    .await;

    let pruned_dirs = state
        .storage
        .prune_old_date_dirs(state.config.retention_days)
        .await
        .unwrap_or(0);

    if total_deleted > 0 || pruned_dirs > 0 {
        tracing::info!(
            deleted_sessions = total_deleted,
            pruned_date_dirs = pruned_dirs,
            "completed rolling retention cleanup"
        );
    }

    Ok(total_deleted)
}

pub async fn run_session_aggregator(state: &AppState) -> Result<u64, sqlx::Error> {
    let cutoff = (Utc::now() - chrono::Duration::minutes(15)).naive_utc();
    let res = sqlx::query(
        "UPDATE sessions \
         SET is_active = FALSE, \
             duration_ms = GREATEST(duration_ms, TIMESTAMPDIFF(MICROSECOND, started_at, last_seen_at) DIV 1000) \
         WHERE is_active = TRUE AND last_seen_at < ?",
    )
    .bind(cutoff)
    .execute(&state.pool)
    .await?;

    if res.rows_affected() > 0 {
        tracing::debug!(closed_sessions = res.rows_affected(), "finalized idle sessions");
    }
    let _ = crate::traces::prune_orphan_and_expired_traces(
        &state.pool,
        state.config.retention_days,
        false,
    )
    .await;
    Ok(res.rows_affected())
}
