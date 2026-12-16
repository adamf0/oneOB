import type { IngestEnvelope, ReplayConfig, TelemetryEvent } from './types';

async function gzipEncode(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function appendPkQuery(endpoint: string, projectKey: string): string {
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${sep}pk=${encodeURIComponent(projectKey)}`;
}

export class ReplayTransport {
  private queue: TelemetryEvent[] = [];
  private timer: number | null = null;
  private flushing = false;
  private stopped = false;
  private userId?: string;
  private userEmail?: string;

  constructor(
    private readonly config: ReplayConfig,
    private readonly sessionId: string,
    private readonly startedAt: number,
  ) {
    this.userId = config.userId;
    this.userEmail = config.userEmail;

    const interval = config.flushIntervalMs ?? 4000;
    this.timer = window.setInterval(() => {
      void this.flush(false);
    }, interval);

    window.addEventListener('pagehide', this.onUnload);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public setIdentity(userId?: string, userEmail?: string): void {
    this.userId = userId;
    this.userEmail = userEmail;
  }

  public enqueue(event: TelemetryEvent): void {
    if (this.stopped) return;
    this.queue.push(event);
    const maxBatch = this.config.maxBatchSize ?? 40;
    if (this.queue.length >= maxBatch) {
      void this.flush(false);
    }
  }

  public async flush(useBeacon = false): Promise<void> {
    if (this.queue.length === 0) return;
    if (this.flushing && !useBeacon) return;

    const batch = this.queue.splice(0, this.queue.length);
    const envelope: IngestEnvelope = {
      session_id: this.sessionId,
      user_id: this.userId,
      user_email: this.userEmail,
      url: window.location.href,
      user_agent: navigator.userAgent,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      started_at: this.startedAt,
      events: batch,
    };

    const jsonText = JSON.stringify(envelope);

    if (useBeacon && typeof navigator.sendBeacon === 'function') {
      const beaconUrl = appendPkQuery(this.config.endpoint, this.config.projectKey);
      const sent = navigator.sendBeacon(
        beaconUrl,
        new Blob([jsonText], { type: 'text/plain;charset=UTF-8' }),
      );
      if (sent) return;
    }

    this.flushing = true;
    try {
      const gzipped = await gzipEncode(jsonText);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Project-Key': this.config.projectKey,
      };
      let body: BodyInit = jsonText;
      let byteLength = jsonText.length;

      if (gzipped) {
        headers['Content-Encoding'] = 'gzip';
        body = new Blob([gzipped.buffer as ArrayBuffer], { type: 'application/json' });
        byteLength = gzipped.byteLength;
      }

      const res = await window.fetch(this.config.endpoint, {
        method: 'POST',
        headers,
        body,
        keepalive: byteLength < 60_000,
        mode: 'cors',
      });

      // Re-queue once on transient 5xx so brief outages do not drop replay chunks.
      if (res.status >= 500 && this.queue.length < 300) {
        this.queue.unshift(...batch);
      }
    } catch {
      if (this.queue.length < 300) {
        this.queue.unshift(...batch);
      }
    } finally {
      this.flushing = false;
    }
  }

  public stop(): void {
    this.stopped = true;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    window.removeEventListener('pagehide', this.onUnload);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onUnload = () => {
    void this.flush(true);
  };

  private onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      void this.flush(true);
    }
  };
}
