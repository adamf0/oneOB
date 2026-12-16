import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type ProjectView } from '../api';
import {
  BACKEND_GUIDES,
  FRAMEWORK_GUIDES,
  SDK_GIT_PUBLISH_CMD,
  SDK_NPM_FILE_CMD,
  SDK_NPM_PACK_CMD,
  getFrameworkGuide,
  type BackendId,
  type FrameworkId,
} from '../integrationSnippets';

const TOC_ITEMS = [
  { id: 'features', label: 'Features' },
  { id: 'installation', label: 'Installation' },
  { id: 'frameworks', label: 'Framework guides' },
  { id: 'uuid-backend', label: 'Session UUID & backend' },
  { id: 'opentelemetry', label: 'OpenTelemetry tracing' },
  { id: 'api-reference', label: 'API & config reference' },
  { id: 'privacy-troubleshooting', label: 'Privacy & troubleshooting' },
] as const;

const FEATURES = [
  {
    title: 'Visual DOM replay (rrweb)',
    detail: 'Full snapshot plus incremental DOM mutations, scroll, and viewport scaling replayed with native rrweb Replayer controls (1x to 8x, skip inactive, zoom, fullscreen).',
  },
  {
    title: '60fps cursor & click trail',
    detail: 'Dedicated lossless cursor channel rendered with a GPU-interpolated pointer overlay, fading motion trail, and click ripple ring.',
  },
  {
    title: 'Synchronized DevTools inspector',
    detail: 'Console logs, uncaught JS exceptions, unhandled rejections, fetch/XHR headers and payloads, and localStorage/sessionStorage snapshots reconstructed at any timestamp.',
  },
  {
    title: 'Automated friction detection',
    detail: 'Detects rage clicks, dead clicks, repeated navigation loops, uncaught exceptions, and HTTP 4xx/5xx failures with friction scoring in Problem Finder.',
  },
  {
    title: 'Slow request & slow render tracking',
    detail: 'Separates TTFB from full body-download duration. Flags slow requests (>= 1s, critical >= 3s) and request-blocked DOM renders on the Slow timeline lane, Events, Summary, and Network.',
  },
  {
    title: 'Session UUID backend correlation',
    detail: 'Every session gets an RFC 4122 UUID v4, automatically sent via X-Session-Replay-Id on same-origin fetch/XHR requests (plus allowlisted cross-origin APIs) to tie backend logs to replay URLs.',
  },
  {
    title: 'Real-time grouped session feed',
    detail: 'WebSocket live stream grouped by date and visitor with MariaDB keyset pagination, 5-second query caps, and zero OFFSET scans.',
  },
  {
    title: 'Compact storage & retention',
    detail: 'Client batches compress with gzip (sendBeacon on unload), backend appends O(1) length-prefixed Zstandard (.rrz) frames, and a cleanup worker enforces 1 to 30 day rolling retention.',
  },
];

const API_METHODS = [
  {
    name: 'initReplay(config) / init(config)',
    returns: 'string (UUID)',
    description: 'Starts (or restarts) recording in the browser and returns the active session UUID v4. Returns an empty string during SSR.',
  },
  {
    name: 'identify(userId, userEmail?)',
    returns: 'void',
    description: 'Tags subsequent telemetry batches and the session record with your application user ID and optional email.',
  },
  {
    name: 'getSessionId()',
    returns: 'string | null',
    description: 'Returns the active RFC 4122 session UUID v4, or null when recording has not started or after stopReplay().',
  },
  {
    name: 'flush()',
    returns: 'Promise<void>',
    description: 'Immediately sends buffered events. Call before triggering a hard logout or external redirect.',
  },
  {
    name: 'stopReplay() / stop()',
    returns: 'void',
    description: 'Removes all interceptors, flushes remaining events via sendBeacon, and clears the active session reference.',
  },
];

