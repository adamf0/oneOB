ALTER TABLE sessions
    ADD COLUMN IF NOT EXISTS session_date DATE NULL AFTER started_at,
    ADD COLUMN IF NOT EXISTS visitor_key VARCHAR(255) NOT NULL DEFAULT '' AFTER user_email,
    ADD COLUMN IF NOT EXISTS has_error BOOLEAN NOT NULL DEFAULT FALSE AFTER friction_score,
    ADD COLUMN IF NOT EXISTS has_friction BOOLEAN NOT NULL DEFAULT FALSE AFTER has_error;

UPDATE sessions
SET
    session_date = DATE(started_at),
    visitor_key = COALESCE(
        NULLIF(LOWER(TRIM(user_email)), ''),
        NULLIF(TRIM(external_user_id), ''),
        CONCAT('anon:', id)
    ),
    has_error = (js_exception_count > 0 OR console_error_count > 0),
    has_friction = (rage_click_count > 0 OR dead_click_count > 0 OR loop_count > 0 OR http_5xx_count > 0 OR http_4xx_count > 0)
WHERE session_date IS NULL OR visitor_key = '';

ALTER TABLE sessions
    MODIFY COLUMN session_date DATE NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_keyset_all
    ON sessions (started_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_project_keyset
    ON sessions (project_id, started_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_date_visitor
    ON sessions (session_date DESC, visitor_key, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_project_date_visitor
    ON sessions (project_id, session_date DESC, visitor_key, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_visitor_keyset
    ON sessions (visitor_key, started_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_entry_path_keyset
    ON sessions (entry_path, started_at DESC, id DESC);
