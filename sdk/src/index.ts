import { startConsoleInterceptor } from './console';
import { startFrictionAndNavTracker } from './friction';
import { startNetworkInterceptor } from './network';
import { startDomRecorder } from './recorder';
import { startStorageInterceptor } from './storage';
import { ReplayTransport } from './transport';
import type { EmitFn, ReplayConfig } from './types';

export type { ReplayConfig, TelemetryChannel, TelemetryEvent } from './types';

const SESSION_META_KEY = '__sr_session_meta__';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_SESSION_HEADER = 'X-Session-Replay-Id';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface ActiveSession {
  sessionId: string;
  transport: ReplayTransport;
  cleanups: Array<() => void>;
}

let active: ActiveSession | null = null;

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getOrCreateSession(projectKey: string, explicitId?: string): { id: string; startedAt: number } {
  const now = Date.now();
  const preferredId = explicitId?.trim();
  const validPreferred = preferredId && UUID_RE.test(preferredId) ? preferredId : undefined;
  try {
    const raw = window.sessionStorage.getItem(SESSION_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { id?: string; startedAt?: number; lastAt?: number; pk?: string };
      if (
        parsed.id &&
        UUID_RE.test(parsed.id) &&
        (!validPreferred || parsed.id === validPreferred) &&
        parsed.startedAt &&
        parsed.pk === projectKey &&
        now - (parsed.lastAt ?? parsed.startedAt) < SESSION_TIMEOUT_MS
      ) {
        window.sessionStorage.setItem(
          SESSION_META_KEY,
          JSON.stringify({ ...parsed, lastAt: now }),
        );
        return { id: parsed.id, startedAt: parsed.startedAt };
      }
    }
  } catch {
    // Fall back to in-memory session id if storage is blocked.
  }

  const created = { id: validPreferred ?? generateUuid(), startedAt: now, lastAt: now, pk: projectKey };
  try {
    window.sessionStorage.setItem(SESSION_META_KEY, JSON.stringify(created));
  } catch {
    // Ignore storage quota / privacy block.
  }
  return { id: created.id, startedAt: created.startedAt };
}

export function initReplay(config: ReplayConfig): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return '';
  }
  if (!config.projectKey || !config.endpoint) {
    throw new Error('SessionReplay requires projectKey and endpoint');
  }

  if (active) {
    stopReplay();
  }

  const session = getOrCreateSession(config.projectKey, config.sessionId);
  const transport = new ReplayTransport(config, session.id, session.startedAt);
  const emit: EmitFn = (channel, data, ts = Date.now()) => {
    transport.enqueue({ channel, ts, data });
  };

  const cleanups: Array<() => void> = [];

  if (config.captureStorage !== false) {
    cleanups.push(startStorageInterceptor(emit));
  }

  let frictionHandle: { stop: () => void; notifyNetworkActivity: () => void } | null = null;
  if (config.captureFriction !== false) {
    frictionHandle = startFrictionAndNavTracker(emit);
    cleanups.push(() => frictionHandle?.stop());
  }

  if (config.captureConsole !== false) {
    cleanups.push(startConsoleInterceptor(emit));
  }

  if (config.captureNetwork !== false) {
    const headerName =
      config.propagateSessionHeader === false
        ? undefined
        : config.sessionHeaderName?.trim() || DEFAULT_SESSION_HEADER;
    cleanups.push(
      startNetworkInterceptor(emit, {
        ingestEndpoint: config.endpoint,
        captureBodies: config.captureNetworkBodies !== false,
        maxBodyBytes: config.maxBodyBytes ?? 8192,
        sessionId: session.id,
        sessionHeaderName: headerName,
        propagateTraceContext: config.propagateTraceContext !== false,
        propagateOrigins: config.propagateOrigins ?? [],
        onActivity: () => frictionHandle?.notifyNetworkActivity(),
      }),
    );
  }

  cleanups.push(startDomRecorder(config, emit));

  active = {
    sessionId: session.id,
    transport,
    cleanups,
  };

  try {
    config.onSessionReady?.(session.id);
    window.dispatchEvent(new CustomEvent('sessionreplay:ready', { detail: { sessionId: session.id } }));
  } catch {
    // Never abort recording if a listener throws.
  }

  return session.id;
}

export function getSessionId(): string | null {
  return active?.sessionId ?? null;
}

export function identify(userId: string, userEmail?: string): void {
  active?.transport.setIdentity(userId, userEmail);
}

export async function flush(): Promise<void> {
  if (active) {
    await active.transport.flush(false);
  }
}

export function stopReplay(): void {
  if (!active) return;
  for (const cleanup of active.cleanups) {
    try {
      cleanup();
    } catch {
      // Continue remaining cleanups.
    }
  }
  void active.transport.flush(true);
  active.transport.stop();
  active = null;
}

function autoInitFromScriptTag(): void {
  if (typeof document === 'undefined' || active) return;

  const scriptEl =
    (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[data-project-key]');
  if (!scriptEl) return;

  const projectKey = scriptEl.getAttribute('data-project-key')?.trim();
  if (!projectKey) return;

  const explicitEndpoint = scriptEl.getAttribute('data-endpoint')?.trim();
  let endpoint = explicitEndpoint;
  if (!endpoint && scriptEl.src) {
    try {
      endpoint = `${new URL(scriptEl.src, window.location.href).origin}/v1/ingest`;
    } catch {
      endpoint = '/v1/ingest';
    }
  }

  const rawOrigins = scriptEl.getAttribute('data-propagate-origins');
  const propagateOrigins = rawOrigins
    ? rawOrigins.split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;
  const propagateAttr = scriptEl.getAttribute('data-propagate-session-header');
  const propagateTraceAttr = scriptEl.getAttribute('data-propagate-trace-context');

  initReplay({
    projectKey,
    endpoint: endpoint || '/v1/ingest',
    sessionId: scriptEl.getAttribute('data-session-id') ?? undefined,
    userId: scriptEl.getAttribute('data-user-id') ?? undefined,
    userEmail: scriptEl.getAttribute('data-user-email') ?? undefined,
    maskAllInputs: scriptEl.getAttribute('data-mask-inputs') === 'true',
    propagateSessionHeader: propagateAttr === null ? true : propagateAttr !== 'false',
    propagateTraceContext: propagateTraceAttr === null ? true : propagateTraceAttr !== 'false',
    sessionHeaderName: scriptEl.getAttribute('data-session-header') ?? undefined,
    propagateOrigins,
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInitFromScriptTag, { once: true });
  } else {
    autoInitFromScriptTag();
  }
}

export { initReplay as init, stopReplay as stop };

export const SessionReplay = {
  init: initReplay,
  identify,
  getSessionId,
  flush,
  stop: stopReplay,
};

export default SessionReplay;
