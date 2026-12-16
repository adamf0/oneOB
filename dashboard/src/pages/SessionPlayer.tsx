import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Replayer } from 'rrweb';
import 'rrweb/dist/style.css';
import type { eventWithTime } from '@rrweb/types';
import {
  api,
  ApiError,
  formatBytes,
  formatDuration,
  formatOffset,
  type SessionDetailResponse,
  type SessionTraceGroup,
  type TelemetryEnvelope,
} from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TraceWaterfall } from '../components/TraceWaterfall';
import {
  BrandMark,
  ChevronLeftIcon,
  EventIcon,
  FullscreenIcon,
  PauseIcon,
  PlayIcon,
  ShareIcon,
  StepBackIcon,
  StepForwardIcon,
  SunMoonIcon,
} from '../components/Icons';
import { EmptyState, ErrorState, LoadingState, ScorePill } from '../components/States';
import { useTheme } from '../theme';

type SidebarTab = 'summary' | 'events' | 'devtools' | 'visitor';
type DevToolsSubTab = 'console' | 'network' | 'storage';
type EventCategory =
  | 'all'
  | 'page'
  | 'click'
  | 'input'
  | 'scroll'
  | 'storage'
  | 'slow_request'
  | 'slow_render'
  | 'friction'
  | 'error';
type SyncState = 'past' | 'active' | 'future';

const SLOW_REQUEST_MS = 1000;
const CRITICAL_SLOW_MS = 3000;
const SLOW_RENDER_MS = 1000;
const RENDER_SETTLE_WINDOW_MS = 2500;
const WAIT_MERGE_GAP_MS = 150;

const SYNC_ITEM_CLASS =
  'transition-[opacity,background-color,border-color] duration-150 data-[sync-state=future]:opacity-50 data-[sync-state=future]:hover:opacity-90 data-[sync-state=future]:focus-within:opacity-90';

const SIDEBAR_TABS: Array<{ id: SidebarTab; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'events', label: 'Events' },
  { id: 'devtools', label: 'DevTools' },
  { id: 'visitor', label: 'Visitor' },
];

const SPEEDS = [1, 2, 4, 8] as const;

interface PageVisit {
  index: number;
  offsetMs: number;
  url: string;
  path: string;
}

interface StreamItem {
  id: string;
  offsetMs: number;
  category: Exclude<EventCategory, 'all'>;
  label: string;
  meta?: string;
  detail?: string;
}

interface ConsoleRow {
  ts: number;
  offsetMs: number;
  kind: string;
  level: string;
  message: string;
  stack: string;
}

interface NetworkRow {
  id: string;
  ts: number;
  offsetMs: number;
  endOffsetMs: number;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  ttfbMs?: number;
  traceId?: string;
  transport: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody?: string;
  responseBody?: string;
  error?: string;
}

interface SlowRenderEvent {
  id: string;
  offsetMs: number;
  requestEndMs: number;
  renderDoneMs: number;
  waitMs: number;
  renderDelayMs: number;
  totalMs: number;
  requestCount: number;
  requestIds: string[];
  bottleneck: NetworkRow;
}

interface SlowTimelineSpan {
  id: string;
  kind: 'slow_request' | 'slow_render';
  leftPct: number;
  widthPct: number;
  critical: boolean;
  label: string;
}

interface StorageEventRow {
  ts: number;
  offsetMs: number;
  action: 'snapshot' | 'set' | 'remove' | 'clear';
  area: 'localStorage' | 'sessionStorage';
  key?: string;
  value?: string;
  entries?: Record<string, string>;
}

interface CursorKeyframe {
  t: number;
  x: number;
  y: number;
  down: boolean;
}

function sampleCursorAt(
  points: CursorKeyframe[],
  ms: number,
): { x: number; y: number; visible: boolean; clickProgress: number | null; trail: Array<{ x: number; y: number; alpha: number }> } {
  if (points.length === 0) {
    return { x: 0, y: 0, visible: false, clickProgress: null, trail: [] };
  }
  if (ms < points[0].t - 250) {
    return { x: points[0].x, y: points[0].y, visible: false, clickProgress: null, trail: [] };
  }

  // Binary search for last point with t <= ms
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid].t <= ms) lo = mid;
    else hi = mid - 1;
  }

  const p0 = points[lo];
  const p1 = points[lo + 1];
  let x = p0.x;
  let y = p0.y;

  if (p1 && p1.t > p0.t) {
    const dt = p1.t - p0.t;
    if (dt <= 650) {
      const u = Math.max(0, Math.min(1, (ms - p0.t) / dt));
      x = p0.x + (p1.x - p0.x) * u;
      y = p0.y + (p1.y - p0.y) * u;
    } else if (ms > p1.t - 150) {
      // Smoothly glide across long idle gaps instead of teleporting abruptly.
      const u = Math.max(0, Math.min(1, (ms - (p1.t - 150)) / 150));
      const eased = u * u * (3 - 2 * u);
      x = p0.x + (p1.x - p0.x) * eased;
      y = p0.y + (p1.y - p0.y) * eased;
    }
  }

  // Detect active click ripple within 280ms of any down/click keyframe
  let clickProgress: number | null = null;
  for (let i = lo; i >= 0 && ms - points[i].t <= 280; i -= 1) {
    if (points[i].down) {
      clickProgress = Math.max(0, Math.min(1, (ms - points[i].t) / 280));
      break;
    }
  }

  // Build fading trail over last 280ms
  const trail: Array<{ x: number; y: number; alpha: number }> = [];
  const trailWindowMs = 280;
  for (let i = lo; i >= 0 && ms - points[i].t <= trailWindowMs; i -= 1) {
    const age = ms - points[i].t;
    trail.push({ x: points[i].x, y: points[i].y, alpha: Math.max(0, 1 - age / trailWindowMs) });
    if (trail.length >= 28) break;
  }
  trail.reverse();
  trail.push({ x, y, alpha: 1 });

  return { x, y, visible: true, clickProgress, trail };
}

function parseUrlPath(raw: string): string {
  try {
    return new URL(raw).pathname || '/';
  } catch {
    return raw.split('?')[0] || '/';
  }
}

