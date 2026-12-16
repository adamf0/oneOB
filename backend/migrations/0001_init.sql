CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) NOT NULL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'developer', 'viewer') NOT NULL DEFAULT 'viewer',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
    id CHAR(36) NOT NULL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    api_key VARCHAR(80) NOT NULL UNIQUE,
    allowed_origins TEXT NOT NULL,
    retention_days INT NOT NULL DEFAULT 30,
    created_by CHAR(36) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_projects_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
    id CHAR(36) NOT NULL PRIMARY KEY,
    project_id CHAR(36) NOT NULL,
    external_user_id VARCHAR(191) NULL,
    user_email VARCHAR(255) NULL,
    user_agent VARCHAR(512) NOT NULL DEFAULT '',
    viewport_width INT NOT NULL DEFAULT 0,
    viewport_height INT NOT NULL DEFAULT 0,
    entry_url VARCHAR(1024) NOT NULL DEFAULT '',
    entry_path VARCHAR(255) NOT NULL DEFAULT '/',
    last_url VARCHAR(1024) NOT NULL DEFAULT '',
    last_path VARCHAR(255) NOT NULL DEFAULT '/',
    started_at DATETIME(3) NOT NULL,
    last_seen_at DATETIME(3) NOT NULL,
    duration_ms BIGINT NOT NULL DEFAULT 0,
    event_count INT NOT NULL DEFAULT 0,
    console_error_count INT NOT NULL DEFAULT 0,
    js_exception_count INT NOT NULL DEFAULT 0,
    http_4xx_count INT NOT NULL DEFAULT 0,
    http_5xx_count INT NOT NULL DEFAULT 0,
    rage_click_count INT NOT NULL DEFAULT 0,
    dead_click_count INT NOT NULL DEFAULT 0,
    loop_count INT NOT NULL DEFAULT 0,
    friction_score INT NOT NULL DEFAULT 0,
    blob_path VARCHAR(512) NOT NULL,
    blob_bytes BIGINT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_sessions_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    INDEX idx_sessions_project_started (project_id, started_at DESC),
    INDEX idx_sessions_user (project_id, external_user_id),
    INDEX idx_sessions_friction (project_id, friction_score DESC, started_at DESC),
    INDEX idx_sessions_active_last_seen (is_active, last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS session_pages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    project_id CHAR(36) NOT NULL,
    session_id CHAR(36) NOT NULL,
    page_path VARCHAR(255) NOT NULL,
    visit_count INT NOT NULL DEFAULT 1,
    loop_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    first_seen_at DATETIME(3) NOT NULL,
    last_seen_at DATETIME(3) NOT NULL,
    UNIQUE KEY uq_session_page (session_id, page_path),
    INDEX idx_session_pages_lookup (project_id, page_path, first_seen_at),
    CONSTRAINT fk_session_pages_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS session_problems (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    project_id CHAR(36) NOT NULL,
    session_id CHAR(36) NOT NULL,
    kind ENUM('rage_click', 'dead_click', 'loop_session', 'js_exception', 'http_4xx', 'http_5xx') NOT NULL,
    page_url VARCHAR(1024) NOT NULL DEFAULT '',
    page_path VARCHAR(255) NOT NULL DEFAULT '/',
    target_selector VARCHAR(255) NULL,
    summary VARCHAR(512) NOT NULL DEFAULT '',
    severity TINYINT NOT NULL DEFAULT 2,
    occurred_at DATETIME(3) NOT NULL,
    offset_ms BIGINT NOT NULL DEFAULT 0,
    INDEX idx_problems_page_window (project_id, page_path, occurred_at),
    INDEX idx_problems_kind_window (project_id, kind, occurred_at),
    INDEX idx_problems_session (session_id, offset_ms),
    CONSTRAINT fk_session_problems_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
