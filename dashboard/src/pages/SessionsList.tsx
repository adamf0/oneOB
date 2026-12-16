import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api,
  ApiError,
  formatBytes,
  formatDuration,
  formatRelativeTime,
  getAuthToken,
  type ProjectView,
  type SessionSummaryView,
} from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState, ScorePill } from '../components/States';

const PAGE_SIZE = 60;

type WsStatus = 'connecting' | 'live' | 'reconnecting';

interface VisitorGroup {
  groupKey: string;
  visitorKey: string;
  displayName: string;
  secondaryId: string | null;
  initials: string;
  isAnonymous: boolean;
  sessions: SessionSummaryView[];
  latestSession: SessionSummaryView;
  totalDurationMs: number;
  totalEvents: number;
  peakFriction: number;
  total5xx: number;
  total4xx: number;
  totalJsErr: number;
  totalRage: number;
  totalDead: number;
  totalLoops: number;
}

interface DateGroup {
  dateKey: string;
  label: string;
  sublabel: string;
  visitors: VisitorGroup[];
  sessionCount: number;
  issueCount: number;
}

function parseDeviceSummary(ua: string): string {
  if (!ua) return 'Browser';
  const os = ua.includes('Mac OS X')
    ? 'macOS'
    : ua.includes('Windows')
      ? 'Windows'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('iPhone') || ua.includes('iPad')
          ? 'iOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Desktop';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/') && !ua.includes('Edg/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/') && !ua.includes('Chrome/')
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`;
}

function toLocalDateKey(iso: string, fallback: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateHeading(dateKey: string): { label: string; sublabel: string } {
  const now = new Date();
  const todayKey = toLocalDateKey(now.toISOString(), '');
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  const yestKey = toLocalDateKey(yest.toISOString(), '');

  const [y, m, d] = dateKey.split('-').map(Number);
  const parsed = new Date(y, (m || 1) - 1, d || 1);
  const full = Number.isNaN(parsed.getTime())
    ? dateKey
    : parsed.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

  if (dateKey === todayKey) return { label: 'Today', sublabel: full };
  if (dateKey === yestKey) return { label: 'Yesterday', sublabel: full };
  return { label: full, sublabel: dateKey };
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function initialsFrom(displayName: string, isAnonymous: boolean): string {
  if (isAnonymous) return 'AN';
  const clean = displayName.replace(/@.*/, '').replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'US';
}

export function SessionsList() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'developer';
  const [searchParams, setSearchParams] = useSearchParams();

  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [projectId, setProjectId] = useState(searchParams.get('project_id') ?? '');
  const [userIdInput, setUserIdInput] = useState(searchParams.get('user_id') ?? '');
  const [pagePathInput, setPagePathInput] = useState(searchParams.get('page_path') ?? '');
  const [dateFilter, setDateFilter] = useState(searchParams.get('date') ?? '');
  const [hasError, setHasError] = useState(searchParams.get('has_error') === 'true');
  const [hasRage, setHasRage] = useState(searchParams.get('has_rage_click') === 'true');
  const [hasDead, setHasDead] = useState(searchParams.get('has_dead_click') === 'true');
  const [has5xx, setHas5xx] = useState(searchParams.get('has_http_5xx') === 'true');
  const [has4xx, setHas4xx] = useState(searchParams.get('has_http_4xx') === 'true');
  const [hasLoop, setHasLoop] = useState(searchParams.get('has_loop') === 'true');

  const [appliedUser, setAppliedUser] = useState(userIdInput);
  const [appliedPath, setAppliedPath] = useState(pagePathInput);

  const [sessions, setSessions] = useState<SessionSummaryView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [queryMs, setQueryMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Realtime WebSocket state
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [recentIds, setRecentIds] = useState<Record<string, number>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const wsRef = useRef<WebSocket | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<SessionSummaryView | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Store live filter snapshot in a ref so the WebSocket handler never needs to reconnect on filter changes.
  const filtersRef = useRef({
    projectId,
    appliedUser,
    appliedPath,
    dateFilter,
    hasError,
    hasRage,
    hasDead,
    has5xx,
    has4xx,
    hasLoop,
  });
  filtersRef.current = {
    projectId,
    appliedUser,
    appliedPath,
    dateFilter,
    hasError,
    hasRage,
    hasDead,
    has5xx,
    has4xx,
    hasLoop,
  };

  useEffect(() => {
    api.listProjects().then(setProjects).catch(() => {});
  }, []);

  const fetchInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listSessions({
        project_id: projectId || undefined,
        user_id: appliedUser || undefined,
        page_path: appliedPath || undefined,
        date: dateFilter || undefined,
        has_error: hasError || undefined,
        has_rage_click: hasRage || undefined,
        has_dead_click: hasDead || undefined,
        has_http_5xx: has5xx || undefined,
        has_http_4xx: has4xx || undefined,
        has_loop: hasLoop || undefined,
        limit: PAGE_SIZE,
      });
      setSessions(res.items);
      setNextCursor(res.next_cursor);
      setHasMore(res.has_more);
      setQueryMs(res.query_ms);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to fetch sessions.');
    } finally {
      setLoading(false);
    }
  }, [projectId, appliedUser, appliedPath, dateFilter, hasError, hasRage, hasDead, has5xx, has4xx, hasLoop]);

  useEffect(() => {
    void fetchInitial();
  }, [fetchInitial]);

  async function loadOlderSessions() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.listSessions({
        project_id: projectId || undefined,
        user_id: appliedUser || undefined,
        page_path: appliedPath || undefined,
        date: dateFilter || undefined,
        has_error: hasError || undefined,
        has_rage_click: hasRage || undefined,
        has_dead_click: hasDead || undefined,
        has_http_5xx: has5xx || undefined,
        has_http_4xx: has4xx || undefined,
        has_loop: hasLoop || undefined,
        limit: PAGE_SIZE,
        cursor: nextCursor,
      });
      setSessions((prev) => {
        const map = new Map<string, SessionSummaryView>();
        for (const s of prev) map.set(s.id, s);
        for (const s of res.items) map.set(s.id, s);
        return Array.from(map.values()).sort(
          (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime(),
        );
      });
      setNextCursor(res.next_cursor);
      setHasMore(res.has_more);
      setQueryMs(res.query_ms);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load older sessions.');
    } finally {
      setLoadingMore(false);
    }
  }

  // Persistent real-time WebSocket stream with exponential backoff reconnect
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;

    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;

    const matchesCurrentFilters = (s: SessionSummaryView): boolean => {
      const f = filtersRef.current;
      if (f.projectId && s.project_id !== f.projectId) return false;
      if (f.dateFilter && s.session_date !== f.dateFilter) return false;
      if (f.appliedUser && !s.visitor_key.toLowerCase().startsWith(f.appliedUser.toLowerCase())) {
        return false;
      }
      if (f.appliedPath && !s.entry_path.startsWith(f.appliedPath)) {
        return false;
      }
      if (f.hasError && s.js_exception_count === 0 && s.console_error_count === 0) return false;
      if (f.hasRage && s.rage_click_count === 0) return false;
      if (f.hasDead && s.dead_click_count === 0) return false;
      if (f.has5xx && s.http_5xx_count === 0) return false;
      if (f.has4xx && s.http_4xx_count === 0) return false;
      if (f.hasLoop && s.loop_count === 0) return false;
      return true;
    };

    const connect = () => {
      if (cancelled) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ token });
      if (filtersRef.current.projectId) {
        qs.set('project_id', filtersRef.current.projectId);
      }
      const ws = new WebSocket(`${proto}//${window.location.host}/api/ws/sessions?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsStatus('live');
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as
            | { type: 'connected' }
            | { type: 'resync_required' }
            | { type: 'session_upsert'; session: SessionSummaryView }
            | { type: 'session_deleted'; session_id: string };

          if (msg.type === 'session_upsert') {
            const incoming = msg.session;
            const keep = matchesCurrentFilters(incoming);
            setSessions((prev) => {
              const idx = prev.findIndex((item) => item.id === incoming.id);
              if (!keep) {
                return idx >= 0 ? prev.filter((item) => item.id !== incoming.id) : prev;
              }
              if (idx >= 0) {
                const copy = prev.slice();
                copy[idx] = incoming;
                return copy;
              }
              return [incoming, ...prev];
            });
            if (keep) {
              const stamp = Date.now();
              setRecentIds((prev) => ({ ...prev, [incoming.id]: stamp }));
              window.setTimeout(() => {
                setRecentIds((prev) => {
                  if (prev[incoming.id] !== stamp) return prev;
                  const next = { ...prev };
                  delete next[incoming.id];
                  return next;
                });
              }, 2400);
            }
          } else if (msg.type === 'session_deleted') {
            setSessions((prev) => prev.filter((item) => item.id !== msg.session_id));
          } else if (msg.type === 'resync_required') {
            void fetchInitial();
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsStatus('reconnecting');
        const delayMs = Math.min(5000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [fetchInitial]);

  // Dynamically update server-side project subscription without reconnecting the socket.
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'subscribe', project_id: projectId || null }));
    }
  }, [projectId]);

  // Group sessions cleanly by Date -> Same Visitor (user)
  const dateGroups = useMemo<DateGroup[]>(() => {
    const sorted = sessions
      .slice()
      .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

    const byDate = new Map<string, Map<string, SessionSummaryView[]>>();

    for (const s of sorted) {
      const dateKey = toLocalDateKey(s.started_at, s.session_date);
      let visitorsMap = byDate.get(dateKey);
      if (!visitorsMap) {
        visitorsMap = new Map<string, SessionSummaryView[]>();
        byDate.set(dateKey, visitorsMap);
      }
      const vKey = s.visitor_key || `anon:${s.id}`;
      let list = visitorsMap.get(vKey);
      if (!list) {
        list = [];
        visitorsMap.set(vKey, list);
      }
      list.push(s);
    }

    const result: DateGroup[] = [];
    for (const [dateKey, visitorsMap] of byDate.entries()) {
      const visitors: VisitorGroup[] = [];
      let dateIssues = 0;
      let dateSessions = 0;

      for (const [visitorKey, list] of visitorsMap.entries()) {
        const latest = list[0];
        const isAnonymous = visitorKey.startsWith('anon:');
        const displayName =
          latest.user_email || latest.external_user_id || `Anonymous #${latest.id.slice(0, 6)}`;
        const secondaryId =
          latest.user_email && latest.external_user_id ? latest.external_user_id : null;

        let totalDurationMs = 0;
        let totalEvents = 0;
        let peakFriction = 0;
        let total5xx = 0;
        let total4xx = 0;
        let totalJsErr = 0;
        let totalRage = 0;
        let totalDead = 0;
        let totalLoops = 0;

        for (const s of list) {
          totalDurationMs += s.duration_ms;
          totalEvents += s.event_count;
          peakFriction = Math.max(peakFriction, s.friction_score);
          total5xx += s.http_5xx_count;
          total4xx += s.http_4xx_count;
          totalJsErr += s.js_exception_count;
          totalRage += s.rage_click_count;
          totalDead += s.dead_click_count;
          totalLoops += s.loop_count;
        }

        const issueTotal = total5xx + total4xx + totalJsErr + totalRage + totalDead + totalLoops;
        dateIssues += issueTotal;
        dateSessions += list.length;

        visitors.push({
          groupKey: `${dateKey}::${visitorKey}`,
          visitorKey,
          displayName,
          secondaryId,
          initials: initialsFrom(displayName, isAnonymous),
          isAnonymous,
          sessions: list,
          latestSession: latest,
          totalDurationMs,
          totalEvents,
          peakFriction,
          total5xx,
          total4xx,
          totalJsErr,
          totalRage,
          totalDead,
          totalLoops,
        });
      }

      const heading = formatDateHeading(dateKey);
      result.push({
        dateKey,
        label: heading.label,
        sublabel: heading.sublabel,
        visitors,
        sessionCount: dateSessions,
        issueCount: dateIssues,
      });
    }

    return result;
  }, [sessions]);

  const totalVisitorsCount = useMemo(
    () => dateGroups.reduce((acc, dg) => acc + dg.visitors.length, 0),
    [dateGroups],
  );

  function handleSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleanedUser = userIdInput.trim();
    const cleanedPath = pagePathInput.trim();
    setAppliedUser(cleanedUser);
    setAppliedPath(cleanedPath);
    const next = new URLSearchParams();
    if (projectId) next.set('project_id', projectId);
    if (cleanedUser) next.set('user_id', cleanedUser);
    if (cleanedPath) next.set('page_path', cleanedPath);
    if (dateFilter) next.set('date', dateFilter);
    if (hasError) next.set('has_error', 'true');
    if (hasRage) next.set('has_rage_click', 'true');
    if (hasDead) next.set('has_dead_click', 'true');
    if (has5xx) next.set('has_http_5xx', 'true');
    if (has4xx) next.set('has_http_4xx', 'true');
    if (hasLoop) next.set('has_loop', 'true');
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setProjectId('');
    setUserIdInput('');
    setPagePathInput('');
    setDateFilter('');
    setAppliedUser('');
    setAppliedPath('');
    setHasError(false);
    setHasRage(false);
    setHasDead(false);
    setHas5xx(false);
    setHas4xx(false);
    setHasLoop(false);
    setSearchParams({}, { replace: true });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteSession(deleteTarget.id);
      setSessions((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete session.');
    } finally {
      setDeleting(false);
    }
  }

  const anyFilter = Boolean(
    projectId ||
      appliedUser ||
      appliedPath ||
      dateFilter ||
      hasError ||
      hasRage ||
      hasDead ||
      has5xx ||
      has4xx ||
      hasLoop,
  );

  return (
    <div className="space-y-4">
      {/* Header with Live WebSocket Status & Extreme Read Query Timing */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Live sessions</h1>
          <p className="text-sm m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Grouped by date and visitor with real-time WebSocket updates and indexed keyset reads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-data">
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold"
            style={{
              backgroundColor:
                wsStatus === 'live' ? 'var(--status-ok-soft)' : 'var(--status-warn-soft)',
              borderColor: wsStatus === 'live' ? 'var(--status-ok)' : 'var(--status-warn)',
              color: wsStatus === 'live' ? 'var(--status-ok)' : 'var(--status-warn)',
            }}
          >
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: wsStatus === 'live' ? 'var(--status-ok)' : 'var(--status-warn)',
              }}
            />
            <span>
              {wsStatus === 'live'
                ? 'Live WebSocket'
                : wsStatus === 'connecting'
                  ? 'Connecting'
                  : 'Reconnecting'}
            </span>
          </span>

          {queryMs !== null && (
            <span
              className="px-2.5 py-1 rounded-full border font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-muted)',
              }}
            >
              Read: {queryMs}ms
            </span>
          )}

          {!loading && !error && (
            <span
              className="px-2.5 py-1 rounded-full border font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              {totalVisitorsCount} {totalVisitorsCount === 1 ? 'visitor' : 'visitors'} · {sessions.length}{' '}
              {sessions.length === 1 ? 'session' : 'sessions'}
            </span>
          )}
        </div>
      </div>

      {/* Compact Filter Card */}
      <search>
        <form
          onSubmit={handleSubmit}
          className="border rounded-lg p-3.5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
            <div className="lg:col-span-3 space-y-1">
              <label htmlFor="sf-project" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Project
              </label>
              <select
                id="sf-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full min-h-11 px-3 py-1.5 text-sm"
              >
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3 space-y-1">
              <label htmlFor="sf-user" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Visitor prefix (email / ID)
              </label>
              <input
                id="sf-user"
                type="search"
                placeholder="qa@demo.local"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={userIdInput}
                onChange={(e) => setUserIdInput(e.target.value)}
                className="w-full min-h-11 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label htmlFor="sf-path" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Entry path prefix
              </label>
              <input
                id="sf-path"
                type="search"
                placeholder="/checkout"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={pagePathInput}
                onChange={(e) => setPagePathInput(e.target.value)}
                className="w-full min-h-11 px-3 py-1.5 text-sm font-mono-data"
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label htmlFor="sf-date" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Date
              </label>
              <input
                id="sf-date"
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full min-h-11 px-3 py-1.5 text-sm font-mono-data"
              />
            </div>

            <div className="lg:col-span-2 flex gap-2">
              <button
                type="submit"
                className="flex-1 min-h-11 px-4 py-1.5 text-sm font-semibold rounded-md border-0 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-ink)',
                }}
              >
                Apply
              </button>
              {anyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-11 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
                  style={{
                    borderColor: 'var(--border-control)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Crisp Pill Toggles for Friction / Error Filtering */}
          <div
            className="flex flex-wrap items-center gap-1.5 pt-2 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {[
              { label: 'JS / Console errors', active: hasError, toggle: () => setHasError((v) => !v) },
              { label: 'Rage clicks', active: hasRage, toggle: () => setHasRage((v) => !v) },
              { label: 'Dead clicks', active: hasDead, toggle: () => setHasDead((v) => !v) },
              { label: 'HTTP 5xx', active: has5xx, toggle: () => setHas5xx((v) => !v) },
              { label: 'HTTP 4xx', active: has4xx, toggle: () => setHas4xx((v) => !v) },
              { label: 'Loops', active: hasLoop, toggle: () => setHasLoop((v) => !v) },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                aria-pressed={chip.active}
                onClick={chip.toggle}
                className="min-h-11 sm:min-h-8 px-3 py-1 text-xs font-medium rounded-full border cursor-pointer"
                style={{
                  backgroundColor: chip.active ? 'var(--accent)' : 'var(--bg-surface)',
                  borderColor: chip.active ? 'var(--accent)' : 'var(--border-control)',
                  color: chip.active ? 'var(--accent-ink)' : 'var(--ink-primary)',
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </form>
      </search>

      {loading && <LoadingState label="Loading indexed session stream..." />}
      {!loading && error && (
        <ErrorState title="Could not load sessions" message={error} onRetry={fetchInitial} />
      )}

      {!loading && !error && dateGroups.length === 0 && (
        <EmptyState
          title="No sessions found"
          reason={
            anyFilter
              ? 'No recorded sessions matched your active filters.'
              : 'New sessions recorded by your SDK will appear here automatically over WebSocket.'
          }
          action={
            anyFilter ? (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-11 px-4 py-2 text-sm font-medium border rounded-md cursor-pointer"
                style={{
                  borderColor: 'var(--border-control)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                Clear filters
              </button>
            ) : (
              <Link
                to="/projects"
                className="min-h-11 inline-flex items-center px-4 py-2 text-sm font-semibold rounded-md no-underline"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-ink)',
                }}
              >
                Go to projects
              </Link>
            )
          }
        />
      )}

      {/* Grouped Timeline: Date Section -> Visitor Group Card -> Individual Sessions */}
      {!loading && !error && dateGroups.length > 0 && (
        <div className="space-y-6">
          {dateGroups.map((dateGroup) => (
            <section
              key={dateGroup.dateKey}
              aria-labelledby={`date-group-${dateGroup.dateKey}`}
              className="space-y-2.5"
            >
              {/* Date Divider Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-baseline gap-2">
                  <h2
                    id={`date-group-${dateGroup.dateKey}`}
                    className="text-sm font-bold m-0 tracking-tight"
                  >
                    {dateGroup.label}
                  </h2>
                  {dateGroup.label !== dateGroup.sublabel && (
                    <span className="text-xs font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                      {dateGroup.sublabel}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                  <span>
                    {dateGroup.visitors.length} {dateGroup.visitors.length === 1 ? 'visitor' : 'visitors'}
                  </span>
                  <span>·</span>
                  <span>
                    {dateGroup.sessionCount} {dateGroup.sessionCount === 1 ? 'session' : 'sessions'}
                  </span>
                  {dateGroup.issueCount > 0 && (
                    <>
                      <span>·</span>
                      <span style={{ color: 'var(--status-err)' }} className="font-semibold">
                        {dateGroup.issueCount} issues
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Visitor Cards inside this Date */}
              <div className="space-y-2.5">
                {dateGroup.visitors.map((vg) => {
                  const isExpanded = expandedGroups[vg.groupKey] ?? vg.sessions.length > 1;
                  const hasLiveFlash = vg.sessions.some((s) => Boolean(recentIds[s.id]));
                  const latest = vg.latestSession;

                  return (
                    <article
                      key={vg.groupKey}
                      className="border rounded-lg overflow-hidden transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: hasLiveFlash ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      {/* Visitor Group Summary Header */}
                      <div className="p-3.5 sm:px-4 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          {/* Initials marker */}
                          <div
                            aria-hidden="true"
                            className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-xs font-bold font-mono-data border"
                            style={{
                              backgroundColor: vg.isAnonymous
                                ? 'var(--bg-subtle)'
                                : 'var(--accent-soft)',
                              borderColor: vg.isAnonymous
                                ? 'var(--border-control)'
                                : 'var(--accent)',
                              color: vg.isAnonymous ? 'var(--ink-muted)' : 'var(--accent)',
                            }}
                          >
                            {vg.initials}
                          </div>

                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold truncate max-w-[260px] sm:max-w-md">
                                {vg.displayName}
                              </span>
                              {vg.secondaryId && (
                                <span
                                  className="text-xs font-mono-data px-1.5 py-0.5 rounded border"
                                  style={{
                                    backgroundColor: 'var(--bg-subtle)',
                                    borderColor: 'var(--border-subtle)',
                                    color: 'var(--ink-muted)',
                                  }}
                                >
                                  {vg.secondaryId}
                                </span>
                              )}
                              <span
                                className="text-xs font-semibold px-2 py-0.5 rounded-full font-mono-data"
                                style={{
                                  backgroundColor:
                                    vg.sessions.length > 1
                                      ? 'var(--accent-soft)'
                                      : 'var(--bg-subtle)',
                                  color:
                                    vg.sessions.length > 1
                                      ? 'var(--accent)'
                                      : 'var(--ink-muted)',
                                }}
                              >
                                {vg.sessions.length} {vg.sessions.length === 1 ? 'session' : 'sessions'}
                              </span>
                              {hasLiveFlash && (
                                <span
                                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor: 'var(--status-ok-soft)',
                                    color: 'var(--status-ok)',
                                  }}
                                >
                                  Updated live
                                </span>
                              )}
                            </div>

                            <div
                              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
                              style={{ color: 'var(--ink-muted)' }}
                            >
                              <span className="font-medium" style={{ color: 'var(--ink-primary)' }}>
                                {latest.project_name}
                              </span>
                              <span>·</span>
                              <span>{parseDeviceSummary(latest.user_agent)}</span>
                              <span>·</span>
                              <span className="font-mono-data truncate max-w-[240px]">
                                {latest.entry_path}
                              </span>
                              <span>·</span>
                              <span className="font-mono-data">
                                {formatDuration(vg.totalDurationMs)} total
                              </span>
                              <span>·</span>
                              <span>{formatRelativeTime(latest.last_seen_at)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Right side signals + primary Watch + expand toggle */}
                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono-data text-xs">
                            {vg.total5xx > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                                5xx: {vg.total5xx}
                              </span>
                            )}
                            {vg.totalJsErr > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                                JS: {vg.totalJsErr}
                              </span>
                            )}
                            {vg.totalRage > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                                Rage: {vg.totalRage}
                              </span>
                            )}
                            {vg.totalDead > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-control)' }}>
                                Dead: {vg.totalDead}
                              </span>
                            )}
                            {vg.totalLoops > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                                Loop: {vg.totalLoops}
                              </span>
                            )}
                            {vg.total4xx > 0 && (
                              <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-control)' }}>
                                4xx: {vg.total4xx}
                              </span>
                            )}
                            <ScorePill score={vg.peakFriction} />
                          </div>

                          <div className="flex items-center gap-2">
                            <Link
                              to={`/sessions/${latest.id}`}
                              className="min-h-11 sm:min-h-9 inline-flex items-center px-3.5 py-1.5 text-xs font-semibold rounded-md no-underline whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-ink)',
                              }}
                            >
                              {vg.sessions.length > 1 ? 'Watch latest' : 'Watch'}
                            </Link>

                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Collapse sessions for ${vg.displayName}`
                                  : `Expand sessions for ${vg.displayName}`
                              }
                              onClick={() =>
                                setExpandedGroups((prev) => ({
                                  ...prev,
                                  [vg.groupKey]: !isExpanded,
                                }))
                              }
                              className="min-h-11 sm:min-h-9 px-2.5 py-1.5 text-xs font-medium border rounded-md cursor-pointer inline-flex items-center gap-1"
                              style={{
                                borderColor: 'var(--border-control)',
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--ink-primary)',
                              }}
                            >
                              <span>{isExpanded ? 'Hide' : 'Details'}</span>
                              <span aria-hidden="true">{isExpanded ? '▲' : '▼'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Nested Individual Sessions for this Visitor on this Date */}
                      {isExpanded && (
                        <ul
                          className="list-none m-0 p-0 border-t divide-y divide-[var(--border-subtle)]"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          {vg.sessions.map((s) => {
                            const sessionFlashed = Boolean(recentIds[s.id]);
                            return (
                              <li
                                key={s.id}
                                className="px-4 py-2.5 sm:pl-16 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs"
                                style={{
                                  backgroundColor: sessionFlashed
                                    ? 'var(--accent-soft)'
                                    : 'transparent',
                                }}
                              >
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                                  <span className="font-mono-data font-semibold" style={{ color: 'var(--ink-primary)' }}>
                                    {formatClock(s.started_at)}
                                  </span>
                                  <span className="font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                                    #{s.id.slice(0, 8)}
                                  </span>
                                  <span className="font-mono-data font-medium truncate max-w-[260px]">
                                    {s.entry_path}
                                    {s.last_path !== s.entry_path ? ` → ${s.last_path}` : ''}
                                  </span>
                                  <span className="font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                                    {formatDuration(s.duration_ms)} · {s.event_count} ev · {formatBytes(s.blob_bytes)}
                                  </span>
                                  {s.viewport_width > 0 && (
                                    <span className="hidden sm:inline font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                                      {s.viewport_width}×{s.viewport_height}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between md:justify-end gap-2">
                                  <div className="flex flex-wrap items-center gap-1 font-mono-data">
                                    {s.http_5xx_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                                        5xx:{s.http_5xx_count}
                                      </span>
                                    )}
                                    {s.js_exception_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                                        JS:{s.js_exception_count}
                                      </span>
                                    )}
                                    {s.rage_click_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                                        Rage:{s.rage_click_count}
                                      </span>
                                    )}
                                    {s.dead_click_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-control)' }}>
                                        Dead:{s.dead_click_count}
                                      </span>
                                    )}
                                    {s.loop_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                                        Loop:{s.loop_count}
                                      </span>
                                    )}
                                    {s.http_4xx_count > 0 && (
                                      <span className="px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-control)' }}>
                                        4xx:{s.http_4xx_count}
                                      </span>
                                    )}
                                    <ScorePill score={s.friction_score} />
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <Link
                                      to={`/sessions/${s.id}`}
                                      className="min-h-11 sm:min-h-8 inline-flex items-center px-3 py-1 font-semibold rounded-md border no-underline"
                                      style={{
                                        borderColor: 'var(--accent)',
                                        backgroundColor: 'var(--bg-surface)',
                                        color: 'var(--accent)',
                                      }}
                                    >
                                      Watch
                                    </Link>
                                    {canWrite && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(s)}
                                        className="min-h-11 sm:min-h-8 px-2.5 py-1 font-medium border rounded-md cursor-pointer"
                                        style={{
                                          borderColor: 'var(--border-control)',
                                          backgroundColor: 'var(--bg-surface)',
                                          color: 'var(--ink-muted)',
                                        }}
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Keyset Cursor Pagination (zero OFFSET slow query) */}
          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={loadOlderSessions}
                className="min-h-11 px-5 py-2 text-sm font-semibold border rounded-md cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: 'var(--border-control)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                {loadingMore ? 'Loading older sessions...' : 'Load older sessions'}
              </button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this session replay?"
        description={
          deleteTarget
            ? `Session #${deleteTarget.id.slice(0, 8)} and its compressed Zstd recording (${formatBytes(deleteTarget.blob_bytes)}) will be permanently removed.`
            : ''
        }
        confirmLabel="Delete session"
        busy={deleting}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
