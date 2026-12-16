export type Role = 'admin' | 'developer' | 'viewer';

export interface UserView {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface ProjectView {
  id: string;
  name: string;
  api_key: string;
  allowed_origins: string[];
  retention_days: number;
  session_count: number;
  created_at: string;
}

export interface ProblemPageItem {
  project_id: string;
  project_name: string;
  page_path: string;
  total_sessions: number;
  affected_sessions: number;
  problem_rate_pct: number;
  total_problems: number;
  rage_clicks: number;
  dead_clicks: number;
  loop_sessions: number;
  js_exceptions: number;
  http_5xx: number;
  http_4xx: number;
  max_friction_score: number;
  last_seen_at: string;
  sample_session_id: string;
}

export interface ProblemsSummary {
  window_days: number;
  pages_with_problems: number;
  total_problem_events: number;
  rage_clicks: number;
  dead_clicks: number;
  loop_sessions: number;
  js_exceptions: number;
  http_5xx: number;
  http_4xx: number;
}

export interface ProblemsResponse {
  summary: ProblemsSummary;
  pages: ProblemPageItem[];
}

export interface SessionSummaryView {
  id: string;
  project_id: string;
  project_name: string;
  visitor_key: string;
  external_user_id: string | null;
  user_email: string | null;
  user_agent: string;
  viewport_width: number;
  viewport_height: number;
  entry_url: string;
  entry_path: string;
  last_url: string;
  last_path: string;
  session_date: string;
  started_at: string;
  last_seen_at: string;
  duration_ms: number;
  event_count: number;
  console_error_count: number;
  js_exception_count: number;
  http_4xx_count: number;
  http_5xx_count: number;
  rage_click_count: number;
  dead_click_count: number;
  loop_count: number;
  friction_score: number;
  blob_bytes: number;
  is_active: boolean;
}

export interface SessionsListResponse {
  items: SessionSummaryView[];
  next_cursor: string | null;
  has_more: boolean;
  query_ms: number;
}

export interface SessionProblemView {
  id: number;
  kind: 'rage_click' | 'dead_click' | 'loop_session' | 'js_exception' | 'http_4xx' | 'http_5xx';
  page_url: string;
  page_path: string;
  target_selector: string | null;
  summary: string;
  severity: number;
  occurred_at: string;
  offset_ms: number;
}

export interface SessionDetailResponse {
  session: SessionSummaryView;
  problems: SessionProblemView[];
}

export interface TelemetryEnvelope {
  channel: 'rrweb' | 'cursor' | 'console' | 'network' | 'storage' | 'friction' | 'nav';
  ts: number;
  data: Record<string, unknown>;
}

export interface TraceSpanEventView {
  name: string;
  offset_ms: number;
  attributes: Record<string, unknown>;
}

export interface TraceSpanView {
  trace_id: string;
  span_id: string;
  parent_span_id: string | null;
  service_name: string;
  name: string;
  kind: number;
  status_code: number;
  status_message: string;
  start_time_ms: number;
  offset_ms: number;
  duration_ms: number;
  db_system: string | null;
  db_statement: string | null;
  http_method: string | null;
  http_route: string | null;
  http_status: number | null;
  attributes: Record<string, unknown>;
  events: TraceSpanEventView[];
}

export interface SessionTraceGroup {
  trace_id: string;
  service_name: string;
  root_name: string;
  http_method: string | null;
  http_route: string | null;
  http_status: number | null;
  start_time_ms: number;
  duration_ms: number;
  span_count: number;
  sql_count: number;
  event_count: number;
  has_error: boolean;
  spans: TraceSpanView[];
}

export interface SessionTracesResponse {
  session_id: string;
  traces: SessionTraceGroup[];
  query_ms: number;
}

const TOKEN_STORAGE_KEY = 'sr_dashboard_jwt';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage block.
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed !== null && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : `Request failed with HTTP ${res.status}`;
    if (res.status === 401) {
      setAuthToken(null);
    }
    throw new ApiError(res.status, msg);
  }

  return parsed as T;
}

export const api = {
  login(email: string, password: string) {
    return request<{ token: string; user: UserView }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  me() {
    return request<UserView>('/api/auth/me');
  },
  listProjects() {
    return request<ProjectView[]>('/api/projects');
  },
  createProject(payload: { name: string; allowed_origins: string[]; retention_days?: number }) {
    return request<ProjectView>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateProject(
    id: string,
    payload: { name?: string; allowed_origins?: string[]; retention_days?: number },
  ) {
    return request<ProjectView>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  rotateProjectKey(id: string) {
    return request<{ id: string; api_key: string }>(
      `/api/projects/${encodeURIComponent(id)}/rotate-key`,
      { method: 'POST' },
    );
  },
  deleteProject(id: string) {
    return request<void>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  listProblemPages(params: {
    project_id?: string;
    kind?: string;
    days?: number;
    search?: string;
  }) {
    const sp = new URLSearchParams();
    if (params.project_id) sp.set('project_id', params.project_id);
    if (params.kind) sp.set('kind', params.kind);
    if (params.days) sp.set('days', String(params.days));
    if (params.search) sp.set('search', params.search);
    const qs = sp.toString();
    return request<ProblemsResponse>(`/api/problems${qs ? `?${qs}` : ''}`);
  },
  listSessions(params: {
    project_id?: string;
    user_id?: string;
    page_path?: string;
    date?: string;
    has_error?: boolean;
    has_rage_click?: boolean;
    has_dead_click?: boolean;
    has_http_5xx?: boolean;
    has_http_4xx?: boolean;
    has_loop?: boolean;
    limit?: number;
    cursor?: string;
  }) {
    const sp = new URLSearchParams();
    if (params.project_id) sp.set('project_id', params.project_id);
    if (params.user_id) sp.set('user_id', params.user_id);
    if (params.page_path) sp.set('page_path', params.page_path);
    if (params.date) sp.set('date', params.date);
    if (params.has_error) sp.set('has_error', 'true');
    if (params.has_rage_click) sp.set('has_rage_click', 'true');
    if (params.has_dead_click) sp.set('has_dead_click', 'true');
    if (params.has_http_5xx) sp.set('has_http_5xx', 'true');
    if (params.has_http_4xx) sp.set('has_http_4xx', 'true');
    if (params.has_loop) sp.set('has_loop', 'true');
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.cursor) sp.set('cursor', params.cursor);
    const qs = sp.toString();
    return request<SessionsListResponse>(`/api/sessions${qs ? `?${qs}` : ''}`);
  },
  getSession(id: string) {
    return request<SessionDetailResponse>(`/api/sessions/${encodeURIComponent(id)}`);
  },
  getSessionEvents(id: string) {
    return request<TelemetryEnvelope[]>(`/api/sessions/${encodeURIComponent(id)}/events`);
  },
  getSessionTraces(id: string) {
    return request<SessionTracesResponse>(`/api/sessions/${encodeURIComponent(id)}/traces`);
  },
  deleteSession(id: string) {
    return request<void>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  listUsers() {
    return request<UserView[]>('/api/users');
  },
  createUser(payload: { email: string; name: string; password: string; role: Role }) {
    return request<UserView>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateUser(
    id: string,
    payload: { name?: string; role?: Role; is_active?: boolean; password?: string },
  ) {
    return request<UserView>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteUser(id: string) {
    return request<void>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min === 0) return `${sec}s`;
  return `${min}m ${String(sec).padStart(2, '0')}s`;
}

export function formatOffset(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return `${Math.max(0, diffSec)}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
