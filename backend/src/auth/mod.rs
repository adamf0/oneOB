use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sqlx::MySqlPool;
use url::Url;
use uuid::Uuid;

use crate::{config::Config, error::{AppError, AppResult}, state::AppState};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Developer,
    Viewer,
}

impl Role {
    pub fn as_str(&self) -> &'static str {
        match self {
            Role::Admin => "admin",
            Role::Developer => "developer",
            Role::Viewer => "viewer",
        }
    }

    pub fn from_db(value: &str) -> Self {
        match value {
            "admin" => Role::Admin,
            "developer" => Role::Developer,
            _ => Role::Viewer,
        }
    }

    pub fn is_admin(&self) -> bool {
        matches!(self, Role::Admin)
    }

    pub fn can_write(&self) -> bool {
        matches!(self, Role::Admin | Role::Developer)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub email: String,
    pub name: String,
    pub role: Role,
    pub exp: usize,
    pub iat: usize,
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: String,
    pub email: String,
    pub name: String,
    pub role: Role,
}

impl AuthUser {
    pub fn require_admin(&self) -> AppResult<()> {
        if self.role.is_admin() {
            Ok(())
        } else {
            Err(AppError::Forbidden("Admin role required".to_string()))
        }
    }

    pub fn require_writer(&self) -> AppResult<()> {
        if self.role.can_write() {
            Ok(())
        } else {
            Err(AppError::Forbidden("Admin or Developer role required".to_string()))
        }
    }
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".to_string()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| AppError::Unauthorized("Invalid Authorization scheme".to_string()))?;

        let claims = verify_jwt(token, &state.config.jwt_secret)?;

        // Confirm user still exists and remains active in MariaDB.
        let row: Option<(String, String, String, String, bool)> = sqlx::query_as(
            "SELECT id, email, name, role, is_active FROM users WHERE id = ?",
        )
        .bind(&claims.sub)
        .fetch_optional(&state.pool)
        .await?;

        match row {
            Some((id, email, name, role, true)) => Ok(AuthUser {
                id,
                email,
                name,
                role: Role::from_db(&role),
            }),
            _ => Err(AppError::Unauthorized("Account inactive or removed".to_string())),
        }
    }
}

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(format!("password hash error: {e}")))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub fn issue_jwt(user: &AuthUser, secret: &str) -> AppResult<String> {
    let now = Utc::now();
    let exp = (now + Duration::hours(24)).timestamp() as usize;
    let claims = Claims {
        sub: user.id.clone(),
        email: user.email.clone(),
        name: user.name.clone(),
        role: user.role,
        exp,
        iat: now.timestamp() as usize,
    };

    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("jwt encode error: {e}")))
}

pub fn verify_jwt(token: &str, secret: &str) -> AppResult<Claims> {
    decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| AppError::Unauthorized("Invalid or expired session token".to_string()))
}

pub fn generate_project_api_key() -> String {
    let mut bytes = [0u8; 20];
    OsRng.fill_bytes(&mut bytes);
    format!("pk_live_{}", hex::encode(bytes))
}

#[derive(Debug, Clone)]
pub struct ProjectRecord {
    pub id: String,
    pub allowed_origins: Vec<String>,
}

pub async fn find_project_by_key(pool: &MySqlPool, api_key: &str) -> AppResult<Option<ProjectRecord>> {
    if !api_key.starts_with("pk_live_") || api_key.len() > 80 {
        return Ok(None);
    }

    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT id, allowed_origins FROM projects WHERE api_key = ?",
    )
    .bind(api_key)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(|(id, origins_raw)| ProjectRecord {
        id,
        allowed_origins: parse_origins(&origins_raw),
    }))
}

pub fn parse_origins(raw: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_default()
        .into_iter()
        .map(|s| normalize_origin(&s))
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn normalize_origin(origin: &str) -> String {
    origin.trim().trim_end_matches('/').to_lowercase()
}

/// Checks if a browser `Origin` header is permitted by the project's allowlist.
/// Supports exact origins (`https://app.example.com`), wildcard subdomains (`https://*.example.com`), or `*`.
pub fn is_origin_allowed(origin: &str, allowed_origins: &[String]) -> bool {
    let normalized = normalize_origin(origin);
    if normalized.is_empty() {
        return false;
    }

    for rule in allowed_origins {
        if rule == "*" || rule == &normalized {
            return true;
        }
        if let Some((rule_scheme, rule_suffix)) = rule.split_once("://*.") {
            if let Ok(parsed) = Url::parse(&normalized) {
                if parsed.scheme() == rule_scheme {
                    if let Some(host) = parsed.host_str() {
                        let suffix = format!(".{rule_suffix}");
                        if host.ends_with(&suffix) && host.len() > suffix.len() {
                            return true;
                        }
                    }
                }
            }
        }
    }
    false
}

pub async fn bootstrap_admin(pool: &MySqlPool, config: &Config) -> AppResult<()> {
    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await?;

    if count > 0 {
        return Ok(());
    }

    let id = Uuid::new_v4().to_string();
    let hash = hash_password(&config.admin_password)?;
    sqlx::query(
        "INSERT INTO users (id, email, name, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'admin', TRUE)",
    )
    .bind(&id)
    .bind(&config.admin_email)
    .bind(&config.admin_name)
    .bind(&hash)
    .execute(pool)
    .await?;

    tracing::info!(email = %config.admin_email, "Bootstrapped initial admin account");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_matching_supports_exact_wildcard_and_rejects_spoof() {
        let allowed = vec![
            "https://app.example.com".to_string(),
            "https://*.staging.example.com".to_string(),
            "http://localhost:5173".to_string(),
        ];

        assert!(is_origin_allowed("https://app.example.com", &allowed));
        assert!(is_origin_allowed("https://app.example.com/", &allowed));
        assert!(is_origin_allowed("https://tenant1.staging.example.com", &allowed));
        assert!(is_origin_allowed("http://localhost:5173", &allowed));

        assert!(!is_origin_allowed("https://evil-example.com", &allowed));
        assert!(!is_origin_allowed("http://tenant1.staging.example.com", &allowed));
        assert!(!is_origin_allowed("https://staging.example.com", &allowed));
    }

    #[test]
    fn password_and_jwt_roundtrip() {
        let hash = hash_password("StrongPass!42").expect("hash");
        assert!(verify_password("StrongPass!42", &hash));
        assert!(!verify_password("WrongPass", &hash));

        let user = AuthUser {
            id: Uuid::new_v4().to_string(),
            email: "dev@replay.local".into(),
            name: "Dev".into(),
            role: Role::Developer,
        };
        let token = issue_jwt(&user, "unit-test-secret-0123456789").expect("jwt");
        let claims = verify_jwt(&token, "unit-test-secret-0123456789").expect("verify");
        assert_eq!(claims.sub, user.id);
        assert_eq!(claims.role, Role::Developer);
    }

    #[test]
    fn api_key_format_is_prefixed() {
        let key = generate_project_api_key();
        assert!(key.starts_with("pk_live_"));
        assert_eq!(key.len(), 8 + 40);
    }
}