const CONFIG_OPTIONS = [
  { option: 'projectKey', attr: 'data-project-key', defaultVal: 'required', desc: 'Project API key (pk_live_...) from Projects.' },
  { option: 'endpoint', attr: 'data-endpoint', defaultVal: 'required', desc: 'Ingest URL, e.g. https://replay.yourdomain.com/v1/ingest.' },
  { option: 'sessionId', attr: 'data-session-id', defaultVal: 'auto UUID v4', desc: 'Optional backend-generated UUID (invalid values are ignored and replaced with a fresh UUID v4).' },
  { option: 'userId', attr: 'data-user-id', defaultVal: 'undefined', desc: 'Initial authenticated user ID.' },
  { option: 'userEmail', attr: 'data-user-email', defaultVal: 'undefined', desc: 'Initial authenticated user email.' },
  { option: 'propagateSessionHeader', attr: 'data-propagate-session-header', defaultVal: 'true', desc: 'Automatically injects the session UUID header into same-origin fetch and XHR calls (requires captureNetwork).' },
  { option: 'propagateTraceContext', attr: 'data-propagate-trace-context', defaultVal: 'true', desc: 'Injects W3C traceparent per request (same-origin + propagateOrigins) and records trace_id on network events for OpenTelemetry matching.' },
  { option: 'sessionHeaderName', attr: 'data-session-header', defaultVal: 'X-Session-Replay-Id', desc: 'Custom HTTP header name for forwarded session UUIDs.' },
  { option: 'propagateOrigins', attr: 'data-propagate-origins', defaultVal: '[] (same-origin)', desc: 'Extra cross-origin API origins allowed to receive the header (comma-separated in HTML; supports https://*.domain.com).' },
  { option: 'onSessionReady', attr: 'event: sessionreplay:ready', defaultVal: 'undefined', desc: 'Callback receiving sessionId once recording starts. Script-tag apps can listen to window sessionreplay:ready.' },
  { option: 'maskAllInputs', attr: 'data-mask-inputs', defaultVal: 'false', desc: 'Masks every form input value. Password fields are always masked regardless of this setting.' },
  { option: 'captureConsole', attr: 'ESM only', defaultVal: 'true', desc: 'Records console.* logs, window.onerror, and unhandledrejection.' },
  { option: 'captureNetwork', attr: 'ESM only', defaultVal: 'true', desc: 'Intercepts fetch and XHR calls (also powers automatic session UUID header forwarding).' },
  { option: 'captureNetworkBodies', attr: 'ESM only', defaultVal: 'true', desc: 'Captures textual request/response bodies up to maxBodyBytes and measures post-body fetch duration.' },
  { option: 'captureStorage', attr: 'ESM only', defaultVal: 'true', desc: 'Captures initial localStorage/sessionStorage snapshots and live mutations.' },
  { option: 'captureFriction', attr: 'ESM only', defaultVal: 'true', desc: 'Enables client-side rage click, dead click, and SPA navigation tracking.' },
  { option: 'maxBodyBytes', attr: 'ESM only', defaultVal: '8192', desc: 'Maximum bytes stored per captured request or response body.' },
  { option: 'flushIntervalMs', attr: 'ESM only', defaultVal: '4000', desc: 'Interval in milliseconds between automatic telemetry flushes.' },
  { option: 'maxBatchSize', attr: 'ESM only', defaultVal: '40', desc: 'Flushes early whenever the event queue reaches this count.' },
  { option: 'blockClass', attr: 'ESM only', defaultVal: 'sr-block', desc: 'CSS class that replaces an element with an empty placeholder in replays.' },
  { option: 'ignoreClass', attr: 'ESM only', defaultVal: 'sr-ignore', desc: 'CSS class that prevents recording input mutations on an element.' },
];

function isFrameworkId(value: string | null): value is FrameworkId {
  return FRAMEWORK_GUIDES.some((g) => g.id === value);
}

