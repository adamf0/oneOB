import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api,
  ApiError,
  formatRelativeTime,
  type ProblemsResponse,
  type ProjectView,
} from '../api';
import { EmptyState, ErrorState, LoadingState, ScorePill } from '../components/States';

const PROBLEM_KINDS = [
  { value: '', label: 'All friction' },
  { value: 'http_5xx', label: 'HTTP 5xx' },
  { value: 'js_exception', label: 'JS exceptions' },
  { value: 'rage_click', label: 'Rage clicks' },
  { value: 'dead_click', label: 'Dead clicks' },
  { value: 'loop_session', label: 'Loops' },
  { value: 'http_4xx', label: 'HTTP 4xx' },
];

export function ProblemFinder() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [projectId, setProjectId] = useState(searchParams.get('project_id') ?? '');
  const [kind, setKind] = useState(searchParams.get('kind') ?? '');
  const [days, setDays] = useState(Number(searchParams.get('days') || 7));
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [appliedSearch, setAppliedSearch] = useState(searchParams.get('search') ?? '');

  const [data, setData] = useState<ProblemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listProjects().then(setProjects).catch(() => {});
  }, []);

  const loadProblems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listProblemPages({
        project_id: projectId || undefined,
        kind: kind || undefined,
        days,
        search: appliedSearch || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to fetch problem pages.');
    } finally {
      setLoading(false);
    }
  }, [projectId, kind, days, appliedSearch]);

  useEffect(() => {
    void loadProblems();
  }, [loadProblems]);

  function handleSearchSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleaned = searchInput.trim();
    setAppliedSearch(cleaned);
    const next = new URLSearchParams();
    if (projectId) next.set('project_id', projectId);
    if (kind) next.set('kind', kind);
    if (days !== 7) next.set('days', String(days));
    if (cleaned) next.set('search', cleaned);
    setSearchParams(next, { replace: true });
  }

  function handleResetFilters() {
    setProjectId('');
    setKind('');
    setDays(7);
    setSearchInput('');
    setAppliedSearch('');
    setSearchParams({}, { replace: true });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Pages with problems</h1>
          <p className="text-sm m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Routes ranked by UX friction and technical failures. Jump directly into the highest-impact session replay.
          </p>
        </div>

        {data && !loading && !error && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-data">
            <span className="px-2.5 py-1 rounded-full border font-semibold" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              {data.summary.pages_with_problems} pages ({data.summary.window_days}d)
            </span>
            <span className="px-2.5 py-1 rounded-full border font-semibold" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
              Errors: {data.summary.http_5xx + data.summary.js_exceptions + data.summary.http_4xx}
            </span>
            <span className="px-2.5 py-1 rounded-full border font-semibold" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
              Friction: {data.summary.rage_clicks + data.summary.dead_clicks + data.summary.loop_sessions}
            </span>
          </div>
        )}
      </div>

      {/* Compact Workbench Filter Card */}
      <search>
        <form
          onSubmit={handleSearchSubmit}
          className="border rounded-lg p-3.5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
            <div className="lg:col-span-3 space-y-1">
              <label htmlFor="pf-project" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Project
              </label>
              <select
                id="pf-project"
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

            <div className="lg:col-span-2 space-y-1">
              <label htmlFor="pf-days" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Time window
              </label>
              <select
                id="pf-days"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="w-full min-h-11 px-3 py-1.5 text-sm"
              >
                <option value={1}>Last 24 hours</option>
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
              </select>
            </div>

            <div className="lg:col-span-5 space-y-1">
              <label htmlFor="pf-path" className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Page path
              </label>
              <input
                id="pf-path"
                type="search"
                placeholder="/checkout"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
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
                Filter
              </button>
              {(projectId || kind || appliedSearch) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer"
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

          {/* Quick friction category pill chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {PROBLEM_KINDS.map((opt) => {
              const active = kind === opt.value;
              return (
                <button
                  key={opt.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setKind(opt.value)}
                  className="min-h-11 sm:min-h-8 px-3 py-1 text-xs font-medium rounded-full border cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-control)',
                    color: active ? 'var(--accent-ink)' : 'var(--ink-primary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </form>
      </search>

      {loading && <LoadingState label="Analyzing friction events across pages..." />}
      {!loading && error && (
        <ErrorState title="Could not load problem pages" message={error} onRetry={loadProblems} />
      )}

      {!loading && !error && data && data.pages.length === 0 && (
        <EmptyState
          title="No friction recorded in this view"
          reason={
            projectId || kind || appliedSearch
              ? 'No page problems matched your active filters. Broaden the window or reset filters.'
              : 'Connect an application with your project API key to rank pages with errors, rage clicks, dead clicks, or navigation loops.'
          }
          action={
            projectId || kind || appliedSearch ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-11 px-4 py-2 text-sm font-medium border rounded-md cursor-pointer"
                style={{
                  borderColor: 'var(--border-control)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                Reset filters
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
                Configure project SDK
              </Link>
            )
          }
        />
      )}

      {!loading && !error && data && data.pages.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="problem-table-caption"
          className="workbench-table-wrap"
        >
          <table className="workbench-table">
            <caption id="problem-table-caption" className="sr-only">
              Pages ranked by user friction and errors
            </caption>
            <thead>
              <tr>
                <th scope="col">Page path</th>
                <th scope="col">Affected rate</th>
                <th scope="col">Friction breakdown</th>
                <th scope="col">Peak score</th>
                <th scope="col">Last seen</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.pages.map((row) => (
                <tr key={`${row.project_id}:${row.page_path}`}>
                  <th scope="row" data-label="Page path" className="font-normal">
                    <div className="space-y-0.5 text-right sm:text-left">
                      <div className="font-mono-data text-sm font-semibold break-all">
                        {row.page_path}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                        {row.project_name}
                      </div>
                    </div>
                  </th>
                  <td data-label="Affected rate" className="font-mono-data text-xs whitespace-nowrap">
                    <div className="text-sm font-bold">{row.problem_rate_pct.toFixed(1)}%</div>
                    <div style={{ color: 'var(--ink-muted)' }}>
                      {row.affected_sessions} of {row.total_sessions} sessions
                    </div>
                  </td>
                  <td data-label="Friction breakdown">
                    <div className="flex flex-wrap justify-end sm:justify-start gap-1.5 font-mono-data text-xs">
                      {row.http_5xx > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                          5xx: {row.http_5xx}
                        </span>
                      )}
                      {row.js_exceptions > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-err-soft)', borderColor: 'var(--status-err)', color: 'var(--status-err)' }}>
                          JS err: {row.js_exceptions}
                        </span>
                      )}
                      {row.rage_clicks > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                          Rage: {row.rage_clicks}
                        </span>
                      )}
                      {row.loop_sessions > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--status-warn-soft)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}>
                          Loops: {row.loop_sessions}
                        </span>
                      )}
                      {row.dead_clicks > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-control)', color: 'var(--ink-primary)' }}>
                          Dead: {row.dead_clicks}
                        </span>
                      )}
                      {row.http_4xx > 0 && (
                        <span className="px-2 py-0.5 rounded-full border font-medium" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-control)', color: 'var(--ink-primary)' }}>
                          4xx: {row.http_4xx}
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label="Peak score" className="whitespace-nowrap">
                    <ScorePill score={row.max_friction_score} />
                  </td>
                  <td data-label="Last seen" className="text-xs whitespace-nowrap" style={{ color: 'var(--ink-muted)' }}>
                    {formatRelativeTime(row.last_seen_at)}
                  </td>
                  <td data-label="Actions" className="whitespace-nowrap">
                    <div className="flex flex-wrap justify-end sm:justify-start gap-2">
                      {row.sample_session_id && (
                        <Link
                          to={`/sessions/${row.sample_session_id}`}
                          className="min-h-11 sm:min-h-9 inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-md no-underline"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-ink)',
                          }}
                        >
                          Watch replay
                        </Link>
                      )}
                      <Link
                        to={`/sessions?project_id=${encodeURIComponent(row.project_id)}&page_path=${encodeURIComponent(row.page_path)}`}
                        className="min-h-11 sm:min-h-9 inline-flex items-center px-3 py-1.5 text-xs font-medium border rounded-md no-underline"
                        style={{
                          borderColor: 'var(--border-control)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        Sessions
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
