use std::env;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind_addr: String,
    pub database_url: String,
    pub data_dir: PathBuf,
    pub sdk_dist_dir: Option<PathBuf>,
    pub jwt_secret: String,
    pub dashboard_origins: Vec<String>,
    pub admin_email: String,
    pub admin_password: String,
    pub admin_name: String,
    pub retention_days: i64,
    pub max_ingest_bytes: usize,
    pub zstd_level: i32,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url = env::var("DATABASE_URL")
            .unwrap_or_else(|_| "mysql://replay:replay_secret@127.0.0.1:3306/session_replay".to_string());

        let jwt_secret = env::var("JWT_SECRET")
            .unwrap_or_else(|_| "dev-only-change-jwt-secret-in-production-32chars".to_string());
        if jwt_secret.len() < 16 {
            return Err("JWT_SECRET must be at least 16 characters".to_string());
        }

        let dashboard_origins = env::var("DASHBOARD_ORIGIN")
            .unwrap_or_else(|_| "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080".to_string())
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let retention_days = env::var("RETENTION_DAYS")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(30)
            .clamp(1, 30);

        let max_ingest_bytes = env::var("MAX_INGEST_BYTES")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(2 * 1024 * 1024);

        let zstd_level = env::var("ZSTD_LEVEL")
            .ok()
            .and_then(|v| v.parse::<i32>().ok())
            .unwrap_or(3)
            .clamp(1, 19);

        let sdk_dist_dir = env::var("SDK_DIST_DIR")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .map(PathBuf::from);

        Ok(Self {
            bind_addr: env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:8080".to_string()),
            database_url,
            data_dir: PathBuf::from(env::var("DATA_DIR").unwrap_or_else(|_| "./data/replays".to_string())),
            sdk_dist_dir,
            jwt_secret,
            dashboard_origins,
            admin_email: env::var("ADMIN_EMAIL").unwrap_or_else(|_| "admin@replay.local".to_string()),
            admin_password: env::var("ADMIN_PASSWORD").unwrap_or_else(|_| "ChangeMeNow!123".to_string()),
            admin_name: env::var("ADMIN_NAME").unwrap_or_else(|_| "Platform Admin".to_string()),
            retention_days,
            max_ingest_bytes,
            zstd_level,
        })
    }
}