function CodeBlock({
  id,
  title,
  code,
  copiedId,
  onCopy,
}: {
  id: string;
  title?: string;
  code: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div
      className="border rounded-md overflow-hidden min-w-0"
      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
    >
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <span className="text-[11px] font-mono-data truncate" style={{ color: 'var(--ink-muted)' }}>
          {title ?? 'Snippet'}
        </span>
        <button
          type="button"
          onClick={() => onCopy(id, code)}
          className="min-h-9 sm:min-h-7 px-2.5 py-0.5 text-xs font-medium rounded border cursor-pointer shrink-0"
          style={{
            borderColor: 'var(--border-control)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
          }}
        >
          {copiedId === id ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        className="m-0 p-3 font-mono-data text-xs overflow-x-auto leading-relaxed"
        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function Docs() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(searchParams.get('project') ?? '');
  const [framework, setFramework] = useState<FrameworkId>(() => {
    const param = searchParams.get('fw');
    return isFrameworkId(param) ? param : 'html';
  });
  const [backend, setBackend] = useState<BackendId>('laravel');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .listProjects()
      .then((list) => {
        if (!active) return;
        setProjects(list);
        const param = searchParams.get('project');
        if (param && list.some((p) => p.id === param)) {
          setSelectedProjectId(param);
        } else if (list.length > 0) {
          setSelectedProjectId((cur) => (cur && list.some((p) => p.id === cur) ? cur : list[0].id));
        }
      })
      .catch(() => {
        // Keep placeholder key when project list cannot be fetched.
      });
    return () => {
      active = false;
    };
  }, [searchParams]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const ctx = useMemo(
    () => ({
      apiKey: selectedProject?.api_key ?? 'pk_live_your_project_key',
      origin: window.location.origin,
    }),
    [selectedProject],
  );

  const fwGuide = getFrameworkGuide(framework);
  const backendGuide = BACKEND_GUIDES.find((b) => b.id === backend) ?? BACKEND_GUIDES[0];

  function handleSelectProject(projectId: string) {
    setSelectedProjectId(projectId);
    const next = new URLSearchParams(searchParams);
    if (projectId) next.set('project', projectId);
    else next.delete('project');
    setSearchParams(next, { replace: true });
  }

  function handleSelectFramework(id: FrameworkId) {
    setFramework(id);
    const next = new URLSearchParams(searchParams);
    next.set('fw', id);
    setSearchParams(next, { replace: true });
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      // Ignore if clipboard access is blocked.
    }
  }

  const sectionCardStyle = {
    backgroundColor: 'var(--bg-surface)',
    borderColor: 'var(--border-subtle)',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Integration &amp; SDK Docs</h1>
          <p className="text-sm m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Installation, framework setup, UUID session correlation, SDK API, and privacy controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="docs-project-select" className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--ink-muted)' }}>
                Fill key from
              </label>
              <select
                id="docs-project-select"
                value={selectedProjectId}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="min-h-11 sm:min-h-9 px-3 py-1.5 text-sm font-medium"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Link
            to="/projects"
            className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold rounded-md border inline-flex items-center no-underline whitespace-nowrap"
            style={{
              borderColor: 'var(--border-control)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            Manage projects
          </Link>
        </div>
      </div>

      {/* Compact section jump pills on narrow screens */}
      <nav aria-label="Documentation sections" className="flex lg:hidden flex-wrap gap-1.5">
        {TOC_ITEMS.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className="min-h-9 px-3 py-1 text-xs font-medium rounded-full border inline-flex items-center no-underline"
            style={{
              borderColor: 'var(--border-control)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-6 items-start">
        <aside className="hidden lg:block sticky top-20">
          <nav
            aria-label="On this page"
            className="border rounded-lg p-3 space-y-1"
            style={sectionCardStyle}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide m-0 px-2 pb-1.5" style={{ color: 'var(--ink-muted)' }}>
              On this page
            </p>
            {TOC_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="block px-2 py-1.5 text-xs font-medium rounded no-underline hover:underline"
                style={{ color: 'var(--ink-primary)' }}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">
          {/* 1. FEATURES */}
          <section id="features" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">1. Features overview</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                Everything captured and analyzed out of the box once the SDK is active.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FEATURES.map((feat) => (
                <div
                  key={feat.title}
                  className="border rounded-md p-3.5 space-y-1"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
                >
                  <h3 className="text-sm font-semibold m-0">{feat.title}</h3>
                  <p className="text-xs m-0 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    {feat.detail}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 2. INSTALLATION */}
          <section id="installation" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">2. Installation</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                First register your application origin (for example <code className="font-mono-data">https://app.yourdomain.com</code>) under{' '}
                <Link to="/projects" style={{ color: 'var(--accent)' }}>Projects -&gt; Edit origins</Link>. Then pick either install mode:
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold m-0">Option A: Drop-in script tag (recommended, zero npm install)</h3>
                <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
                  Your SessionReplay server serves the standalone UMD bundle directly at{' '}
                  <code className="font-mono-data">{ctx.origin}/sdk/replay.umd.js</code>. It works in every framework without changing your build pipeline.
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <h3 className="text-sm font-semibold m-0">Option B: Install @replay/sdk directly from Git or tarball</h3>
                <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
                  <code className="font-mono-data">@replay/sdk</code> is self-hosted (not on public npmjs.com). Standard <code className="font-mono-data">npm</code> requires <code className="font-mono-data">package.json</code> at the branch root, so publish the prebuilt, zero-dependency bundle to the <code className="font-mono-data">sdk-dist</code> branch and pin a tag (or pack a local tarball):
                </p>
                <CodeBlock
                  id="install-git"
                  title="Publish to sdk-dist branch and install via Git"
                  code={SDK_GIT_PUBLISH_CMD}
                  copiedId={copiedId}
                  onCopy={copyText}
                />
                <CodeBlock
                  id="install-pack"
                  title="Pack and install tarball"
                  code={SDK_NPM_PACK_CMD}
                  copiedId={copiedId}
                  onCopy={copyText}
                />
                <CodeBlock
                  id="install-file"
                  title="Or install from local path"
                  code={SDK_NPM_FILE_CMD}
                  copiedId={copiedId}
                  onCopy={copyText}
                />
              </div>
            </div>
          </section>

          {/* 3. FRAMEWORK GUIDES */}
          <section id="frameworks" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">3. Framework integration guides</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                All snippets below are pre-filled with{' '}
                <code className="font-mono-data">{selectedProject ? selectedProject.name : 'a placeholder key'}</code>.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select framework">
              {FRAMEWORK_GUIDES.map((fw) => {
                const active = framework === fw.id;
                return (
                  <button
                    key={fw.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFramework(fw.id)}
                    className="min-h-10 sm:min-h-9 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                      borderColor: active ? 'var(--accent)' : 'var(--border-control)',
                      color: active ? 'var(--accent-ink)' : 'var(--ink-primary)',
                    }}
                  >
                    {fw.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold m-0">{fwGuide.fullName}</h3>
                <span
                  className="text-[11px] font-mono-data px-2 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--ink-muted)',
                  }}
                >
                  {fwGuide.mode}
                </span>
              </div>
              <p className="text-xs m-0 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                {fwGuide.note}
              </p>

              <CodeBlock
                id={`fw-main-${fwGuide.id}`}
                title={fwGuide.filePath}
                code={fwGuide.quickCode(ctx)}
                copiedId={copiedId}
                onCopy={copyText}
              />

              {fwGuide.altCode && (
                <div className="space-y-1.5 pt-1">
                  {fwGuide.altTitle && (
                    <p className="text-xs font-semibold m-0">{fwGuide.altTitle}</p>
                  )}
                  <CodeBlock
                    id={`fw-alt-${fwGuide.id}`}
                    title={fwGuide.altFilePath}
                    code={fwGuide.altCode(ctx)}
                    copiedId={copiedId}
                    onCopy={copyText}
                  />
                </div>
              )}
            </div>
          </section>

          {/* 4. SESSION UUID & BACKEND */}
          <section id="uuid-backend" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">4. Session UUID &amp; backend forwarding</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                Every browser session receives a unique RFC 4122 UUID v4 stored in{' '}
                <code className="font-mono-data">sessionStorage</code> for 30 minutes of inactivity (per project key). Forward it to your backend to link server logs, orders, or error alerts directly to the replay.
              </p>
            </div>

            <ul className="m-0 pl-5 space-y-1.5 text-xs leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
              <li>
                <strong>Automatic on same-origin requests:</strong> When <code className="font-mono-data">captureNetwork</code> and <code className="font-mono-data">propagateSessionHeader</code> are enabled (default), the SDK appends <code className="font-mono-data">X-Session-Replay-Id: &lt;uuid&gt;</code> to every same-origin <code className="font-mono-data">fetch</code> and <code className="font-mono-data">XMLHttpRequest</code> (including Axios, Livewire, and Inertia).
              </li>
              <li>
                <strong>Cross-origin APIs you own:</strong> Third-party domains are never touched by default (so CORS preflights never break). Add your own API origin via <code className="font-mono-data">propagateOrigins: [&apos;https://api.yourdomain.com&apos;]</code> (or <code className="font-mono-data">data-propagate-origins</code>) and include <code className="font-mono-data">X-Session-Replay-Id</code> in your backend&apos;s <code className="font-mono-data">Access-Control-Allow-Headers</code>.
              </li>
              <li>
                <strong>Manual read or server-generated UUID:</strong> Call <code className="font-mono-data">getSessionId()</code> (or <code className="font-mono-data">window.SessionReplay?.getSessionId()</code>), listen to <code className="font-mono-data">sessionreplay:ready</code>, or pass a backend-generated UUID via <code className="font-mono-data">sessionId</code> / <code className="font-mono-data">data-session-id</code>.
              </li>
              <li>
                <strong>Direct replay URL from logs:</strong> Open <code className="font-mono-data">{ctx.origin}/sessions/&lt;uuid&gt;</code> directly, or copy the full UUID from the player&apos;s <strong>Visitor</strong> tab.
              </li>
            </ul>

            <CodeBlock
              id="uuid-manual-js"
              title="Manual forwarding & server-generated UUID example"
              code={`// 1. Read the active UUID manually (e.g. when captureNetwork is false)
const sid = window.SessionReplay?.getSessionId();
if (sid) {
  await fetch('https://api.yourdomain.com/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session-Replay-Id': sid },
    body: JSON.stringify({ plan: 'pro' }),
  });
}

// 2. Or react immediately when a deferred <script> finishes booting
window.addEventListener('sessionreplay:ready', (ev) => {
  console.log('Replay link:', '${ctx.origin}/sessions/' + ev.detail.sessionId);
});

// 3. Disable automatic header injection or rename the header
// data-propagate-session-header="false"
// data-session-header="X-Trace-Replay-Id"`}
              copiedId={copiedId}
              onCopy={copyText}
            />

            <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="text-sm font-semibold m-0">Reading the UUID in your backend</h3>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select backend runtime">
                {BACKEND_GUIDES.map((b) => {
                  const active = backend === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBackend(b.id)}
                      className="min-h-9 px-3 py-1 text-xs font-semibold rounded-md border cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-surface)',
                        borderColor: active ? 'var(--ink-primary)' : 'var(--border-control)',
                        color: active ? 'var(--bg-surface)' : 'var(--ink-primary)',
                      }}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>

              <CodeBlock
                id={`backend-${backendGuide.id}`}
                title={backendGuide.filePath}
                code={backendGuide.code(ctx)}
                copiedId={copiedId}
                onCopy={copyText}
              />
            </div>
          </section>

          {/* 5. OPENTELEMETRY HYBRID TRACING */}
          <section id="opentelemetry" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">5. OpenTelemetry hybrid tracing (SQL, logic &amp; dumps)</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                Correlate every <code className="font-mono-data">POST</code> / <code className="font-mono-data">GET</code> card in <strong>DevTools -&gt; Network</strong> with its backend OpenTelemetry span waterfall (SQL queries, business logic spans, and redacted variable dumps).
              </p>
            </div>

            <ul className="m-0 pl-5 space-y-1.5 text-xs leading-relaxed">
              <li>
                <strong>Automatic correlation headers:</strong> The SDK sends <code className="font-mono-data">X-Session-Replay-Id</code> (UUID v4) and W3C <code className="font-mono-data">traceparent</code> on same-origin requests and allowlisted <code className="font-mono-data">propagateOrigins</code>. If your app already uses a browser OpenTelemetry SDK, existing <code className="font-mono-data">traceparent</code> headers are preserved.
              </li>
              <li>
                <strong>Hybrid Collector fan-out:</strong> Run the included <code className="font-mono-data">deploy/otel-collector-config.yaml</code> via <code className="font-mono-data">docker compose --profile otel up -d</code>. It receives OTLP on <code className="font-mono-data">:4317</code> (gRPC) / <code className="font-mono-data">:4318</code> (HTTP) and forwards to <code className="font-mono-data">{ctx.origin}/v1/traces</code> (and optionally to Grafana Tempo or Jaeger).
              </li>
              <li>
                <strong>Required exporter setting:</strong> Set <code className="font-mono-data">encoding: json</code> and header <code className="font-mono-data">X-Project-Key: {ctx.apiKey}</code> on the Collector&apos;s <code className="font-mono-data">otlphttp</code> exporter.
              </li>
              <li>
                <strong>Lean storage &amp; redaction:</strong> Unlinked background spans (healthchecks/cronjobs without a matching session) are pruned every 15 minutes. Sensitive keys (<code className="font-mono-data">password</code>, <code className="font-mono-data">token</code>, <code className="font-mono-data">secret</code>, <code className="font-mono-data">cookie</code>, <code className="font-mono-data">authorization</code>, <code className="font-mono-data">api_key</code>, <code className="font-mono-data">cvv</code>) in attributes and dump events are replaced with <code className="font-mono-data">[REDACTED]</code>.
              </li>
            </ul>

            <CodeBlock
              id="otel-collector-snippet"
              title="deploy/otel-collector-config.yaml (fan-out to SessionReplay + Tempo/Jaeger)"
              code={`exporters:
  otlphttp/sessionreplay:
    traces_endpoint: "${ctx.origin}/v1/traces"
    encoding: json
    compression: gzip
    headers:
      X-Project-Key: "${ctx.apiKey}"

  # Optional: uncomment to fan out to Tempo or Jaeger simultaneously
  # otlp/secondary:
  #   endpoint: "tempo:4317"
  #   tls:
  #     insecure: true

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [otlphttp/sessionreplay] # add otlp/secondary if enabled`}
              copiedId={copiedId}
              onCopy={copyText}
            />

            <CodeBlock
              id="otel-dump-snippet"
              title="Attach session.replay.id and a debug variable dump inside a backend span"
              code={`// Node.js (@opentelemetry/api)
import { trace } from '@opentelemetry/api';

const span = trace.getActiveSpan();
if (span) {
  span.setAttribute('session.replay.id', req.header('x-session-replay-id') ?? '');
  // Emit a controlled dump event (sensitive keys are redacted automatically by SessionReplay)
  span.addEvent('debug.dump', {
    cart_items: String(cart.items.length),
    discount_code: cart.discountCode ?? '',
    payload: JSON.stringify(orderSummary).slice(0, 4000),
  });
}

// Laravel (open-telemetry/api)
// $span = \\OpenTelemetry\\API\\Trace\\Span::getCurrent();
// $span->setAttribute('session.replay.id', (string) $request->header('X-Session-Replay-Id'));
// $span->addEvent('debug.dump', ['order_total' => $order->total]);`}
              copiedId={copiedId}
              onCopy={copyText}
            />
          </section>

          {/* 6. API & CONFIG REFERENCE */}
          <section id="api-reference" className="border rounded-lg p-5 space-y-5 scroll-mt-20" style={sectionCardStyle}>
            <div className="space-y-1">
              <h2 className="text-lg font-bold m-0">6. SDK API &amp; configuration reference</h2>
              <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
                All methods are exported from <code className="font-mono-data">@replay/sdk</code> and attached to <code className="font-mono-data">window.SessionReplay</code> in the UMD bundle.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold m-0">Methods</h3>
              <div className="overflow-x-auto border rounded-md" style={{ borderColor: 'var(--border-subtle)' }}>
                <table className="w-full text-xs border-collapse text-left">
                  <thead>
                    <tr className="border-b" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                      <th scope="col" className="p-2.5 font-semibold">Method</th>
                      <th scope="col" className="p-2.5 font-semibold">Returns</th>
                      <th scope="col" className="p-2.5 font-semibold">Behavior</th>
                    </tr>
                  </thead>
                  <tbody>
                    {API_METHODS.map((m) => (
                      <tr key={m.name} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="p-2.5 font-mono-data whitespace-nowrap align-top">{m.name}</td>
                        <td className="p-2.5 font-mono-data whitespace-nowrap align-top" style={{ color: 'var(--ink-muted)' }}>{m.returns}</td>
                        <td className="p-2.5 align-top">{m.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold m-0">Configuration options</h3>
              <div className="overflow-x-auto border rounded-md" style={{ borderColor: 'var(--border-subtle)' }}>
                <table className="w-full text-xs border-collapse text-left">
                  <thead>
                    <tr className="border-b" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                      <th scope="col" className="p-2.5 font-semibold">Option (ESM)</th>
                      <th scope="col" className="p-2.5 font-semibold">HTML attribute</th>
                      <th scope="col" className="p-2.5 font-semibold">Default</th>
                      <th scope="col" className="p-2.5 font-semibold">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CONFIG_OPTIONS.map((opt) => (
                      <tr key={opt.option} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="p-2.5 font-mono-data whitespace-nowrap align-top">{opt.option}</td>
                        <td className="p-2.5 font-mono-data whitespace-nowrap align-top" style={{ color: 'var(--ink-muted)' }}>{opt.attr}</td>
                        <td className="p-2.5 font-mono-data whitespace-nowrap align-top" style={{ color: 'var(--ink-muted)' }}>{opt.defaultVal}</td>
                        <td className="p-2.5 align-top">{opt.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* 7. PRIVACY & TROUBLESHOOTING */}
          <section id="privacy-troubleshooting" className="border rounded-lg p-5 space-y-4 scroll-mt-20" style={sectionCardStyle}>
            <h2 className="text-lg font-bold m-0">7. Privacy &amp; troubleshooting</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
              <div
                className="border rounded-md p-4 space-y-2"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <h3 className="text-sm font-semibold m-0">Built-in privacy controls</h3>
                <ul className="m-0 pl-4 space-y-1.5" style={{ color: 'var(--ink-muted)' }}>
                  <li>All <code className="font-mono-data">type=&quot;password&quot;</code> inputs are always masked automatically.</li>
                  <li>Add class <code className="font-mono-data">sr-block</code> to hide an entire DOM block, or <code className="font-mono-data">sr-ignore</code> to skip recording input edits.</li>
                  <li>Network headers <code className="font-mono-data">authorization</code>, <code className="font-mono-data">proxy-authorization</code>, <code className="font-mono-data">cookie</code>, <code className="font-mono-data">set-cookie</code>, <code className="font-mono-data">x-api-key</code>, <code className="font-mono-data">x-project-key</code>, and CSRF headers are replaced with <code className="font-mono-data">[REDACTED]</code> before leaving the browser.</li>
                  <li>Sensitive storage keys (tokens, secrets, passwords) are automatically redacted, and the SDK ignores its own <code className="font-mono-data">__sr_*</code> keys.</li>
                </ul>
              </div>

              <div
                className="border rounded-md p-4 space-y-2"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <h3 className="text-sm font-semibold m-0">Common issues</h3>
                <ul className="m-0 pl-4 space-y-1.5" style={{ color: 'var(--ink-muted)' }}>
                  <li><strong>HTTP 403 on /v1/ingest:</strong> Add your site origin (including port if non-standard) in <Link to="/projects" style={{ color: 'var(--accent)' }}>Projects -&gt; Edit origins</Link>.</li>
                  <li><strong>CORS error on cross-origin API:</strong> When using <code className="font-mono-data">propagateOrigins</code>, add <code className="font-mono-data">X-Session-Replay-Id, traceparent</code> to <code className="font-mono-data">Access-Control-Allow-Headers</code> on that backend (in Laravel, update <code className="font-mono-data">config/cors.php</code>).</li>
                  <li><strong>Astro script stripped:</strong> Keep <code className="font-mono-data">is:inline</code> on the external UMD <code className="font-mono-data">&lt;script&gt;</code> tag so Astro preserves <code className="font-mono-data">data-*</code> attributes.</li>
                  <li><strong>Missing header when captureNetwork is false:</strong> Automatic forwarding runs inside the network interceptor; forward <code className="font-mono-data">getSessionId()</code> manually instead.</li>
                  <li><strong>Non-HTTPS LAN IP:</strong> The SDK falls back from <code className="font-mono-data">crypto.randomUUID()</code> to <code className="font-mono-data">crypto.getRandomValues()</code> to keep generating valid RFC 4122 UUID v4 IDs.</li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
