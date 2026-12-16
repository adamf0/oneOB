// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startConsoleInterceptor } from './console';
import { startFrictionAndNavTracker } from './friction';
import { getSessionId, initReplay, stopReplay } from './index';
import { startNetworkInterceptor } from './network';
import { startDomRecorder } from './recorder';
import { startStorageInterceptor } from './storage';
import type { TelemetryEvent } from './types';

describe('@replay/sdk telemetry modules', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  it('captures initial storage snapshot, live mutations, and redacts sensitive keys', () => {
    localStorage.setItem('theme', 'warm');
    localStorage.setItem('auth_token', 'super-secret-jwt');

    const events: TelemetryEvent[] = [];
    const stop = startStorageInterceptor((channel, data, ts = Date.now()) => {
      events.push({ channel, data, ts });
    });

    const localSnap = events.find(
      (e) => e.channel === 'storage' && e.data.action === 'snapshot' && e.data.area === 'localStorage',
    );
    expect(localSnap).toBeDefined();
    expect((localSnap?.data.entries as Record<string, string>).theme).toBe('warm');
    expect((localSnap?.data.entries as Record<string, string>).auth_token).toBe('[REDACTED]');

    localStorage.setItem('cart_count', '3');
    localStorage.removeItem('theme');
    stop();

    expect(events.some((e) => e.data.action === 'set' && e.data.key === 'cart_count' && e.data.value === '3')).toBe(true);
    expect(events.some((e) => e.data.action === 'remove' && e.data.key === 'theme')).toBe(true);
  });

  it('detects rage clicks and dead clicks accurately', () => {
    vi.useFakeTimers();
    const btn = document.createElement('button');
    btn.id = 'checkout-submit';
    btn.textContent = 'Complete payment';
    document.body.appendChild(btn);

    const events: TelemetryEvent[] = [];
    const tracker = startFrictionAndNavTracker((channel, data, ts = Date.now()) => {
      events.push({ channel, data, ts });
    });

    // Trigger dead click (single click, no DOM mutation / nav / network within 900ms).
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 40, clientY: 40 }));
    vi.advanceTimersByTime(1000);
    expect(events.some((e) => e.channel === 'friction' && e.data.kind === 'dead_click')).toBe(true);

    // Trigger rage click (3 rapid clicks within 800ms at same point).
    for (let i = 0; i < 3; i += 1) {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 50 }));
      vi.advanceTimersByTime(120);
    }
    tracker.stop();

    const rage = events.find((e) => e.channel === 'friction' && e.data.kind === 'rage_click');
    expect(rage).toBeDefined();
    expect(rage?.data.selector).toBe('#checkout-submit');
  });

  it('intercepts console logs and redacts sensitive network headers while skipping ingest endpoint', async () => {
    const events: TelemetryEvent[] = [];
    const emit = (channel: TelemetryEvent['channel'], data: Record<string, unknown>, ts = Date.now()) => {
      events.push({ channel, data, ts });
    };

    const stopConsole = startConsoleInterceptor(emit);
    console.warn('payment retry warning');
    stopConsole();
    expect(events.some((e) => e.channel === 'console' && e.data.level === 'warn')).toBe(true);

    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: false }), {
        status: 500,
        headers: { 'content-type': 'application/json', 'set-cookie': 'sid=abc' },
      }),
    );
    window.fetch = mockFetch as unknown as typeof window.fetch;

    const stopNet = startNetworkInterceptor(emit, {
      ingestEndpoint: 'http://localhost:8080/v1/ingest',
      captureBodies: true,
      maxBodyBytes: 4096,
    });

    await window.fetch('http://localhost:8080/v1/ingest', { method: 'POST', body: '{}' });
    await window.fetch('http://localhost:3000/api/order', {
      method: 'POST',
      headers: { Authorization: 'Bearer secret123', 'X-Trace': 't1' },
      body: JSON.stringify({ item: 1 }),
    });
    stopNet();

    const netEvents = events.filter((e) => e.channel === 'network');
    expect(netEvents).toHaveLength(1);
    expect(netEvents[0].data.status).toBe(500);
    expect((netEvents[0].data.request_headers as Record<string, string>).authorization).toBe('[REDACTED]');
    expect((netEvents[0].data.request_headers as Record<string, string>)['x-trace']).toBe('t1');
    expect((netEvents[0].data.response_headers as Record<string, string>)['set-cookie']).toBe('[REDACTED]');
  });

  it('measures fetch duration_ms through body completion separately from ttfb_ms', async () => {
    vi.useFakeTimers();
    const events: TelemetryEvent[] = [];
    const emit = (channel: TelemetryEvent['channel'], data: Record<string, unknown>, ts = Date.now()) => {
      events.push({ channel, data, ts });
    };

    const mockFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => {
            const headers = new Headers({ 'content-type': 'application/json' });
            const fakeRes = {
              status: 200,
              headers,
              clone: () => ({
                text: () =>
                  new Promise<string>((resolveBody) => {
                    setTimeout(() => resolveBody('{"rows":10}'), 1200);
                  }),
              }),
            } as unknown as Response;
            resolve(fakeRes);
          }, 150);
        }),
    );
    window.fetch = mockFetch as unknown as typeof window.fetch;

    const stopNet = startNetworkInterceptor(emit, {
      ingestEndpoint: 'http://localhost:8080/v1/ingest',
      captureBodies: true,
      maxBodyBytes: 4096,
    });

    const pending = window.fetch('http://localhost:3000/api/orders');
    await vi.advanceTimersByTimeAsync(150);
    expect(events).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1200);
    await pending;
    stopNet();

    expect(events).toHaveLength(1);
    expect(events[0].data.ttfb_ms).toBe(150);
    expect(events[0].data.duration_ms).toBe(1350);
  });

  it('generates an RFC 4122 UUID session ID and forwards it to same-origin and allowlisted origins only', async () => {
    sessionStorage.clear();
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const seenHeaders: Array<{ url: string; header: string | null }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      seenHeaders.push({ url, header: new Headers(init?.headers).get('X-Session-Replay-Id') });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    window.fetch = mockFetch as unknown as typeof window.fetch;

    let readyEventId: string | null = null;
    let callbackId: string | null = null;
    const onReady = (ev: Event) => {
      readyEventId = (ev as CustomEvent<{ sessionId: string }>).detail.sessionId;
    };
    window.addEventListener('sessionreplay:ready', onReady);

    const sid = initReplay({
      projectKey: 'pk_live_uuid_test',
      endpoint: 'https://replay.example.com/v1/ingest',
      propagateOrigins: ['https://api.myapp.com', 'https://*.internal.myapp.com'],
      onSessionReady: (id) => {
        callbackId = id;
      },
    });
    window.removeEventListener('sessionreplay:ready', onReady);

    expect(sid).toMatch(uuidRe);
    expect(getSessionId()).toBe(sid);
    expect(readyEventId).toBe(sid);
    expect(callbackId).toBe(sid);

    await window.fetch('/api/orders');
    await window.fetch('https://api.myapp.com/v1/checkout');
    await window.fetch('https://billing.internal.myapp.com/pay');
    await window.fetch('https://thirdparty.example.org/pixel');

    stopReplay();
    expect(getSessionId()).toBeNull();

    const byUrl = new Map(seenHeaders.map((item) => [item.url, item.header]));
    expect(byUrl.get('/api/orders')).toBe(sid);
    expect(byUrl.get('https://api.myapp.com/v1/checkout')).toBe(sid);
    expect(byUrl.get('https://billing.internal.myapp.com/pay')).toBe(sid);
    expect(byUrl.get('https://thirdparty.example.org/pixel')).toBeNull();

    // Respects a valid explicit UUID and rejects an invalid string.
    const explicit = '11111111-2222-4333-8444-555555555555';
    expect(
      initReplay({ projectKey: 'pk_live_uuid_test', endpoint: 'https://replay.example.com/v1/ingest', sessionId: explicit }),
    ).toBe(explicit);
    stopReplay();
    sessionStorage.clear();
    const fallback = initReplay({
      projectKey: 'pk_live_uuid_test',
      endpoint: 'https://replay.example.com/v1/ingest',
      sessionId: 'not-a-uuid',
    });
    expect(fallback).toMatch(uuidRe);
    stopReplay();
    sessionStorage.clear();
  });

  it('attaches W3C traceparent and records matching trace_id while preserving caller traceparent', async () => {
    const events: TelemetryEvent[] = [];
    const seen = new Map<string, string | null>();
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      seen.set(url, new Headers(init?.headers).get('traceparent'));
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    window.fetch = mockFetch as unknown as typeof window.fetch;

    const stopNet = startNetworkInterceptor(
      (channel, data, ts = Date.now()) => events.push({ channel, data, ts }),
      {
        ingestEndpoint: 'https://replay.example.com/v1/ingest',
        captureBodies: false,
        maxBodyBytes: 4096,
        propagateTraceContext: true,
        propagateOrigins: ['https://api.myapp.com'],
      },
    );

    const existingTraceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const existingTp = `00-${existingTraceId}-00f067aa0ba902b7-01`;
    await window.fetch('/api/orders', { method: 'POST' });
    await window.fetch('https://api.myapp.com/v1/pay', { headers: { traceparent: existingTp } });
    await window.fetch('https://thirdparty.example.org/hit');
    stopNet();

    const ordersTp = seen.get('/api/orders') ?? '';
    expect(ordersTp).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(seen.get('https://api.myapp.com/v1/pay')).toBe(existingTp);
    expect(seen.get('https://thirdparty.example.org/hit')).toBeNull();

    const netEvents = events.filter((e) => e.channel === 'network');
    expect(netEvents[0].data.trace_id).toBe(ordersTp.split('-')[1]);
    expect(netEvents[1].data.trace_id).toBe(existingTraceId);
    expect(netEvents[2].data.trace_id).toBeUndefined();
  });

  it('records high-frequency cursor trail including trailing move and click coordinates', () => {
    vi.useFakeTimers();
    const events: TelemetryEvent[] = [];
    const stop = startDomRecorder(
      { projectKey: 'pk_live_test', endpoint: 'http://localhost:8080/v1/ingest' },
      (channel, data, ts = Date.now()) => {
        events.push({ channel, data, ts });
      },
    );

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 210 }));
    vi.advanceTimersByTime(20);
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 185, clientY: 240 }));
    vi.advanceTimersByTime(20);
    window.dispatchEvent(new MouseEvent('mousedown', { clientX: 185, clientY: 240 }));
    stop();

    const cursorBatches = events.filter((e) => e.channel === 'cursor');
    expect(cursorBatches.length).toBeGreaterThan(0);
    const allPoints = cursorBatches.flatMap((b) => b.data.points as Array<[number, number, number, number]>);
    expect(allPoints.some(([, x, y, kind]) => x === 185 && y === 240 && kind === 1)).toBe(true);
  });
});
