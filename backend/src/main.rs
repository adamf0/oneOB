mod api;
mod auth;
mod config;
mod error;
mod ingest;
mod models;
mod state;
mod storage;
mod traces;
mod workers;

use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use axum::{
    extract::DefaultBodyLimit,
    http::{header, HeaderValue, Method},
    routing::{get, patch, post},
    Router,
};
use sqlx::mysql::MySqlPoolOptions;
use tokio::sync::broadcast;
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    services::ServeDir,
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{config::Config, state::AppState, storage::ReplayStorage};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "replay_backend=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env().map_err(|e| format!("configuration error: {e}"))?;
    let storage = ReplayStorage::new(config.data_dir.clone(), config.zstd_level)?;

    // Keep connection pool compact to stay well under the VPS RAM budget.
    let pool = MySqlPoolOptions::new()
        .max_connections(16)
        .min_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(300))
        .connect(&config.database_url)
        .await?;

    sqlx::migrate!("./migrations").run(&pool).await?;
    auth::bootstrap_admin(&pool, &config).await?;

    let (events_tx, _) = broadcast::channel(512);
    let state = AppState {
        pool,
        config: Arc::new(config.clone()),
        storage: Arc::new(storage),
        started_at: Instant::now(),
        events_tx,
        project_names: Arc::new(RwLock::new(HashMap::new())),
    };
    state.reload_project_cache().await?;

    workers::spawn_background_workers(state.clone());

    let dashboard_origins: Vec<HeaderValue> = config
        .dashboard_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    let dashboard_cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(dashboard_origins))
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    let api_router = Router::new()
        .route("/health", get(api::health))
        .route("/api/auth/login", post(api::login))
        .route("/api/auth/me", get(api::me))
        .route("/api/projects", get(api::list_projects).post(api::create_project))
        .route(
            "/api/projects/{id}",
            patch(api::update_project).delete(api::delete_project),
        )
        .route("/api/projects/{id}/rotate-key", post(api::rotate_project_key))
        .route("/api/problems", get(api::list_problem_pages))
        .route("/api/sessions", get(api::list_sessions))
        .route("/api/ws/sessions", get(api::ws_sessions))
        .route(
            "/api/sessions/{id}",
            get(api::get_session).delete(api::delete_session),
        )
        .route("/api/sessions/{id}/events", get(api::stream_session_events))
        .route("/api/sessions/{id}/traces", get(traces::get_session_traces))
        .route("/api/users", get(api::list_users).post(api::create_user))
        .route("/api/users/{id}", patch(api::update_user).delete(api::delete_user))
        .layer(dashboard_cors);

    // Ingestion uses dynamic per-project Origin allowlist validation instead of dashboard CORS.
    let ingest_router = Router::new()
        .route(
            "/v1/ingest",
            post(ingest::ingest_events).options(ingest::ingest_preflight),
        )
        .route(
            "/v1/traces",
            post(traces::ingest_traces).options(ingest::ingest_preflight),
        )
        .layer(DefaultBodyLimit::max(config.max_ingest_bytes + 64 * 1024));

    let mut app = Router::new()
        .merge(api_router)
        .merge(ingest_router)
        .with_state(state)
        .layer(TraceLayer::new_for_http());

    if let Some(sdk_dir) = config.sdk_dist_dir {
        if sdk_dir.exists() {
            let sdk_router = Router::new()
                .nest_service("/sdk", ServeDir::new(sdk_dir))
                .layer(CorsLayer::permissive());
            app = app.merge(sdk_router);
        }
    }

    let listener = tokio::net::TcpListener::bind(&config.bind_addr).await?;
    tracing::info!(addr = %config.bind_addr, "SessionReplay backend listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("shutdown signal received");
}