function parseOsBrowser(ua: string): string {
  if (!ua) return 'Unknown browser';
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
            : 'Unknown OS';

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

function problemLabel(kind: string): string {
  switch (kind) {
    case 'http_5xx':
      return 'HTTP 5xx';
    case 'http_4xx':
      return 'HTTP 4xx';
    case 'js_exception':
      return 'JS Exception';
    case 'rage_click':
      return 'Rage Click';
    case 'dead_click':
      return 'Dead Click';
    case 'loop_session':
      return 'Navigation Loop';
    default:
      return kind;
  }
}

function resolveProblemOffsetMs(
  problem: { occurred_at: string; offset_ms: number },
  baseTs: number,
  totalMs: number,
): number {
  // Anchor server problem timestamps to telemetry.baseTs so Summary matches the rrweb playhead clock.
  const parsed = Date.parse(problem.occurred_at);
  const raw = Number.isFinite(parsed) && baseTs > 0 ? parsed - baseTs : problem.offset_ms;
  return Math.max(0, Math.min(totalMs, raw));
}

function findActiveIndex(
  items: ReadonlyArray<{ offsetMs: number }>,
  currentMs: number,
  toleranceMs: number,
): number {
  const cutoff = currentMs + toleranceMs;
  let active = -1;
  for (let i = 0; i < items.length; i += 1) {
    if (items[i].offsetMs <= cutoff) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

function getSyncState(index: number, activeIndex: number): SyncState {
  if (index === activeIndex) return 'active';
  return index < activeIndex ? 'past' : 'future';
}

function syncTimePillStyle(active: boolean) {
  return active
    ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-ink)' }
    : { backgroundColor: 'transparent', borderColor: 'var(--border-control)', color: 'var(--ink-primary)' };
}

function formatMsCompact(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  if (safe < 1000) return `${safe}ms`;
  const sec = safe / 1000;
  return `${sec >= 10 ? sec.toFixed(1) : sec.toFixed(2).replace(/\.?0+$/, '')}s`;
}

// Detect DOM updates delayed until an overlapping in-flight request window finishes.
function detectSlowRenders(networkCalls: NetworkRow[], domMutationOffsets: number[]): SlowRenderEvent[] {
  if (networkCalls.length === 0 || domMutationOffsets.length === 0) return [];

  const windows: Array<{ startMs: number; endMs: number; requests: NetworkRow[]; lastFinished: NetworkRow }> = [];
  for (const req of networkCalls) {
    if (req.durationMs <= 0) continue;
    const prev = windows[windows.length - 1];
    if (prev && req.offsetMs <= prev.endMs + WAIT_MERGE_GAP_MS) {
      prev.requests.push(req);
      if (req.endOffsetMs >= prev.endMs) {
        prev.endMs = req.endOffsetMs;
        prev.lastFinished = req;
      }
    } else {
      windows.push({ startMs: req.offsetMs, endMs: req.endOffsetMs, requests: [req], lastFinished: req });
    }
  }

  const results: SlowRenderEvent[] = [];
  for (const win of windows) {
    const waitMs = win.endMs - win.startMs;
    if (waitMs < 500) continue;

    // Allow a small 50ms skew for microtask ordering between response body read and rrweb mutation flush.
    const settleStart = win.endMs - 50;
    const settleEnd = win.endMs + RENDER_SETTLE_WINDOW_MS;
    let renderDoneMs: number | null = null;
    for (let i = 0; i < domMutationOffsets.length; i += 1) {
      const m = domMutationOffsets[i];
      if (m < settleStart) continue;
      if (m <= settleEnd) renderDoneMs = m;
      break;
    }
    if (renderDoneMs === null) continue;

    const totalMs = renderDoneMs - win.startMs;
    if (totalMs < SLOW_RENDER_MS) continue;

    // Ignore immediate loading-state text/nodes right after request start, then verify DOM stayed quiet while waiting.
    const graceEnd = win.startMs + Math.min(250, waitMs * 0.25);
    let lastMidMutation = graceEnd;
    for (let i = 0; i < domMutationOffsets.length; i += 1) {
      const m = domMutationOffsets[i];
      if (m > settleStart) break;
      if (m > graceEnd) lastMidMutation = m;
    }
    const quietGapMs = Math.max(0, win.endMs - lastMidMutation);
    if (quietGapMs < Math.min(SLOW_RENDER_MS * 0.6, waitMs * 0.6)) continue;

    results.push({
      id: `slow-render-${results.length}-${win.lastFinished.id}`,
      offsetMs: win.startMs,
      requestEndMs: win.endMs,
      renderDoneMs,
      waitMs,
      renderDelayMs: Math.max(0, renderDoneMs - win.endMs),
      totalMs,
      requestCount: win.requests.length,
      requestIds: win.requests.map((r) => r.id),
      bottleneck: win.lastFinished,
    });
  }

  return results;
}

export function SessionPlayer() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const canWrite = user?.role === 'admin' || user?.role === 'developer';

  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);
  const [envelopes, setEnvelopes] = useState<TelemetryEnvelope[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Playback state
  const [playing, setPlaying] = useState(false);
  const [currentOffsetMs, setCurrentOffsetMs] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [skipInactive, setSkipInactive] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [recordedSize, setRecordedSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 820,
    height: 460,
  });

  // Inspector UI state
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('events');
  const [devToolsTab, setDevToolsTab] = useState<DevToolsSubTab>('console');
  const [eventFilter, setEventFilter] = useState<EventCategory>('all');
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'error' | 'warn' | 'log'>('all');
  const [networkOnlyErrors, setNetworkOnlyErrors] = useState(false);
  const [networkOnlySlow, setNetworkOnlySlow] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedUuid, setCopiedUuid] = useState(false);
  const [sessionTraces, setSessionTraces] = useState<SessionTraceGroup[]>([]);
  const [tracesLoaded, setTracesLoaded] = useState(false);
  const [tracesLoading, setTracesLoading] = useState(false);
  const [tracesError, setTracesError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sidebarScrollRef = useRef<HTMLDivElement | null>(null);
  const replayerRootRef = useRef<HTMLDivElement | null>(null);
  const replayerRef = useRef<Replayer | null>(null);
  const cursorElRef = useRef<HTMLDivElement | null>(null);
  const clickHaloRef = useRef<HTMLSpanElement | null>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const hoverGuideRef = useRef<HTMLDivElement | null>(null);
  const hoverTimeRef = useRef<HTMLSpanElement | null>(null);
  const timeReadoutRef = useRef<HTMLSpanElement | null>(null);
  const liveOffsetRef = useRef(0);
  const scrubbingRef = useRef(false);
  const wasPlayingBeforeScrubRef = useRef(false);
  const scrubRafRef = useRef<number | null>(null);
  const pendingScrubMsRef = useRef<number | null>(null);
  const tabRefs = useRef<Record<SidebarTab, HTMLButtonElement | null>>({
    summary: null,
    events: null,
    devtools: null,
    visitor: null,
  });

  const loadSession = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    setSessionTraces([]);
    setTracesLoaded(false);
    setTracesError(null);
    try {
      const [meta, events] = await Promise.all([api.getSession(id), api.getSessionEvents(id)]);
      setDetail(meta);
      setEnvelopes(events);
      if (meta.session.viewport_width > 0 && meta.session.viewport_height > 0) {
        setRecordedSize({
          width: meta.session.viewport_width,
          height: meta.session.viewport_height,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load session replay.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const loadTraces = useCallback(async () => {
    if (!id) return;
    setTracesLoading(true);
    setTracesError(null);
    try {
      const res = await api.getSessionTraces(id);
      setSessionTraces(res.traces);
      setTracesLoaded(true);
    } catch (err) {
      setTracesError(err instanceof ApiError ? err.message : 'Unable to load OpenTelemetry traces.');
    } finally {
      setTracesLoading(false);
    }
  }, [id]);

  // Lazy-fetch linked backend OpenTelemetry traces once when opening DevTools -> Network.
  useEffect(() => {
    if (sidebarTab === 'devtools' && devToolsTab === 'network' && !tracesLoaded && !tracesLoading && detail) {
      void loadTraces();
    }
  }, [sidebarTab, devToolsTab, tracesLoaded, tracesLoading, detail, loadTraces]);

  // Measure replay canvas container for clean auto-fit scaling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const measure = () => {
      setStageSize({
        width: Math.max(260, el.clientWidth - 28),
        height: Math.max(220, el.clientHeight - 28),
      });
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading]);

  // Parse all telemetry channels + extract 5 timeline tracks + unified Event Stream
  const telemetry = useMemo(() => {
    const rrwebEvents: eventWithTime[] = [];
    const consoleLogs: ConsoleRow[] = [];
    const networkCalls: NetworkRow[] = [];
    const storageEvents: StorageEventRow[] = [];
    const pages: PageVisit[] = [];
    const stream: StreamItem[] = [];

    const actionOffsets: number[] = [];
    const cursorOffsets: number[] = [];
    const frictionOffsets: number[] = [];
    const errorOffsets: number[] = [];
    const domMutationOffsets: number[] = [];
    const highFreqCursor: CursorKeyframe[] = [];
    const rrwebCursorFallback: CursorKeyframe[] = [];

    for (const env of envelopes) {
      if (env.channel === 'rrweb' && env.data && typeof env.data.type === 'number') {
        rrwebEvents.push(env.data as unknown as eventWithTime);
      }
    }
    rrwebEvents.sort((a, b) => a.timestamp - b.timestamp);

    const baseTs =
      rrwebEvents[0]?.timestamp ??
      (detail ? new Date(detail.session.started_at).getTime() : envelopes[0]?.ts ?? 0);

    const lastRrwebTs = rrwebEvents[rrwebEvents.length - 1]?.timestamp ?? baseTs;
    const lastEnvTs = envelopes.reduce((acc, e) => {
      const endTs =
        e.channel === 'network' ? e.ts + Math.max(0, Number(e.data.duration_ms ?? 0)) : e.ts;
      return Math.max(acc, endTs);
    }, baseTs);
    const totalMs = Math.max(
      detail?.session.duration_ms ?? 0,
      lastRrwebTs - baseTs,
      lastEnvTs - baseTs,
      1000,
    );

    // Inspect rrweb incremental snapshots (type 3) for Actions (clicks, inputs, scrolls), Cursor density, and DOM mutations
    let lastScrollStreamAt = -2000;
    let lastInputStreamAt = -1500;
    for (let i = 0; i < rrwebEvents.length; i += 1) {
      const ev = rrwebEvents[i] as { type: number; timestamp: number; data?: Record<string, unknown> };
      const offsetMs = Math.max(0, ev.timestamp - baseTs);
      if (ev.type === 2 && offsetMs > 0) {
        domMutationOffsets.push(offsetMs);
      } else if (ev.type === 3 && ev.data) {
        const src = Number(ev.data.source ?? -1);
        if (src === 0) {
          const adds = Array.isArray(ev.data.adds) ? ev.data.adds.length : 0;
          const removes = Array.isArray(ev.data.removes) ? ev.data.removes.length : 0;
          const texts = Array.isArray(ev.data.texts) ? ev.data.texts.length : 0;
          if (adds + removes + texts > 0) {
            domMutationOffsets.push(offsetMs);
          }
        } else if (src === 1 || src === 6) {
          // Expand every recorded position in rrweb's MouseMove/TouchMove batch instead of 1 tick per batch.
          const positions = Array.isArray(ev.data.positions)
            ? (ev.data.positions as Array<{ x?: number; y?: number; timeOffset?: number }>)
            : [];
          if (positions.length > 0) {
            for (const pos of positions) {
              const t = Math.max(0, ev.timestamp + Number(pos.timeOffset ?? 0) - baseTs);
              cursorOffsets.push(t);
              if (typeof pos.x === 'number' && typeof pos.y === 'number') {
                rrwebCursorFallback.push({ t, x: pos.x, y: pos.y, down: false });
              }
            }
          } else {
            cursorOffsets.push(offsetMs);
          }
        } else if (src === 2) {
          // MouseInteraction: 1 = MouseDown, 2 = Click, 4 = DblClick, 7 = TouchStart
          const interaction = Number(ev.data.type ?? -1);
          if (typeof ev.data.x === 'number' && typeof ev.data.y === 'number') {
            const isClickDown = interaction === 1 || interaction === 2 || interaction === 4 || interaction === 7;
            rrwebCursorFallback.push({
              t: offsetMs,
              x: Number(ev.data.x),
              y: Number(ev.data.y),
              down: isClickDown,
            });
            cursorOffsets.push(offsetMs);
          }
          if (interaction === 2 || interaction === 4) {
            actionOffsets.push(offsetMs);
            stream.push({
              id: `rr-click-${i}`,
              offsetMs,
              category: 'click',
              label: interaction === 4 ? 'Double click' : 'Click interaction',
              detail: `x:${Math.round(Number(ev.data.x ?? 0))}, y:${Math.round(Number(ev.data.y ?? 0))}`,
            });
          }
        } else if (src === 3) {
          // Scroll
          actionOffsets.push(offsetMs);
          if (offsetMs - lastScrollStreamAt > 1200) {
            lastScrollStreamAt = offsetMs;
            stream.push({
              id: `rr-scroll-${i}`,
              offsetMs,
              category: 'scroll',
              label: `Scroll to y=${Math.round(Number(ev.data.y ?? 0))}px`,
            });
          }
        } else if (src === 5) {
          // Input
          actionOffsets.push(offsetMs);
          if (offsetMs - lastInputStreamAt > 1000) {
            lastInputStreamAt = offsetMs;
            stream.push({
              id: `rr-input-${i}`,
              offsetMs,
              category: 'input',
              label: 'Keyboard / form input',
            });
          }
        }
      }
    }

    for (let i = 0; i < envelopes.length; i += 1) {
      const env = envelopes[i];
      const offsetMs = Math.max(0, env.ts - baseTs);

      if (env.channel === 'cursor') {
        const pts = Array.isArray(env.data.points)
          ? (env.data.points as Array<[number, number, number, number]>)
          : [];
        for (const tuple of pts) {
          if (!Array.isArray(tuple) || tuple.length < 4) continue;
          const t = Math.max(0, env.ts + Number(tuple[0]) - baseTs);
          const x = Number(tuple[1]);
          const y = Number(tuple[2]);
          const kind = Number(tuple[3]);
          cursorOffsets.push(t);
          highFreqCursor.push({ t, x, y, down: kind === 1 });
        }
      } else if (env.channel === 'nav') {
        const url = String(env.data.url ?? detail?.session.entry_url ?? '/');
        const path = parseUrlPath(url);
        pages.push({ index: pages.length + 1, offsetMs, url, path });
        stream.push({
          id: `nav-${i}`,
          offsetMs,
          category: 'page',
          label: `Go to ${path}`,
          detail: url,
        });
      } else if (env.channel === 'console') {
        const kind = String(env.data.kind ?? 'console');
        const level = String(env.data.level ?? 'log');
        const message = String(env.data.message ?? '');
        const stack = String(env.data.stack ?? '');
        consoleLogs.push({ ts: env.ts, offsetMs, kind, level, message, stack });
        if (level === 'error' || kind !== 'console') {
          errorOffsets.push(offsetMs);
          stream.push({
            id: `con-${i}`,
            offsetMs,
            category: 'error',
            label: kind !== 'console' ? `JS Exception: ${message.slice(0, 72)}` : `Console error: ${message.slice(0, 72)}`,
          });
        }
      } else if (env.channel === 'network') {
        const status = Number(env.data.status ?? 0);
        const method = String(env.data.method ?? 'GET');
        const url = String(env.data.url ?? '');
        const durationMs = Math.max(0, Number(env.data.duration_ms ?? 0));
        const ttfbMs = typeof env.data.ttfb_ms === 'number' ? Math.max(0, Number(env.data.ttfb_ms)) : undefined;
        const endOffsetMs = Math.min(totalMs, offsetMs + durationMs);
        networkCalls.push({
          id: `net-${i}`,
          ts: env.ts,
          offsetMs,
          endOffsetMs,
          method,
          url,
          status,
          durationMs,
          ttfbMs,
          traceId: typeof env.data.trace_id === 'string' ? env.data.trace_id.toLowerCase() : undefined,
          transport: String(env.data.transport ?? 'fetch'),
          requestHeaders: (env.data.request_headers as Record<string, string>) ?? {},
          responseHeaders: (env.data.response_headers as Record<string, string>) ?? {},
          requestBody: typeof env.data.request_body === 'string' ? env.data.request_body : undefined,
          responseBody: typeof env.data.response_body === 'string' ? env.data.response_body : undefined,
          error: typeof env.data.error === 'string' ? env.data.error : undefined,
        });
        if (status === 0 || status >= 400) {
          errorOffsets.push(offsetMs);
          stream.push({
            id: `net-${i}`,
            offsetMs,
            category: 'error',
            label: `HTTP ${status === 0 ? 'ERR' : status} ${method} ${parseUrlPath(url)}`,
            detail: url,
          });
        }
        if (durationMs >= SLOW_REQUEST_MS) {
          const bodyDelay = ttfbMs !== undefined && durationMs - ttfbMs >= 200;
          stream.push({
            id: `slow-req-${i}`,
            offsetMs,
            category: 'slow_request',
            label: `Slow request: ${method} ${parseUrlPath(url)} (${formatMsCompact(durationMs)})`,
            meta: `HTTP ${status === 0 ? 'ERR' : status} · ${formatOffset(offsetMs)} -> ${formatOffset(endOffsetMs)}${bodyDelay && ttfbMs !== undefined ? ` · TTFB ${formatMsCompact(ttfbMs)}` : ''}`,
            detail: url,
          });
        }
      } else if (env.channel === 'storage') {
        const area = env.data.area === 'sessionStorage' ? 'sessionStorage' : 'localStorage';
        const action = (env.data.action as StorageEventRow['action']) ?? 'set';
        const key = typeof env.data.key === 'string' ? env.data.key : undefined;
        const value = typeof env.data.value === 'string' ? env.data.value : undefined;
        storageEvents.push({
          ts: env.ts,
          offsetMs,
          action,
          area,
          key,
          value,
          entries:
            typeof env.data.entries === 'object' && env.data.entries !== null
              ? (env.data.entries as Record<string, string>)
              : undefined,
        });
        if (action !== 'snapshot') {
          actionOffsets.push(offsetMs);
          stream.push({
            id: `sto-${i}`,
            offsetMs,
            category: 'storage',
            label: `${area}.${action}(${key ?? ''})`,
            detail: value,
          });
        }
      } else if (env.channel === 'friction') {
        const kind = String(env.data.kind ?? 'friction');
        const text = String(env.data.text ?? '').trim();
        const selector = String(env.data.selector ?? '');
        frictionOffsets.push(offsetMs);
        stream.push({
          id: `fric-${i}`,
          offsetMs,
          category: 'friction',
          label: `${problemLabel(kind)}${text ? `: "${text}"` : selector ? ` on ${selector}` : ''}`,
          detail: selector || undefined,
        });
      }
    }

    // Add server-detected loop_session markers into Friction track & stream
    if (detail) {
      for (const p of detail.problems) {
        if (p.kind === 'loop_session') {
          const probOffsetMs = resolveProblemOffsetMs(p, baseTs, totalMs);
          frictionOffsets.push(probOffsetMs);
          stream.push({
            id: `prob-loop-${p.id}`,
            offsetMs: probOffsetMs,
            category: 'friction',
            label: p.summary,
            detail: p.page_path,
          });
        }
      }
    }

    if (pages.length === 0 && detail) {
      pages.push({
        index: 1,
        offsetMs: 0,
        url: detail.session.entry_url || '/',
        path: detail.session.entry_path || '/',
      });
    }

    consoleLogs.sort((a, b) => a.offsetMs - b.offsetMs);
    networkCalls.sort((a, b) => a.offsetMs - b.offsetMs);
    storageEvents.sort((a, b) => a.offsetMs - b.offsetMs);

    const slowRequests = networkCalls.filter((req) => req.durationMs >= SLOW_REQUEST_MS);
    const slowRenders = detectSlowRenders(networkCalls, domMutationOffsets);
    const renderBlockByRequestId = new Map<string, SlowRenderEvent>();
    for (const sr of slowRenders) {
      for (const reqId of sr.requestIds) {
        renderBlockByRequestId.set(reqId, sr);
      }
      const targetLabel =
        sr.requestCount > 1
          ? `${sr.requestCount} requests (${sr.bottleneck.method} ${parseUrlPath(sr.bottleneck.url)})`
          : `${sr.bottleneck.method} ${parseUrlPath(sr.bottleneck.url)}`;
      stream.push({
        id: sr.id,
        offsetMs: sr.offsetMs,
        category: 'slow_render',
        label: `Slow render: ${formatMsCompact(sr.totalMs)} waiting for ${targetLabel}`,
        meta: `Wait ${formatMsCompact(sr.waitMs)} · DOM +${formatMsCompact(sr.renderDelayMs)} · ${formatOffset(sr.offsetMs)} -> ${formatOffset(sr.renderDoneMs)}`,
        detail: sr.bottleneck.url,
      });
    }

    const toSpan = (startMs: number, endMs: number) => {
      const leftPct = Math.max(0, Math.min(100, (startMs / totalMs) * 100));
      const rightPct = Math.max(leftPct, Math.min(100, (endMs / totalMs) * 100));
      return { leftPct, widthPct: Math.max(0.6, rightPct - leftPct) };
    };
    const slowSpans: SlowTimelineSpan[] = [
      ...slowRequests.map((req) => ({
        id: `span-${req.id}`,
        kind: 'slow_request' as const,
        ...toSpan(req.offsetMs, req.endOffsetMs),
        critical: req.durationMs >= CRITICAL_SLOW_MS,
        label: `Slow request: ${req.method} ${parseUrlPath(req.url)} (${formatMsCompact(req.durationMs)})`,
      })),
      ...slowRenders.map((sr) => ({
        id: `span-${sr.id}`,
        kind: 'slow_render' as const,
        ...toSpan(sr.offsetMs, sr.renderDoneMs),
        critical: sr.totalMs >= CRITICAL_SLOW_MS,
        label: `Slow render: ${formatMsCompact(sr.totalMs)} (wait ${formatMsCompact(sr.waitMs)}, DOM +${formatMsCompact(sr.renderDelayMs)})`,
      })),
    ];

    const bottlenecks = [
      ...slowRequests.map((req) => ({
        id: `bn-${req.id}`,
        kind: 'slow_request' as const,
        offsetMs: req.offsetMs,
        endOffsetMs: req.endOffsetMs,
        durationMs: req.durationMs,
        critical: req.durationMs >= CRITICAL_SLOW_MS,
        title: `Slow Request (${formatMsCompact(req.durationMs)})`,
        summary: `${req.method} ${parseUrlPath(req.url)} -> HTTP ${req.status === 0 ? 'ERR' : req.status}`,
        meta: `${formatOffset(req.offsetMs)} -> ${formatOffset(req.endOffsetMs)}${
          req.ttfbMs !== undefined && req.durationMs - req.ttfbMs >= 200
            ? ` · TTFB ${formatMsCompact(req.ttfbMs)} · body ${formatMsCompact(req.durationMs - req.ttfbMs)}`
            : ''
        }`,
      })),
      ...slowRenders.map((sr) => ({
        id: `bn-${sr.id}`,
        kind: 'slow_render' as const,
        offsetMs: sr.offsetMs,
        endOffsetMs: sr.renderDoneMs,
        durationMs: sr.totalMs,
        critical: sr.totalMs >= CRITICAL_SLOW_MS,
        title: `Slow Render (${formatMsCompact(sr.totalMs)})`,
        summary:
          sr.requestCount > 1
            ? `DOM waited for ${sr.requestCount} requests (last: ${sr.bottleneck.method} ${parseUrlPath(sr.bottleneck.url)})`
            : `DOM waited for ${sr.bottleneck.method} ${parseUrlPath(sr.bottleneck.url)} to finish`,
        meta: `Wait ${formatMsCompact(sr.waitMs)} · DOM +${formatMsCompact(sr.renderDelayMs)} · ${formatOffset(sr.offsetMs)} -> ${formatOffset(sr.renderDoneMs)}`,
      })),
    ].sort((a, b) => a.offsetMs - b.offsetMs || (a.kind === 'slow_request' ? -1 : 1));

    stream.sort((a, b) => a.offsetMs - b.offsetMs);

    // Bucket dense tracks cleanly into percentage positions (0..100) for fast crisp SVG/bar rendering
    const bucketPct = (offsets: number[], bins: number) => {
      const seen = new Set<number>();
      for (const ms of offsets) {
        const pct = Math.max(0, Math.min(100, (ms / totalMs) * 100));
        seen.add(Math.round((pct / 100) * bins));
      }
      return Array.from(seen).map((bin) => (bin / bins) * 100);
    };

    const cursorTrack = (highFreqCursor.length > 0 ? highFreqCursor : rrwebCursorFallback)
      .slice()
      .sort((a, b) => a.t - b.t);

    return {
      baseTs,
      totalMs,
      rrwebEvents,
      cursorTrack,
      consoleLogs,
      networkCalls,
      slowRequests,
      slowRenders,
      renderBlockByRequestId,
      bottlenecks,
      storageEvents,
      pages,
      stream,
      tracks: {
        pages: pages.map((p) => ({
          pct: Math.max(0, Math.min(100, (p.offsetMs / totalMs) * 100)),
          offsetMs: p.offsetMs,
          label: formatOffset(p.offsetMs),
        })),
        actions: bucketPct(actionOffsets, 180),
        cursor: bucketPct(cursorOffsets, 240),
        slow: slowSpans,
        friction: bucketPct(frictionOffsets, 120),
        errors: bucketPct(errorOffsets, 120),
      },
    };
  }, [envelopes, detail]);

  // Mount native rrweb Replayer with full custom controls
  useEffect(() => {
    const root = replayerRootRef.current;
    if (!root || telemetry.rrwebEvents.length < 2) return;

    root.innerHTML = '';
    const replayer = new Replayer(telemetry.rrwebEvents, {
      root,
      speed,
      skipInactive,
      showWarning: false,
      mouseTail: false,
    });

    replayerRef.current = replayer;

    replayer.on('resize', (dim: unknown) => {
      if (typeof dim === 'object' && dim !== null && 'width' in dim && 'height' in dim) {
        const w = Number((dim as { width: number }).width);
        const h = Number((dim as { height: number }).height);
        if (w > 100 && h > 100) {
          setRecordedSize({ width: w, height: h });
        }
      }
    });

    replayer.on('finish', () => {
      setPlaying(false);
      setCurrentOffsetMs(liveOffsetRef.current);
    });

    // Paint playhead, readout, and 60-120fps interpolated cursor directly on the DOM (zero React re-renders).
    const paintCursor = (ms: number) => {
      const sample = sampleCursorAt(telemetry.cursorTrack, ms);
      const cursorEl = cursorElRef.current;
      if (cursorEl) {
        if (!sample.visible) {
          cursorEl.style.opacity = '0';
        } else {
          cursorEl.style.opacity = '1';
          cursorEl.style.transform = `translate3d(${sample.x.toFixed(2)}px, ${sample.y.toFixed(2)}px, 0)`;
        }
      }

      const haloEl = clickHaloRef.current;
      if (haloEl) {
        if (sample.clickProgress === null) {
          haloEl.style.opacity = '0';
        } else {
          const scale = 0.45 + sample.clickProgress * 1.15;
          const opacity = Math.max(0, (1 - sample.clickProgress) * 0.55);
          haloEl.style.opacity = opacity.toFixed(3);
          haloEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
        }
      }

      const canvas = trailCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (sample.visible && sample.trail.length >= 2) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (let i = 1; i < sample.trail.length; i += 1) {
              const prev = sample.trail[i - 1];
              const cur = sample.trail[i];
              ctx.beginPath();
              ctx.strokeStyle = `rgba(21, 94, 239, ${(cur.alpha * 0.45).toFixed(3)})`;
              ctx.lineWidth = 1.5 + cur.alpha * 1.5;
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(cur.x, cur.y);
              ctx.stroke();
            }
          }
        }
      }
    };

    const paintPlayhead = (ms: number) => {
      const clamped = Math.max(0, Math.min(telemetry.totalMs, ms));
      liveOffsetRef.current = clamped;
      const ratio = telemetry.totalMs > 0 ? clamped / telemetry.totalMs : 0;
      const timelineEl = timelineRef.current;
      const headEl = playheadRef.current;
      if (timelineEl && headEl) {
        const px = ratio * timelineEl.clientWidth;
        headEl.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0)`;
      }
      if (timeReadoutRef.current) {
        timeReadoutRef.current.textContent = `${formatOffset(clamped)} / ${formatOffset(telemetry.totalMs)}`;
      }
      paintCursor(clamped);
    };

    // Render initial DOM snapshot immediately at offset 0
    replayer.pause(0);
    setPlaying(false);
    setCurrentOffsetMs(0);
    paintPlayhead(0);

    let rafId = 0;
    let lastReactSyncAt = 0;

    const tick = (nowPerf: number) => {
      try {
        if (!scrubbingRef.current && replayerRef.current) {
          const cur = replayerRef.current.getCurrentTime();
          if (typeof cur === 'number' && !Number.isNaN(cur)) {
            const clamped = Math.max(0, Math.min(telemetry.totalMs, cur));
            paintPlayhead(clamped);
            // Sync React inspector state at ~4Hz so playhead stays butter-smooth while tabs stay current.
            if (nowPerf - lastReactSyncAt >= 250) {
              lastReactSyncAt = nowPerf;
              setCurrentOffsetMs((prev) => (Math.abs(prev - clamped) >= 150 ? clamped : prev));
            }
          }
        }
      } catch {
        // Replayer unavailable during teardown.
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    const timelineResizeObserver = new ResizeObserver(() => {
      paintPlayhead(liveOffsetRef.current);
    });
    if (timelineRef.current) {
      timelineResizeObserver.observe(timelineRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (scrubRafRef.current !== null) {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }
      timelineResizeObserver.disconnect();
      try {
        replayer.pause();
        replayer.destroy();
      } catch {
        // Ignore teardown race.
      }
      replayerRef.current = null;
      root.innerHTML = '';
    };
    // Mount only when recorded event stream changes; speed/skipInactive update via setConfig below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telemetry.rrwebEvents, telemetry.totalMs]);

  useEffect(() => {
    replayerRef.current?.setConfig({ speed, skipInactive });
  }, [speed, skipInactive]);

  const paintPlayheadNow = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(telemetry.totalMs, ms));
      liveOffsetRef.current = clamped;
      const ratio = telemetry.totalMs > 0 ? clamped / telemetry.totalMs : 0;
      if (timelineRef.current && playheadRef.current) {
        const px = ratio * timelineRef.current.clientWidth;
        playheadRef.current.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0)`;
      }
      if (timeReadoutRef.current) {
        timeReadoutRef.current.textContent = `${formatOffset(clamped)} / ${formatOffset(telemetry.totalMs)}`;
      }
      const sample = sampleCursorAt(telemetry.cursorTrack, clamped);
      if (cursorElRef.current) {
        cursorElRef.current.style.opacity = sample.visible ? '1' : '0';
        cursorElRef.current.style.transform = `translate3d(${sample.x.toFixed(2)}px, ${sample.y.toFixed(2)}px, 0)`;
      }
      if (clickHaloRef.current) {
        if (sample.clickProgress === null) {
          clickHaloRef.current.style.opacity = '0';
        } else {
          const scale = 0.45 + sample.clickProgress * 1.15;
          clickHaloRef.current.style.opacity = Math.max(0, (1 - sample.clickProgress) * 0.55).toFixed(3);
          clickHaloRef.current.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
        }
      }
      const canvas = trailCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (sample.visible && sample.trail.length >= 2) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (let i = 1; i < sample.trail.length; i += 1) {
              const prev = sample.trail[i - 1];
              const cur = sample.trail[i];
              ctx.beginPath();
              ctx.strokeStyle = `rgba(21, 94, 239, ${(cur.alpha * 0.45).toFixed(3)})`;
              ctx.lineWidth = 1.5 + cur.alpha * 1.5;
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(cur.x, cur.y);
              ctx.stroke();
            }
          }
        }
      }
    },
    [telemetry.cursorTrack, telemetry.totalMs],
  );

  const seekTo = useCallback(
    (ms: number, autoResume?: boolean) => {
      const clamped = Math.max(0, Math.min(telemetry.totalMs, Math.round(ms)));
      paintPlayheadNow(clamped);
      setCurrentOffsetMs(clamped);
      const rep = replayerRef.current;
      if (!rep) return;
      const shouldPlay = autoResume ?? playing;
      if (shouldPlay) {
        rep.play(clamped);
        setPlaying(true);
      } else {
        rep.pause(clamped);
        setPlaying(false);
      }
    },
    [paintPlayheadNow, playing, telemetry.totalMs],
  );

  const togglePlay = useCallback(() => {
    const rep = replayerRef.current;
    if (!rep) return;
    if (playing) {
      rep.pause();
      setPlaying(false);
      setCurrentOffsetMs(liveOffsetRef.current);
    } else {
      const startAt = liveOffsetRef.current >= telemetry.totalMs - 150 ? 0 : liveOffsetRef.current;
      paintPlayheadNow(startAt);
      setCurrentOffsetMs(startAt);
      rep.play(startAt);
      setPlaying(true);
    }
  }, [paintPlayheadNow, playing, telemetry.totalMs]);

  // Smooth RAF-throttled scrubbing on the 5-track timeline
  const msFromClientX = useCallback(
    (clientX: number) => {
      const el = timelineRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(ratio * telemetry.totalMs);
    },
    [telemetry.totalMs],
  );

  const scheduleScrubSeek = useCallback(
    (ms: number) => {
      paintPlayheadNow(ms);
      pendingScrubMsRef.current = ms;
      if (scrubRafRef.current !== null) return;
      scrubRafRef.current = window.requestAnimationFrame(() => {
        scrubRafRef.current = null;
        const targetMs = pendingScrubMsRef.current;
        if (targetMs === null) return;
        pendingScrubMsRef.current = null;
        replayerRef.current?.pause(targetMs);
        setCurrentOffsetMs(targetMs);
      });
    },
    [paintPlayheadNow],
  );

  const onTimelinePointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    wasPlayingBeforeScrubRef.current = playing;
    scrubbingRef.current = true;
    if (playing) {
      replayerRef.current?.pause();
      setPlaying(false);
    }
    ev.currentTarget.setPointerCapture(ev.pointerId);
    scheduleScrubSeek(msFromClientX(ev.clientX));
  };

  const onTimelinePointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const el = timelineRef.current;
    if (el && hoverGuideRef.current && hoverTimeRef.current) {
      const rect = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      const ms = Math.round((px / Math.max(1, rect.width)) * telemetry.totalMs);
      hoverGuideRef.current.style.opacity = '1';
      hoverGuideRef.current.style.transform = `translate3d(${px.toFixed(1)}px, 0, 0)`;
      hoverTimeRef.current.textContent = formatOffset(ms);
    }
    if (!scrubbingRef.current) return;
    scheduleScrubSeek(msFromClientX(ev.clientX));
  };

  const onTimelinePointerLeave = () => {
    if (hoverGuideRef.current) {
      hoverGuideRef.current.style.opacity = '0';
    }
  };

  const onTimelinePointerUp = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture already released.
    }
    const finalMs = msFromClientX(ev.clientX);
    if (scrubRafRef.current !== null) {
      window.cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = null;
    }
    pendingScrubMsRef.current = null;
    seekTo(finalMs, wasPlayingBeforeScrubRef.current);
  };

  // Current active page based on currentOffsetMs
  const currentPageIndex = useMemo(() => {
    let idx = 0;
    for (let i = 0; i < telemetry.pages.length; i += 1) {
      if (telemetry.pages[i].offsetMs <= currentOffsetMs + 250) {
        idx = i;
      }
    }
    return idx;
  }, [telemetry.pages, currentOffsetMs]);

  const currentPage = telemetry.pages[currentPageIndex] ?? telemetry.pages[0];

  // Fit scale for the rrweb iframe canvas inside the viewport stage
  const fitScale = useMemo(() => {
    const sx = stageSize.width / Math.max(1, recordedSize.width);
    const sy = stageSize.height / Math.max(1, recordedSize.height);
    return Math.min(1, sx, sy);
  }, [stageSize, recordedSize]);

  const appliedScale = Math.max(0.15, fitScale * (zoomPct / 100));
  const scaledWidth = Math.round(recordedSize.width * appliedScale);
  const scaledHeight = Math.round(recordedSize.height * appliedScale);

  // Small lookahead compensates for 4Hz React sync while playing; stay exact when paused/seeking.
  const syncToleranceMs = playing ? 150 : 1;

  // Storage snapshot reconstructed at currentOffsetMs
  const storageSnapshotAtTime = useMemo(() => {
    const local: Record<string, string> = {};
    const session: Record<string, string> = {};

    for (const ev of telemetry.storageEvents) {
      if (ev.offsetMs > currentOffsetMs + syncToleranceMs) break;
      const target = ev.area === 'localStorage' ? local : session;
      if (ev.action === 'snapshot' && ev.entries) {
        for (const k of Object.keys(target)) delete target[k];
        Object.assign(target, ev.entries);
      } else if (ev.action === 'set' && ev.key !== undefined) {
        target[ev.key] = ev.value ?? '';
      } else if (ev.action === 'remove' && ev.key !== undefined) {
        delete target[ev.key];
      } else if (ev.action === 'clear') {
        for (const k of Object.keys(target)) delete target[k];
      }
    }
    return { local, session };
  }, [telemetry.storageEvents, currentOffsetMs, syncToleranceMs]);

  const syncedProblems = useMemo(() => {
    if (!detail) return [];
    return detail.problems
      .map((problem) => ({
        problem,
        offsetMs: resolveProblemOffsetMs(problem, telemetry.baseTs, telemetry.totalMs),
      }))
      .sort((a, b) => a.offsetMs - b.offsetMs || a.problem.id - b.problem.id);
  }, [detail, telemetry.baseTs, telemetry.totalMs]);

  const storageMutations = useMemo(
    () => telemetry.storageEvents.filter((e) => e.action !== 'snapshot'),
    [telemetry.storageEvents],
  );

  const eventCounts = useMemo(() => {
    const counts: Record<EventCategory, number> = {
      all: telemetry.stream.length,
      page: 0,
      click: 0,
      input: 0,
      scroll: 0,
      storage: 0,
      slow_request: 0,
      slow_render: 0,
      friction: 0,
      error: 0,
    };
    for (const item of telemetry.stream) {
      counts[item.category] += 1;
    }
    return counts;
  }, [telemetry.stream]);

  const filteredStream = useMemo(() => {
    if (eventFilter === 'all') return telemetry.stream;
    return telemetry.stream.filter((e) => e.category === eventFilter);
  }, [telemetry.stream, eventFilter]);

  const filteredConsole = useMemo(() => {
    if (consoleFilter === 'all') return telemetry.consoleLogs;
    return telemetry.consoleLogs.filter((c) => c.level === consoleFilter);
  }, [telemetry.consoleLogs, consoleFilter]);

  const filteredNetwork = useMemo(() => {
    return telemetry.networkCalls.filter((n) => {
      if (networkOnlyErrors && !(n.status === 0 || n.status >= 400)) return false;
      if (networkOnlySlow && n.durationMs < SLOW_REQUEST_MS) return false;
      return true;
    });
  }, [telemetry.networkCalls, networkOnlyErrors, networkOnlySlow]);

  // Match OpenTelemetry backend traces to frontend network calls (exact trace_id first, then Session UUID + method/route/time).
  const traceMatches = useMemo(() => {
    const byRequestId = new Map<string, { trace: SessionTraceGroup; matchedBy: 'trace_id' | 'session_id' }>();
    const usedTraces = new Set<string>();
    const byTraceId = new Map(sessionTraces.map((t) => [t.trace_id, t]));

    for (const req of telemetry.networkCalls) {
      if (!req.traceId) continue;
      const hit = byTraceId.get(req.traceId);
      if (hit && !usedTraces.has(hit.trace_id)) {
        byRequestId.set(req.id, { trace: hit, matchedBy: 'trace_id' });
        usedTraces.add(hit.trace_id);
      }
    }

    for (const trace of sessionTraces) {
      if (usedTraces.has(trace.trace_id) || !trace.http_method) continue;
      const candidate = telemetry.networkCalls.find((req) => {
        if (byRequestId.has(req.id) || req.method.toUpperCase() !== trace.http_method) return false;
        if (trace.http_route) {
          const reqPath = parseUrlPath(req.url);
          if (reqPath !== trace.http_route && !reqPath.endsWith(trace.http_route)) return false;
        }
        const startAbs = telemetry.baseTs + req.offsetMs;
        const endAbs = telemetry.baseTs + req.endOffsetMs;
        return trace.start_time_ms >= startAbs - 2500 && trace.start_time_ms <= endAbs + 2500;
      });
      if (candidate) {
        byRequestId.set(candidate.id, { trace, matchedBy: 'session_id' });
        usedTraces.add(trace.trace_id);
      }
    }

    const unmatched = sessionTraces.filter((t) => !usedTraces.has(t.trace_id));
    return { byRequestId, unmatched };
  }, [sessionTraces, telemetry.networkCalls, telemetry.baseTs]);

  const activeProblemIdx = useMemo(
    () => findActiveIndex(syncedProblems, currentOffsetMs, syncToleranceMs),
    [syncedProblems, currentOffsetMs, syncToleranceMs],
  );
  const activeBottleneckIdx = useMemo(
    () => findActiveIndex(telemetry.bottlenecks, currentOffsetMs, syncToleranceMs),
    [telemetry.bottlenecks, currentOffsetMs, syncToleranceMs],
  );
  const activeStreamIdx = useMemo(
    () => findActiveIndex(filteredStream, currentOffsetMs, syncToleranceMs),
    [filteredStream, currentOffsetMs, syncToleranceMs],
  );
  const activeConsoleIdx = useMemo(
    () => findActiveIndex(filteredConsole, currentOffsetMs, syncToleranceMs),
    [filteredConsole, currentOffsetMs, syncToleranceMs],
  );
  const activeNetworkIdx = useMemo(
    () => findActiveIndex(filteredNetwork, currentOffsetMs, syncToleranceMs),
    [filteredNetwork, currentOffsetMs, syncToleranceMs],
  );
  const activeStorageIdx = useMemo(
    () => findActiveIndex(storageMutations, currentOffsetMs, syncToleranceMs),
    [storageMutations, currentOffsetMs, syncToleranceMs],
  );

  // Live indicator when the current playhead falls inside a slow render wait or slow in-flight request.
  const activeWait = useMemo(() => {
    const sr = telemetry.slowRenders.find(
      (item) => item.offsetMs <= currentOffsetMs && currentOffsetMs < item.renderDoneMs,
    );
    if (sr) {
      return {
        label: `Waiting render · ${formatMsCompact(currentOffsetMs - sr.offsetMs)} / ${formatMsCompact(sr.totalMs)}`,
        title: `DOM waiting for ${sr.bottleneck.method} ${parseUrlPath(sr.bottleneck.url)} to finish`,
        critical: sr.totalMs >= CRITICAL_SLOW_MS,
      };
    }
    const req = telemetry.slowRequests.find(
      (item) => item.offsetMs <= currentOffsetMs && currentOffsetMs < item.endOffsetMs,
    );
    if (req) {
      return {
        label: `Slow request · ${formatMsCompact(currentOffsetMs - req.offsetMs)} / ${formatMsCompact(req.durationMs)}`,
        title: `${req.method} ${parseUrlPath(req.url)} in flight`,
        critical: req.durationMs >= CRITICAL_SLOW_MS,
      };
    }
    return null;
  }, [telemetry.slowRenders, telemetry.slowRequests, currentOffsetMs]);

  // Keep the active inspector row visible inside the sidebar container while playing without scrolling the page.
  useEffect(() => {
    if (!playing) return;
    const container = sidebarScrollRef.current;
    if (!container || container.scrollHeight <= container.clientHeight) return;
    const activeEl = container.querySelector<HTMLElement>(
      '[role="tabpanel"]:not([hidden]) [data-sync-state="active"]',
    );
    if (!activeEl) return;
    const cRect = container.getBoundingClientRect();
    const eRect = activeEl.getBoundingClientRect();
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    if (eRect.top < cRect.top + 8) {
      container.scrollBy({ top: eRect.top - cRect.top - 12, behavior });
    } else if (eRect.bottom > cRect.bottom - 8) {
      container.scrollBy({ top: eRect.bottom - cRect.bottom + 12, behavior });
    }
  }, [
    playing,
    sidebarTab,
    devToolsTab,
    activeProblemIdx,
    activeBottleneckIdx,
    activeStreamIdx,
    activeConsoleIdx,
    activeNetworkIdx,
    activeStorageIdx,
  ]);

  function handleTabKeyDown(ev: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIdx = index;
    if (ev.key === 'ArrowRight') nextIdx = (index + 1) % SIDEBAR_TABS.length;
    else if (ev.key === 'ArrowLeft') nextIdx = (index - 1 + SIDEBAR_TABS.length) % SIDEBAR_TABS.length;
    else if (ev.key === 'Home') nextIdx = 0;
    else if (ev.key === 'End') nextIdx = SIDEBAR_TABS.length - 1;
    else return;

    ev.preventDefault();
    const nextTab = SIDEBAR_TABS[nextIdx].id;
    setSidebarTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked.
    }
  }

  function handleFullscreen() {
    const el = shellRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  }

  async function handleDeleteSession() {
    if (!detail) return;
    setDeleting(true);
    try {
      await api.deleteSession(detail.session.id);
      navigate('/sessions', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete session.');
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  // Deduplicated dark page badges on the timeline ruler (>= 8% apart so labels never overlap)
  const visiblePageBadges = useMemo(() => {
    return telemetry.tracks.pages
      .reduce<Array<{ pct: number; offsetMs: number; label: string }>>((acc, mark) => {
        const prev = acc[acc.length - 1];
        if (!prev || mark.pct - prev.pct >= 8) {
          acc.push(mark);
        }
        return acc;
      }, [])
      .slice(0, 10);
  }, [telemetry.tracks.pages]);

  const visibleRulerTicks = useMemo(() => {
    return [0, 25, 50, 75, 100].filter(
      (pct) => !visiblePageBadges.some((badge) => Math.abs(badge.pct - pct) < 10),
    );
  }, [visiblePageBadges]);

  if (loading) {
    return (
      <div className="min-h-dvh p-6 max-w-3xl mx-auto">
        <LoadingState label="Streaming Zstd-compressed session replay..." />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="min-h-dvh p-6 max-w-3xl mx-auto space-y-4">
        <Link to="/sessions" className="text-sm font-medium no-underline" style={{ color: 'var(--accent)' }}>
          Back to sessions
        </Link>
        <ErrorState
          title="Could not open session replay"
          message={error ?? 'Session record was not found.'}
          onRetry={loadSession}
        />
      </div>
    );
  }

  const { session, problems } = detail;

  return (
    <div
      ref={shellRef}
      className="min-h-dvh lg:h-dvh flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Compact Session Workbench Header (matching Plerdy reference top bar) */}
      <header
        className="h-14 shrink-0 border-b px-3 sm:px-4 flex items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            to="/sessions"
            aria-label="Back to sessions list"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-md border no-underline shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--ink-primary)',
            }}
          >
            <ChevronLeftIcon />
          </Link>

          <Link
            to="/problems"
            aria-label="Go to Problem Finder"
            className="hidden sm:inline-flex items-center shrink-0"
          >
            <BrandMark />
          </Link>

          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold m-0 truncate font-mono-data">
                Session #{session.id.slice(0, 13)}
              </h1>
              <span
                className="hidden md:inline-block text-xs px-2 py-0.5 rounded-full font-medium"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-muted)',
                }}
              >
                {session.project_name}
              </span>
            </div>
            <p className="text-xs m-0 truncate" style={{ color: 'var(--ink-muted)' }}>
              {formatDuration(telemetry.totalMs)} duration · {telemetry.pages.length} {telemetry.pages.length === 1 ? 'page' : 'pages'} · {session.event_count} events
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleShare}
            className="min-h-11 px-3.5 py-1.5 text-xs font-semibold rounded-md border-0 cursor-pointer inline-flex items-center gap-1.5"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-ink)',
            }}
          >
            <ShareIcon />
            <span>{copiedShare ? 'Copied' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="Toggle fullscreen"
            className="hidden sm:inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border cursor-pointer"
            style={{
              borderColor: 'var(--border-control)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            <FullscreenIcon />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            className="min-h-11 px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer inline-flex items-center gap-1.5"
            style={{
              borderColor: 'var(--border-control)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            <SunMoonIcon dark={theme === 'dark'} />
            <span className="hidden md:inline">{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Full-Height Workbench */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px] pb-16 lg:pb-0">
        {/* LEFT COLUMN: Page Switcher + Replay Canvas + Controls + 5-Lane Timeline */}
        <section
          aria-label="Session replay canvas and timeline"
          className="flex flex-col min-w-0 min-h-0"
          style={{ backgroundColor: 'var(--bg-stage)' }}
        >
          {/* Page selector bar */}
          <div
            className="shrink-0 px-3 sm:px-4 py-2 border-b flex flex-wrap items-center gap-2.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <label htmlFor="page-jump-select" className="sr-only">
              Select page in session
            </label>
            <select
              id="page-jump-select"
              value={currentPageIndex}
              onChange={(e) => {
                const chosen = telemetry.pages[Number(e.target.value)];
                if (chosen) seekTo(chosen.offsetMs, false);
              }}
              className="flex-1 min-w-[200px] min-h-11 px-3 py-1.5 text-sm font-medium truncate"
            >
              {telemetry.pages.map((p, idx) => (
                <option key={`${p.offsetMs}-${idx}`} value={idx}>
                  Page {p.index} · {p.path} ({formatOffset(p.offsetMs)})
                </option>
              ))}
            </select>

            {activeWait && (
              <button
                type="button"
                aria-live="polite"
                title={activeWait.title}
                onClick={() => {
                  setSidebarTab('devtools');
                  setDevToolsTab('network');
                }}
                className="min-h-11 px-3 py-1.5 text-xs font-semibold font-mono-data rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  borderColor: activeWait.critical ? 'var(--status-err)' : 'var(--status-warn)',
                  backgroundColor: activeWait.critical ? 'var(--status-err-soft)' : 'var(--status-warn-soft)',
                  color: activeWait.critical ? 'var(--status-err)' : 'var(--status-warn)',
                }}
              >
                {activeWait.label}
              </button>
            )}

            <Link
              to={`/problems?search=${encodeURIComponent(currentPage?.path ?? '/')}`}
              className="min-h-11 px-3 py-1.5 text-xs font-semibold rounded-md border inline-flex items-center no-underline whitespace-nowrap"
              style={{
                borderColor: 'var(--border-control)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
            >
              Page problems
            </Link>
          </div>

          {/* Centered DOM Replay Stage */}
          <div
            ref={stageRef}
            className="flex-1 min-h-[280px] sm:min-h-[340px] flex items-center justify-center overflow-auto p-3 sm:p-5"
          >
            {telemetry.rrwebEvents.length >= 2 ? (
              <div
                className="relative overflow-hidden rounded-md shrink-0"
                style={{
                  width: `${scaledWidth}px`,
                  height: `${scaledHeight}px`,
                  backgroundColor: '#FFFFFF',
                  boxShadow: 'var(--shadow-stage)',
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: `${recordedSize.width}px`,
                    height: `${recordedSize.height}px`,
                    transform: `scale(${appliedScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <div
                    ref={replayerRootRef}
                    className="rr-player-canvas"
                    style={{
                      width: `${recordedSize.width}px`,
                      height: `${recordedSize.height}px`,
                    }}
                  />

                  {/* Smooth 60-120fps fading cursor trail canvas */}
                  <canvas
                    ref={trailCanvasRef}
                    width={recordedSize.width}
                    height={recordedSize.height}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{ zIndex: 20 }}
                  />

                  {/* Smooth 60-120fps GPU-interpolated pointer cursor + cobalt click ripple */}
                  <div
                    ref={cursorElRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-0 will-change-transform"
                    style={{ opacity: 0, zIndex: 25 }}
                  >
                    <span
                      ref={clickHaloRef}
                      className="block absolute top-0 left-0 w-9 h-9 rounded-full"
                      style={{
                        opacity: 0,
                        backgroundColor: 'rgba(21, 94, 239, 0.35)',
                        border: '2px solid #155EEF',
                      }}
                    />
                    <svg
                      width="20"
                      height="24"
                      viewBox="0 0 20 24"
                      fill="none"
                      style={{
                        display: 'block',
                        marginLeft: '-1px',
                        marginTop: '-1px',
                        filter: 'drop-shadow(0 1px 2px rgba(15, 23, 42, 0.38))',
                      }}
                    >
                      <path
                        d="M2.2 1.8L17.4 13.4L10.4 14.3L13.7 21.1L10.9 22.4L7.6 15.6L2.4 19.6L2.2 1.8Z"
                        fill="#0F172A"
                        stroke="#FFFFFF"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="border rounded-lg p-8 text-center max-w-md space-y-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <p className="text-sm font-semibold m-0">No DOM snapshot frames captured</p>
                <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
                  Events, Console, Network, Storage, and Visitor telemetry remain available in the inspector panel.
                </p>
              </div>
            )}
          </div>

          {/* Studio Playback Transport Bar */}
          <div
            className="shrink-0 px-3 sm:px-4 py-2 border-t flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? 'Pause replay' : 'Play replay'}
                className="min-h-11 min-w-11 rounded-md border-0 cursor-pointer inline-flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-ink)',
                }}
              >
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>

              <button
                type="button"
                onClick={() => seekTo(liveOffsetRef.current - 5000)}
                aria-label="Rewind 5 seconds"
                className="min-h-11 min-w-11 rounded-md border cursor-pointer inline-flex items-center justify-center"
                style={{
                  borderColor: 'var(--border-control)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                <StepBackIcon />
              </button>

              <button
                type="button"
                onClick={() => seekTo(liveOffsetRef.current + 5000)}
                aria-label="Forward 5 seconds"
                className="min-h-11 min-w-11 rounded-md border cursor-pointer inline-flex items-center justify-center"
                style={{
                  borderColor: 'var(--border-control)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                <StepForwardIcon />
              </button>

              <span
                ref={timeReadoutRef}
                className="font-mono-data text-xs font-medium px-1.5"
                style={{ color: 'var(--ink-primary)' }}
              >
                {formatOffset(currentOffsetMs)} / {formatOffset(telemetry.totalMs)}
              </span>

              <div className="hidden sm:flex items-center gap-2 pl-2 border-l" style={{ borderColor: 'var(--border-subtle)' }}>
                <label htmlFor="replay-zoom" className="text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
                  Zoom
                </label>
                <input
                  id="replay-zoom"
                  type="range"
                  min={50}
                  max={150}
                  step={5}
                  value={zoomPct}
                  onChange={(e) => setZoomPct(Number(e.target.value))}
                  className="w-24 accent-[var(--accent)] cursor-pointer"
                />
                <span className="font-mono-data text-xs w-10" style={{ color: 'var(--ink-muted)' }}>
                  {zoomPct}%
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Segmented speed buttons (1x 2x 4x 8x) */}
              <div
                role="group"
                aria-label="Playback speed"
                className="inline-flex border rounded-md overflow-hidden"
                style={{ borderColor: 'var(--border-control)' }}
              >
                {SPEEDS.map((spd) => {
                  const active = speed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSpeed(spd)}
                      className="min-h-11 px-2.5 text-xs font-semibold border-0 cursor-pointer font-mono-data"
                      style={{
                        backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-surface)',
                        color: active ? 'var(--bg-surface)' : 'var(--ink-primary)',
                      }}
                    >
                      {spd}x
                    </button>
                  );
                })}
              </div>

              {/* Skip inactive switch */}
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={skipInactive}
                  aria-label="Skip inactive periods"
                  onClick={() => setSkipInactive((v) => !v)}
                  className="toggle-switch"
                  style={{
                    backgroundColor: skipInactive ? 'var(--accent)' : 'var(--border-control)',
                  }}
                >
                  <span
                    className="toggle-switch-knob"
                    style={{
                      transform: skipInactive ? 'translateX(16px)' : 'translateX(0px)',
                    }}
                  />
                </button>
                <span className="text-xs font-medium" style={{ color: 'var(--ink-primary)' }}>
                  Skip inactive
                </span>
              </div>
            </div>
          </div>

          {/* 5-Lane Interactive Scrubbable Timeline (Pages, Actions, Cursor, Friction, Errors) */}
          <div
            className="shrink-0 px-3 sm:px-4 pt-2.5 pb-3.5 border-t select-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex gap-3">
              {/* Track labels column */}
              <div className="w-14 shrink-0 flex flex-col gap-1.5 pt-7 text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                <div className="h-3.5 flex items-center">Pages</div>
                <div className="h-3.5 flex items-center">Actions</div>
                <div className="h-3.5 flex items-center">Cursor</div>
                <div className="h-3.5 flex items-center">Slow</div>
                <div className="h-3.5 flex items-center">Friction</div>
                <div className="h-3.5 flex items-center">Errors</div>
              </div>

              {/* Scrubbable track canvas */}
              <div
                ref={timelineRef}
                role="slider"
                tabIndex={0}
                aria-label="Session timeline scrubber"
                aria-valuemin={0}
                aria-valuemax={telemetry.totalMs}
                aria-valuenow={Math.round(currentOffsetMs)}
                aria-valuetext={`${formatOffset(currentOffsetMs)} of ${formatOffset(telemetry.totalMs)}`}
                onPointerDown={onTimelinePointerDown}
                onPointerMove={onTimelinePointerMove}
                onPointerUp={onTimelinePointerUp}
                onPointerCancel={onTimelinePointerUp}
                onPointerLeave={onTimelinePointerLeave}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') seekTo(liveOffsetRef.current + 2000);
                  else if (e.key === 'ArrowLeft') seekTo(liveOffsetRef.current - 2000);
                  else if (e.key === ' ') {
                    e.preventDefault();
                    togglePlay();
                  }
                }}
                className="flex-1 min-w-0 relative cursor-pointer touch-none"
              >
                {/* Top time ruler with non-overlapping page-transition badges */}
                <div className="h-7 relative">
                  {visibleRulerTicks.map((pct) => {
                    const edgeAlign =
                      pct === 0
                        ? { left: '0%', transform: 'none' }
                        : pct === 100
                          ? { right: '0%', transform: 'none' }
                          : { left: `${pct}%`, transform: 'translateX(-50%)' };
                    return (
                      <span
                        key={pct}
                        className="absolute top-1 text-[10px] font-mono-data pointer-events-none"
                        style={{
                          ...edgeAlign,
                          color: 'var(--ink-subtle)',
                        }}
                      >
                        {formatOffset((pct / 100) * telemetry.totalMs)}
                      </span>
                    );
                  })}

                  {visiblePageBadges.map((mark, idx) => {
                    const posStyle =
                      mark.pct <= 4
                        ? { left: '0%', transform: 'none' }
                        : mark.pct >= 96
                          ? { right: '0%', transform: 'none' }
                          : { left: `${mark.pct}%`, transform: 'translateX(-50%)' };
                    return (
                      <button
                        key={`${mark.offsetMs}-${idx}`}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => seekTo(mark.offsetMs, false)}
                        className="absolute top-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono-data font-semibold border-0 cursor-pointer"
                        style={{
                          ...posStyle,
                          backgroundColor: 'var(--time-pill-bg)',
                          color: 'var(--time-pill-ink)',
                        }}
                      >
                        {mark.label}
                      </button>
                    );
                  })}
                </div>

                {/* 5 horizontal track bars */}
                <div className="flex flex-col gap-1.5 relative">
                  {/* Pages lane */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.pages.map((m, idx) => (
                      <span
                        key={idx}
                        className="absolute top-0.5 bottom-0.5 w-0.5 rounded-xs"
                        style={{ left: `${m.pct}%`, backgroundColor: 'var(--track-pages)' }}
                      />
                    ))}
                  </div>

                  {/* Actions lane (clicks, input, scroll, storage) */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.actions.map((pct, idx) => (
                      <span
                        key={idx}
                        className="absolute top-0.5 bottom-0.5 w-0.5"
                        style={{ left: `${pct}%`, backgroundColor: 'var(--track-actions)' }}
                      />
                    ))}
                  </div>

                  {/* Cursor density lane */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.cursor.map((pct, idx) => (
                      <span
                        key={idx}
                        className="absolute top-0.5 bottom-0.5 w-0.5"
                        style={{ left: `${pct}%`, backgroundColor: 'var(--track-cursor)' }}
                      />
                    ))}
                  </div>

                  {/* Slow request & request-blocked render span lane */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.slow.map((span) => (
                      <span
                        key={span.id}
                        title={span.label}
                        className={span.kind === 'slow_render' ? 'absolute top-0.5 bottom-0.5 rounded-xs' : 'absolute top-1 bottom-1 rounded-xs'}
                        style={{
                          left: `${span.leftPct}%`,
                          width: `${span.widthPct}%`,
                          backgroundColor: span.critical
                            ? 'var(--status-err)'
                            : span.kind === 'slow_render'
                              ? 'var(--track-friction)'
                              : 'var(--status-warn)',
                          opacity: span.kind === 'slow_render' ? 0.9 : 0.7,
                          borderRight: span.kind === 'slow_render' ? '2px solid var(--ink-primary)' : undefined,
                        }}
                      />
                    ))}
                  </div>

                  {/* Friction lane (rage click, dead click, loops) */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.friction.map((pct, idx) => (
                      <span
                        key={idx}
                        className="absolute top-0.5 bottom-0.5 w-[3px] rounded-xs"
                        style={{ left: `${pct}%`, backgroundColor: 'var(--track-friction)' }}
                      />
                    ))}
                  </div>

                  {/* Errors lane (JS exceptions, console errors, HTTP 4xx/5xx) */}
                  <div className="h-3.5 rounded-[3px] relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                    {telemetry.tracks.errors.map((pct, idx) => (
                      <span
                        key={idx}
                        className="absolute top-0.5 bottom-0.5 w-[3px] rounded-xs"
                        style={{ left: `${pct}%`, backgroundColor: 'var(--track-errors)' }}
                      />
                    ))}
                  </div>
                </div>

                {/* Hover guide line + timestamp tooltip */}
                <div
                  ref={hoverGuideRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-6 bottom-0 left-0 w-px opacity-0 will-change-transform"
                  style={{
                    backgroundColor: 'var(--border-strong)',
                    transition: 'opacity 100ms ease',
                  }}
                >
                  <span
                    ref={hoverTimeRef}
                    className="absolute -top-5 -translate-x-1/2 px-1 py-0.5 rounded text-[10px] font-mono-data whitespace-nowrap border"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-control)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    00:00
                  </span>
                </div>

                {/* 60fps GPU-composited cobalt playhead line & knob */}
                <div
                  ref={playheadRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-5 bottom-0 left-0 w-0.5 -ml-px will-change-transform"
                  style={{
                    backgroundColor: 'var(--accent)',
                  }}
                >
                  <span
                    className="block w-3 h-3 rounded-full -ml-[5px] -mt-1 border-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT INSPECTOR SIDEBAR (Summary | Events | DevTools | Visitor) */}
        <aside
          aria-label="Session inspector sidebar"
          className="border-t lg:border-t-0 lg:border-l flex flex-col min-h-0"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div role="tablist" aria-label="Inspector views" className="inspector-tablist shrink-0">
            {SIDEBAR_TABS.map((tab, idx) => (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`inspector-tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={sidebarTab === tab.id}
                tabIndex={sidebarTab === tab.id ? 0 : -1}
                onClick={() => setSidebarTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="inspector-tab"
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div ref={sidebarScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4">
            {/* TAB 1: SUMMARY */}
            <div role="tabpanel" aria-labelledby="inspector-tab-summary" hidden={sidebarTab !== 'summary'}>
              <div className="space-y-4">
                <div
                  className="border rounded-lg p-4 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold m-0">Session Summary</h2>
                    <ScorePill score={session.friction_score} />
                  </div>
                  <p className="text-xs m-0 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    <strong style={{ color: 'var(--ink-primary)' }}>What happened:</strong>{' '}
                    {telemetry.pages.length} {telemetry.pages.length === 1 ? 'page' : 'pages'} ·{' '}
                    {eventCounts.click} clicks · {telemetry.networkCalls.length} network requests ·{' '}
                    {problems.length} detected {problems.length === 1 ? 'problem' : 'problems'}
                    {telemetry.slowRequests.length > 0 ? ` · ${telemetry.slowRequests.length} slow req` : ''}
                    {telemetry.slowRenders.length > 0 ? ` · ${telemetry.slowRenders.length} slow render` : ''}.
                  </p>
                </div>

                {problems.length === 0 && telemetry.bottlenecks.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <div
                      className="w-8 h-8 mx-auto rounded-full flex items-center justify-center text-sm font-bold"
                      style={{
                        backgroundColor: 'var(--status-ok-soft)',
                        color: 'var(--status-ok)',
                      }}
                    >
                      ✓
                    </div>
                    <p className="text-sm font-semibold m-0">No friction detected</p>
                    <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
                      This session completed without errors, slow requests, rage clicks, dead clicks, or loops.
                    </p>
                  </div>
                ) : problems.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-xs font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--ink-muted)' }}>
                        Detected issues ({syncedProblems.length})
                      </h3>
                      <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                        {activeProblemIdx + 1} / {syncedProblems.length} at {formatOffset(currentOffsetMs)}
                      </span>
                    </div>
                    <ul className="list-none p-0 m-0 space-y-2">
                      {syncedProblems.map(({ problem: p, offsetMs }, idx) => {
                        const severe = p.severity >= 3;
                        const syncState = getSyncState(idx, activeProblemIdx);
                        const isActive = syncState === 'active';
                        return (
                          <li key={p.id}>
                            <button
                              type="button"
                              data-sync-state={syncState}
                              aria-current={isActive ? 'time' : undefined}
                              onClick={() => seekTo(offsetMs, false)}
                              className={`w-full text-left border rounded-lg p-3 cursor-pointer space-y-1 ${SYNC_ITEM_CLASS}`}
                              style={{
                                backgroundColor: severe ? 'var(--status-err-soft)' : 'var(--status-warn-soft)',
                                borderColor: isActive
                                  ? 'var(--accent)'
                                  : severe
                                    ? 'var(--status-err)'
                                    : 'var(--status-warn)',
                                boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : undefined,
                                color: 'var(--ink-primary)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                                <span style={{ color: severe ? 'var(--status-err)' : 'var(--status-warn)' }}>
                                  {problemLabel(p.kind)}
                                </span>
                                <span
                                  className="font-mono-data px-1.5 py-0.5 rounded"
                                  style={
                                    isActive
                                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }
                                      : undefined
                                  }
                                >
                                  {formatOffset(offsetMs)}
                                </span>
                              </div>
                              <p className="text-xs m-0 break-words">{p.summary}</p>
                              <p className="text-[11px] font-mono-data m-0" style={{ color: 'var(--ink-muted)' }}>
                                {p.page_path}{p.target_selector ? ` · ${p.target_selector}` : ''}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {telemetry.bottlenecks.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-xs font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--ink-muted)' }}>
                        Performance bottlenecks ({telemetry.bottlenecks.length})
                      </h3>
                      <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                        {activeBottleneckIdx + 1} / {telemetry.bottlenecks.length} at {formatOffset(currentOffsetMs)}
                      </span>
                    </div>
                    <ul className="list-none p-0 m-0 space-y-2">
                      {telemetry.bottlenecks.map((item, idx) => {
                        const syncState = getSyncState(idx, activeBottleneckIdx);
                        const isActive = syncState === 'active';
                        const inFlight = item.offsetMs <= currentOffsetMs && currentOffsetMs < item.endOffsetMs;
                        const accentColor = item.critical ? 'var(--status-err)' : 'var(--status-warn)';
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              data-sync-state={syncState}
                              aria-current={isActive ? 'time' : undefined}
                              onClick={() => seekTo(item.offsetMs, false)}
                              className={`w-full text-left border rounded-lg p-3 cursor-pointer space-y-1 ${SYNC_ITEM_CLASS}`}
                              style={{
                                backgroundColor: item.critical ? 'var(--status-err-soft)' : 'var(--status-warn-soft)',
                                borderColor: isActive || inFlight ? 'var(--accent)' : accentColor,
                                boxShadow: isActive || inFlight ? 'inset 3px 0 0 var(--accent)' : undefined,
                                color: 'var(--ink-primary)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                                <span className="inline-flex items-center gap-1.5" style={{ color: accentColor }}>
                                  <EventIcon type={item.kind} />
                                  <span>{item.title}</span>
                                </span>
                                <span
                                  className="font-mono-data px-1.5 py-0.5 rounded"
                                  style={
                                    isActive
                                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }
                                      : undefined
                                  }
                                >
                                  {formatOffset(item.offsetMs)}
                                </span>
                              </div>
                              <p className="text-xs m-0 break-words">{item.summary}</p>
                              <p className="text-[11px] font-mono-data m-0" style={{ color: 'var(--ink-muted)' }}>
                                {item.meta}{inFlight ? ' · Waiting now' : ''}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* TAB 2: EVENTS STREAM (matching Screenshot 3) */}
            <div role="tabpanel" aria-labelledby="inspector-tab-events" hidden={sidebarTab !== 'events'}>
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-sm font-bold m-0">Event stream ({telemetry.stream.length})</h2>
                    <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                      {activeStreamIdx + 1} / {filteredStream.length} at {formatOffset(currentOffsetMs)}
                    </span>
                  </div>
                  <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
                    Click any event to jump playback directly to that timestamp.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'page', label: 'Pages' },
                      { id: 'click', label: 'Clicks' },
                      { id: 'input', label: 'Input' },
                      { id: 'scroll', label: 'Scroll' },
                      { id: 'storage', label: 'Storage' },
                      { id: 'slow_request', label: 'Slow req' },
                      { id: 'slow_render', label: 'Slow render' },
                      { id: 'friction', label: 'Friction' },
                      { id: 'error', label: 'Errors' },
                    ] as Array<{ id: EventCategory; label: string }>
                  ).map((chip) => {
                    const count = eventCounts[chip.id];
                    const active = eventFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEventFilter(chip.id)}
                        className="min-h-11 sm:min-h-8 px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                          borderColor: active ? 'var(--accent)' : 'var(--border-control)',
                          color: active ? 'var(--accent-ink)' : count === 0 ? 'var(--ink-subtle)' : 'var(--ink-primary)',
                        }}
                      >
                        {chip.label} {count}
                      </button>
                    );
                  })}
                </div>

                {filteredStream.length === 0 ? (
                  <EmptyState
                    title="No events in this filter"
                    reason="Select another event category or view All events."
                  />
                ) : (
                  <ul className="list-none p-0 m-0 divide-y divide-[var(--border-subtle)]">
                    {filteredStream.map((item, idx) => {
                      const syncState = getSyncState(idx, activeStreamIdx);
                      const isActive = syncState === 'active';
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            data-sync-state={syncState}
                            aria-current={isActive ? 'time' : undefined}
                            onClick={() => seekTo(item.offsetMs, false)}
                            className={`w-full min-h-11 py-2 px-2 text-left bg-transparent border-0 rounded-md cursor-pointer flex items-start gap-2.5 text-xs ${SYNC_ITEM_CLASS}`}
                            style={{
                              backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                              boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : undefined,
                              color: 'var(--ink-primary)',
                            }}
                          >
                            <span
                              className={`font-mono-data w-10 shrink-0 pt-0.5 ${isActive ? 'font-semibold' : ''}`}
                              style={{ color: isActive ? 'var(--accent)' : 'var(--ink-subtle)' }}
                            >
                              {formatOffset(item.offsetMs)}
                            </span>
                            <span className="pt-0.5">
                              <EventIcon type={item.category} />
                            </span>
                            <span className="min-w-0 flex-1 break-words font-medium">
                              {item.label}
                              {item.meta && (
                                <span className="block text-[11px] font-mono-data font-normal mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                                  {item.meta}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* TAB 3: DEVTOOLS (Console | Network | Storage) */}
            <div role="tabpanel" aria-labelledby="inspector-tab-devtools" hidden={sidebarTab !== 'devtools'}>
              <div className="space-y-3">
                <div
                  className="grid grid-cols-3 border rounded-md overflow-hidden"
                  style={{ borderColor: 'var(--border-control)' }}
                >
                  {(
                    [
                      { id: 'console', label: `Console (${telemetry.consoleLogs.length})` },
                      { id: 'network', label: `Network (${telemetry.networkCalls.length})` },
                      { id: 'storage', label: `Storage (${telemetry.storageEvents.length})` },
                    ] as Array<{ id: DevToolsSubTab; label: string }>
                  ).map((sub) => {
                    const active = devToolsTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDevToolsTab(sub.id)}
                        className="min-h-11 px-2 text-xs font-semibold border-0 cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                          color: active ? 'var(--accent-ink)' : 'var(--ink-primary)',
                        }}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>

                {devToolsTab === 'console' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex flex-wrap gap-1.5">
                        {(['all', 'error', 'warn', 'log'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            aria-pressed={consoleFilter === lvl}
                            onClick={() => setConsoleFilter(lvl)}
                            className="min-h-9 px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer capitalize"
                            style={{
                              backgroundColor: consoleFilter === lvl ? 'var(--ink-primary)' : 'var(--bg-surface)',
                              borderColor: 'var(--border-control)',
                              color: consoleFilter === lvl ? 'var(--bg-surface)' : 'var(--ink-primary)',
                            }}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                        {activeConsoleIdx + 1} / {filteredConsole.length} at {formatOffset(currentOffsetMs)}
                      </span>
                    </div>

                    {filteredConsole.length === 0 ? (
                      <EmptyState title="No console logs" reason="No console messages matched this level." />
                    ) : (
                      <ul className="list-none p-0 m-0 space-y-2">
                        {filteredConsole.map((entry, idx) => {
                          const isErr = entry.level === 'error' || entry.kind !== 'console';
                          const isWarn = entry.level === 'warn';
                          const syncState = getSyncState(idx, activeConsoleIdx);
                          const isActive = syncState === 'active';
                          return (
                            <li
                              key={`${entry.ts}-${idx}`}
                              data-sync-state={syncState}
                              aria-current={isActive ? 'time' : undefined}
                              className={`border rounded-md p-2.5 text-xs space-y-1.5 ${SYNC_ITEM_CLASS}`}
                              style={{
                                backgroundColor: isErr
                                  ? 'var(--status-err-soft)'
                                  : isWarn
                                    ? 'var(--status-warn-soft)'
                                    : isActive
                                      ? 'var(--accent-soft)'
                                      : 'var(--bg-subtle)',
                                borderColor: isActive
                                  ? 'var(--accent)'
                                  : isErr
                                    ? 'var(--status-err)'
                                    : isWarn
                                      ? 'var(--status-warn)'
                                      : 'var(--border-subtle)',
                                boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : undefined,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 font-mono-data">
                                <span className="uppercase font-semibold">
                                  {entry.kind !== 'console' ? entry.kind : entry.level}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => seekTo(entry.offsetMs, false)}
                                  className={`min-h-11 sm:min-h-8 px-2 py-0.5 rounded border cursor-pointer font-mono-data ${isActive ? 'font-semibold' : ''}`}
                                  style={syncTimePillStyle(isActive)}
                                >
                                  {formatOffset(entry.offsetMs)}
                                </button>
                              </div>
                              <pre className="m-0 font-mono-data whitespace-pre-wrap break-words text-[11px]">
                                {entry.message}
                              </pre>
                              {entry.stack && (
                                <details>
                                  <summary className="cursor-pointer font-medium">Stack trace</summary>
                                  <pre className="mt-1 mb-0 font-mono-data whitespace-pre-wrap break-words text-[11px]">
                                    {entry.stack}
                                  </pre>
                                </details>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {devToolsTab === 'network' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-x-3 gap-y-1 flex-wrap">
                      <div className="flex items-center gap-3 flex-wrap">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer min-h-10">
                          <input
                            type="checkbox"
                            checked={networkOnlyErrors}
                            onChange={(e) => setNetworkOnlyErrors(e.target.checked)}
                            className="w-4 h-4 accent-[var(--accent)]"
                          />
                          <span>Failed (4xx/5xx/ERR)</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer min-h-10">
                          <input
                            type="checkbox"
                            checked={networkOnlySlow}
                            onChange={(e) => setNetworkOnlySlow(e.target.checked)}
                            className="w-4 h-4 accent-[var(--accent)]"
                          />
                          <span>Slow (&gt;= 1s)</span>
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                          {activeNetworkIdx + 1} / {filteredNetwork.length} at {formatOffset(currentOffsetMs)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void loadTraces()}
                          disabled={tracesLoading}
                          className="min-h-8 px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer"
                          style={{
                            borderColor: 'var(--border-control)',
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--ink-primary)',
                          }}
                        >
                          {tracesLoading ? 'Checking...' : sessionTraces.length > 0 ? `OTel (${sessionTraces.length})` : 'Check OTel'}
                        </button>
                      </div>
                    </div>

                    {tracesError && (
                      <p className="text-xs m-0" style={{ color: 'var(--status-err)' }}>
                        {tracesError}
                      </p>
                    )}

                    {filteredNetwork.length === 0 ? (
                      <EmptyState title="No network calls" reason="No fetch or XHR calls matched this filter." />
                    ) : (
                      <ul className="list-none p-0 m-0 space-y-2">
                        {filteredNetwork.map((req, idx) => {
                          const failed = req.status === 0 || req.status >= 500;
                          const warn = req.status >= 400 && req.status < 500;
                          const isSlow = req.durationMs >= SLOW_REQUEST_MS;
                          const isCriticalSlow = req.durationMs >= CRITICAL_SLOW_MS;
                          const isInFlight = req.offsetMs <= currentOffsetMs && currentOffsetMs < req.endOffsetMs;
                          const renderBlock = telemetry.renderBlockByRequestId.get(req.id);
                          const traceMatch = traceMatches.byRequestId.get(req.id);
                          const color = failed
                            ? 'var(--status-err)'
                            : warn
                              ? 'var(--status-warn)'
                              : 'var(--status-ok)';
                          const slowColor = isCriticalSlow ? 'var(--status-err)' : 'var(--status-warn)';
                          const slowBg = isCriticalSlow ? 'var(--status-err-soft)' : 'var(--status-warn-soft)';
                          const syncState = getSyncState(idx, activeNetworkIdx);
                          const isActive = syncState === 'active';
                          const hasBodyDelay = req.ttfbMs !== undefined && req.durationMs - req.ttfbMs >= 200;

                          return (
                            <li
                              key={req.id}
                              data-sync-state={syncState}
                              aria-current={isActive ? 'time' : undefined}
                              className={`border rounded-md p-2.5 text-xs space-y-1.5 ${SYNC_ITEM_CLASS}`}
                              style={{
                                backgroundColor: isActive ? 'var(--accent-soft)' : isSlow ? slowBg : 'var(--bg-subtle)',
                                borderColor: isActive
                                  ? 'var(--accent)'
                                  : failed || isCriticalSlow
                                    ? 'var(--status-err)'
                                    : isSlow || isInFlight
                                      ? 'var(--status-warn)'
                                      : 'var(--border-subtle)',
                                boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : undefined,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 font-mono-data">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <span
                                    className="px-1.5 py-0.5 rounded border font-semibold text-[11px]"
                                    style={{ color, borderColor: color }}
                                  >
                                    {req.status === 0 ? 'ERR' : req.status}
                                  </span>
                                  <span className="font-semibold">{req.method}</span>
                                  <span
                                    className={isSlow ? 'font-semibold' : ''}
                                    style={{ color: isSlow ? slowColor : 'var(--ink-muted)' }}
                                  >
                                    {formatMsCompact(req.durationMs)}
                                  </span>
                                  {isSlow && (
                                    <span
                                      className="px-1.5 py-0.5 rounded border font-semibold text-[10px]"
                                      style={{ color: slowColor, borderColor: slowColor, backgroundColor: slowBg }}
                                    >
                                      SLOW
                                    </span>
                                  )}
                                  {isInFlight && (
                                    <span
                                      className="px-1.5 py-0.5 rounded border font-semibold text-[10px]"
                                      style={{
                                        color: 'var(--accent)',
                                        borderColor: 'var(--accent)',
                                        backgroundColor: 'var(--bg-surface)',
                                      }}
                                    >
                                      WAIT
                                    </span>
                                  )}
                                  {traceMatch && (
                                    <span
                                      className="px-1.5 py-0.5 rounded border font-semibold text-[10px]"
                                      style={{
                                        color: traceMatch.trace.has_error ? 'var(--status-err)' : 'var(--accent)',
                                        borderColor: traceMatch.trace.has_error ? 'var(--status-err)' : 'var(--accent)',
                                        backgroundColor: 'var(--bg-surface)',
                                      }}
                                    >
                                      TRACE {traceMatch.trace.span_count}sp
                                      {traceMatch.trace.sql_count > 0 ? ` · ${traceMatch.trace.sql_count} SQL` : ''}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => seekTo(req.offsetMs, false)}
                                  className={`min-h-11 sm:min-h-8 px-2 py-0.5 rounded border cursor-pointer font-mono-data shrink-0 ${isActive ? 'font-semibold' : ''}`}
                                  style={syncTimePillStyle(isActive)}
                                >
                                  {formatOffset(req.offsetMs)}
                                </button>
                              </div>

                              <div className="font-mono-data text-[11px] break-all">{req.url}</div>

                              {(hasBodyDelay || renderBlock) && (
                                <div
                                  className="font-mono-data text-[11px] flex flex-wrap gap-x-2 gap-y-0.5"
                                  style={{ color: renderBlock?.totalMs && renderBlock.totalMs >= CRITICAL_SLOW_MS ? 'var(--status-err)' : 'var(--status-warn)' }}
                                >
                                  {hasBodyDelay && req.ttfbMs !== undefined && (
                                    <span>
                                      TTFB {formatMsCompact(req.ttfbMs)} · body {formatMsCompact(req.durationMs - req.ttfbMs)}
                                    </span>
                                  )}
                                  {renderBlock && (
                                    <span>
                                      Blocked render {formatMsCompact(renderBlock.totalMs)} (wait {formatMsCompact(renderBlock.waitMs)}, DOM +{formatMsCompact(renderBlock.renderDelayMs)})
                                    </span>
                                  )}
                                </div>
                              )}

                              <details>
                                <summary className="cursor-pointer font-medium">
                                  Headers &amp; payloads ({req.transport})
                                </summary>
                                <div className="mt-2 space-y-2 font-mono-data text-[11px]">
                                  {req.error && <div style={{ color: 'var(--status-err)' }}>Error: {req.error}</div>}
                                  <div>
                                    <strong>Request headers</strong>
                                    <pre className="m-0 mt-1 p-2 rounded border overflow-x-auto" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                                      {JSON.stringify(req.requestHeaders, null, 2)}
                                    </pre>
                                  </div>
                                  {req.requestBody && (
                                    <div>
                                      <strong>Request payload</strong>
                                      <pre className="m-0 mt-1 p-2 rounded border overflow-x-auto whitespace-pre-wrap break-words" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                                        {req.requestBody}
                                      </pre>
                                    </div>
                                  )}
                                  <div>
                                    <strong>Response headers</strong>
                                    <pre className="m-0 mt-1 p-2 rounded border overflow-x-auto" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                                      {JSON.stringify(req.responseHeaders, null, 2)}
                                    </pre>
                                  </div>
                                  {req.responseBody && (
                                    <div>
                                      <strong>Response payload</strong>
                                      <pre className="m-0 mt-1 p-2 rounded border overflow-x-auto whitespace-pre-wrap break-words" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                                        {req.responseBody}
                                      </pre>
                                    </div>
                                  )}
                                </div>
                              </details>

                              {traceMatch ? (
                                <details>
                                  <summary className="cursor-pointer font-medium" style={{ color: traceMatch.trace.has_error ? 'var(--status-err)' : 'var(--accent)' }}>
                                    Backend trace · {formatMsCompact(traceMatch.trace.duration_ms)} ({traceMatch.trace.span_count} spans
                                    {traceMatch.trace.sql_count > 0 ? `, ${traceMatch.trace.sql_count} SQL` : ''}
                                    {traceMatch.trace.event_count > 0 ? `, ${traceMatch.trace.event_count} events` : ''})
                                  </summary>
                                  <TraceWaterfall trace={traceMatch.trace} matchedBy={traceMatch.matchedBy} />
                                </details>
                              ) : tracesLoaded && (req.method !== 'GET' || sessionTraces.length > 0) ? (
                                <p className="m-0 text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                                  No OpenTelemetry trace found for this request.
                                </p>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {traceMatches.unmatched.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <h3 className="text-xs font-bold m-0">
                          Other backend traces linked by Session UUID ({traceMatches.unmatched.length})
                        </h3>
                        <ul className="list-none p-0 m-0 space-y-2">
                          {traceMatches.unmatched.map((tr) => (
                            <li
                              key={tr.trace_id}
                              className="border rounded-md p-2 text-xs"
                              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                            >
                              <details>
                                <summary className="cursor-pointer font-medium font-mono-data text-[11px]">
                                  {tr.root_name || tr.service_name} · {formatMsCompact(tr.duration_ms)} ({tr.span_count} spans)
                                </summary>
                                <TraceWaterfall trace={tr} matchedBy="session_id" />
                              </details>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {devToolsTab === 'storage' && (
                  <div className="space-y-3">
                    <p className="text-xs m-0 font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                      Snapshot at {formatOffset(currentOffsetMs)}
                    </p>
                    {(
                      [
                        { label: 'localStorage', data: storageSnapshotAtTime.local },
                        { label: 'sessionStorage', data: storageSnapshotAtTime.session },
                      ] as const
                    ).map((store) => {
                      const keys = Object.keys(store.data);
                      return (
                        <div key={store.label} className="space-y-1.5">
                          <h3 className="text-xs font-bold m-0 font-mono-data">
                            {store.label} ({keys.length})
                          </h3>
                          {keys.length === 0 ? (
                            <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>Empty</p>
                          ) : (
                            <div className="border rounded-md overflow-hidden" style={{ borderColor: 'var(--border-subtle)' }}>
                              <table className="w-full text-[11px] border-collapse font-mono-data">
                                <tbody>
                                  {keys.map((k) => (
                                    <tr key={k} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                                      <th scope="row" className="p-2 text-left font-medium align-top break-all" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                                        {k}
                                      </th>
                                      <td className="p-2 align-top break-all">{store.data[k]}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-xs font-bold m-0">Runtime mutations ({storageMutations.length})</h3>
                        {storageMutations.length > 0 && (
                          <span className="text-[11px] font-mono-data" style={{ color: 'var(--ink-subtle)' }}>
                            {activeStorageIdx + 1} / {storageMutations.length} at {formatOffset(currentOffsetMs)}
                          </span>
                        )}
                      </div>
                      {storageMutations.length === 0 ? (
                        <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>No mutations recorded.</p>
                      ) : (
                        <ul className="list-none p-0 m-0 space-y-1.5 font-mono-data text-[11px]">
                          {storageMutations.map((ev, idx) => {
                            const syncState = getSyncState(idx, activeStorageIdx);
                            const isActive = syncState === 'active';
                            return (
                              <li
                                key={`${ev.ts}-${idx}`}
                                data-sync-state={syncState}
                                aria-current={isActive ? 'time' : undefined}
                                className={`border rounded-md p-2 flex items-center justify-between gap-2 ${SYNC_ITEM_CLASS}`}
                                style={{
                                  backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                                  borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                                  boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : undefined,
                                }}
                              >
                                <span className="break-all">
                                  {ev.area}.{ev.action}({ev.key ?? ''}{ev.value !== undefined ? ` = ${ev.value}` : ''})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => seekTo(ev.offsetMs, false)}
                                  className={`min-h-11 sm:min-h-8 px-2 py-0.5 rounded border cursor-pointer shrink-0 ${isActive ? 'font-semibold' : ''}`}
                                  style={syncTimePillStyle(isActive)}
                                >
                                  {formatOffset(ev.offsetMs)}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* TAB 4: VISITOR / SESSION INFO (matching Screenshot 1) */}
            <div role="tabpanel" aria-labelledby="inspector-tab-visitor" hidden={sidebarTab !== 'visitor'}>
              <div className="space-y-5">
                <div className="space-y-3">
                  <h2 className="text-sm font-bold m-0">Session info</h2>
                  <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-y-2.5 gap-x-3 text-xs">
                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Session UUID</dt>
                    <dd className="m-0 flex items-start justify-between gap-2 min-w-0">
                      <span className="font-mono-data break-all">{session.id}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(session.id).then(() => {
                            setCopiedUuid(true);
                            window.setTimeout(() => setCopiedUuid(false), 1800);
                          });
                        }}
                        className="shrink-0 min-h-7 px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer"
                        style={{
                          borderColor: 'var(--border-control)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        {copiedUuid ? 'Copied' : 'Copy'}
                      </button>
                    </dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>User ID</dt>
                    <dd className="m-0 font-mono-data break-all">
                      {session.external_user_id || session.id}
                    </dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Email</dt>
                    <dd className="m-0 break-all">{session.user_email || 'Anonymous'}</dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Started</dt>
                    <dd className="m-0 font-mono-data">
                      {new Date(session.started_at).toLocaleString()}
                    </dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Viewport</dt>
                    <dd className="m-0 font-mono-data">
                      {session.viewport_width > 0
                        ? `${session.viewport_width} × ${session.viewport_height}`
                        : `${recordedSize.width} × ${recordedSize.height}`}
                    </dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>OS / Browser</dt>
                    <dd className="m-0">{parseOsBrowser(session.user_agent)}</dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Project</dt>
                    <dd className="m-0">{session.project_name}</dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Entry URL</dt>
                    <dd className="m-0 font-mono-data break-all">{session.entry_url || session.entry_path}</dd>

                    <dt className="font-semibold" style={{ color: 'var(--ink-muted)' }}>Blob (Zstd)</dt>
                    <dd className="m-0 font-mono-data">
                      {formatBytes(session.blob_bytes)} ({session.event_count} events)
                    </dd>
                  </dl>
                </div>

                {canWrite && (
                  <div className="pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <button
                      type="button"
                      onClick={() => setDeleteOpen(true)}
                      className="w-full min-h-11 px-4 py-2 text-xs font-semibold rounded-md border cursor-pointer"
                      style={{
                        borderColor: 'var(--status-err)',
                        backgroundColor: 'var(--status-err-soft)',
                        color: 'var(--status-err)',
                      }}
                    >
                      Delete session recording
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile bottom nav kept accessible when inspecting replay on narrow phones */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t grid grid-cols-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {[
          { to: '/problems', label: 'Problems' },
          { to: '/sessions', label: 'Sessions' },
          { to: '/projects', label: 'Projects' },
          { to: '/docs', label: 'Docs' },
          { to: '/team', label: 'Team' },
        ].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="min-h-12 flex items-center justify-center text-xs font-semibold no-underline"
            style={{ color: item.to === '/sessions' ? 'var(--accent)' : 'var(--ink-muted)' }}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete session recording?"
        description={`Session ${session.id.slice(0, 8)} and its ${formatBytes(session.blob_bytes)} Zstd replay blob will be permanently deleted.`}
        confirmLabel="Delete session"
        busy={deleting}
        onConfirm={handleDeleteSession}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}
