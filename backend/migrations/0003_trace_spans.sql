-- OpenTelemetry span storage for Option C (hybrid OTel Collector fan-out -> POST /v1/traces).
-- Intentionally omits FK to sessions(id) so OTLP spans arriving before the first browser ingest chunk succeed.

CREATE TABLE IF NOT EXISTS session_traces (
    trace_id CHAR(32) NOT NULL,
    project_id CHAR(36) NOT NULL,
    session_id CHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (trace_id, project_id),
    INDEX idx_session_traces_session (session_id, project_id, created_at),
    INDEX idx_session_traces_created (created_at),
    CONSTRAINT fk_session_traces_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trace_spans (
    project_id CHAR(36) NOT NULL,
    trace_id CHAR(32) NOT NULL,
    span_id CHAR(16) NOT NULL,
    parent_span_id CHAR(16) NULL,
    session_id CHAR(36) NULL,
    service_name VARCHAR(128) NOT NULL DEFAULT '',
    name VARCHAR(255) NOT NULL DEFAULT '',
    kind TINYINT NOT NULL DEFAULT 0,
    status_code TINYINT NOT NULL DEFAULT 0,
    status_message VARCHAR(512) NOT NULL DEFAULT '',
    start_time_ns BIGINT NOT NULL,
    duration_ms DOUBLE NOT NULL DEFAULT 0,
    db_system VARCHAR(64) NULL,
    db_statement TEXT NULL,
    http_method VARCHAR(16) NULL,
    http_route VARCHAR(255) NULL,
    http_status INT NULL,
    attributes_json LONGTEXT NOT NULL,
    events_json LONGTEXT NOT NULL,
    received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (project_id, trace_id, span_id),
    INDEX idx_trace_spans_session (session_id, start_time_ns),
    INDEX idx_trace_spans_orphan (session_id, received_at),
    INDEX idx_trace_spans_received (received_at),
    CONSTRAINT fk_trace_spans_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
