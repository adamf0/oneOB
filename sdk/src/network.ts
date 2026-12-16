import type { EmitFn } from './types';

const SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-project-key',
  'x-csrf-token',
  'x-xsrf-token',
]);

function sanitizeHeaders(entries: Iterable<[string, string]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    const lower = k.toLowerCase();
    out[lower] = SENSITIVE_HEADERS.has(lower) ? '[REDACTED]' : v.slice(0, 512);
  }
  return out;
}

function headersInitToMap(headers?: HeadersInit): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    return sanitizeHeaders(headers.entries());
  }
  if (Array.isArray(headers)) {
    return sanitizeHeaders(headers);
  }
  return sanitizeHeaders(Object.entries(headers));
}

function parseRawXhrHeaders(raw: string): Record<string, string> {
  const pairs: [string, string][] = [];
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      pairs.push([line.slice(0, idx).trim(), line.slice(idx + 1).trim()]);
    }
  }
  return sanitizeHeaders(pairs);
}

function isTextualContentType(ct: string | null): boolean {
  if (!ct) return true;
  const lower = ct.toLowerCase();
  return (
    lower.includes('json') ||
    lower.includes('text/') ||
    lower.includes('xml') ||
    lower.includes('x-www-form-urlencoded') ||
    lower.includes('graphql')
  );
}

function stringifyBody(body: unknown, maxBytes: number): string | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return body.slice(0, maxBytes);
  if (body instanceof URLSearchParams) return body.toString().slice(0, maxBytes);
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const parts: string[] = [];
    body.forEach((val, key) => {
      parts.push(`${key}=${typeof val === 'string' ? val.slice(0, 128) : '[File]'}`);
    });
    return parts.join('&').slice(0, maxBytes);
  }
  return '[Binary payload]';
}

function shouldSkipUrl(url: string, ingestEndpoint: string): boolean {
  if (!url) return false;
  try {
    const target = new URL(url, window.location.href);
    const ingest = new URL(ingestEndpoint, window.location.href);
    return target.origin === ingest.origin && target.pathname === ingest.pathname;
  } catch {
    return url.includes(ingestEndpoint);
  }
}

function shouldPropagateHeader(url: string, propagateOrigins: string[]): boolean {
  if (!url) return false;
  try {
    const target = new URL(url, window.location.href);
    if (target.origin === window.location.origin) return true;
    for (const raw of propagateOrigins) {
      const pattern = raw.trim();
      if (!pattern) continue;
      if (pattern === '*' || target.origin === pattern) return true;
      const wild = pattern.match(/^(https?):\/\/\*\.(.+)$/i);
      if (wild && target.protocol.toLowerCase() === `${wild[1].toLowerCase()}:`) {
        const suffix = `.${wild[2].toLowerCase()}`;
        if (target.hostname.toLowerCase().endsWith(suffix)) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

const TRACEPARENT_RE = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/i;

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i += 1) {
      bytes[i] = (Math.random() * 256) | 0;
    }
  }
  // W3C Trace Context forbids all-zero trace-id and parent-id.
  if (bytes.every((b) => b === 0)) {
    bytes[bytesLen - 1] = 1;
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function extractTraceId(traceparent: string | null | undefined): string | undefined {
  if (!traceparent) return undefined;
  const match = traceparent.trim().match(TRACEPARENT_RE);
  return match ? match[1].toLowerCase() : undefined;
}

export interface NetworkOptions {
  ingestEndpoint: string;
  captureBodies: boolean;
  maxBodyBytes: number;
  sessionId?: string;
  sessionHeaderName?: string;
  propagateTraceContext?: boolean;
  propagateOrigins?: string[];
  onActivity?: () => void;
}

export function startNetworkInterceptor(emit: EmitFn, options: NetworkOptions): () => void {
  const origFetch = window.fetch ? window.fetch.bind(window) : undefined;
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;

  if (origFetch) {
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const reqUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (shouldSkipUrl(reqUrl, options.ingestEndpoint)) {
        return origFetch(input, init);
      }

      options.onActivity?.();
      const started = Date.now();
      const method = (
        init?.method ??
        (typeof input === 'object' && 'method' in input ? input.method : 'GET')
      ).toUpperCase();

      const baseHeadersInit =
        init?.headers ?? (typeof input === 'object' && 'headers' in input ? input.headers : undefined);
      let nextInit = init;
      let capturedHeadersInit: HeadersInit | undefined = baseHeadersInit;
      let traceId: string | undefined;
      const canPropagate = shouldPropagateHeader(reqUrl, options.propagateOrigins ?? []);
      if (canPropagate && ((options.sessionId && options.sessionHeaderName) || options.propagateTraceContext)) {
        const merged = new Headers(baseHeadersInit);
        if (options.sessionId && options.sessionHeaderName && !merged.has(options.sessionHeaderName)) {
          merged.set(options.sessionHeaderName, options.sessionId);
        }
        if (options.propagateTraceContext) {
          const existing = extractTraceId(merged.get('traceparent'));
          if (existing) {
            traceId = existing;
          } else if (!merged.has('traceparent')) {
            traceId = randomHex(16);
            merged.set('traceparent', `00-${traceId}-${randomHex(8)}-01`);
          }
        }
        nextInit = { ...init, headers: merged };
        capturedHeadersInit = merged;
      } else if (baseHeadersInit) {
        traceId = extractTraceId(new Headers(baseHeadersInit).get('traceparent'));
      }

      const reqHeaders = headersInitToMap(capturedHeadersInit);
      const reqBody = options.captureBodies
        ? stringifyBody(init?.body, options.maxBodyBytes)
        : undefined;

      try {
        const response = await origFetch(input, nextInit);
        const ttfbMs = Date.now() - started;
        const resHeaders = sanitizeHeaders(response.headers.entries());

        let resBody: string | undefined;
        if (options.captureBodies && isTextualContentType(response.headers.get('content-type'))) {
          try {
            const text = await response.clone().text();
            resBody = text.slice(0, options.maxBodyBytes);
          } catch {
            // Opaque or already consumed stream.
          }
        }
        // Measure total duration after body finishes reading so slow streaming bodies are reflected.
        const durationMs = Date.now() - started;

        emit('network', {
          transport: 'fetch',
          method,
          url: reqUrl,
          page_url: window.location.href,
          status: response.status,
          duration_ms: durationMs,
          ttfb_ms: ttfbMs,
          trace_id: traceId,
          request_headers: reqHeaders,
          response_headers: resHeaders,
          request_body: reqBody,
          response_body: resBody,
        }, started);

        return response;
      } catch (err) {
        emit('network', {
          transport: 'fetch',
          method,
          url: reqUrl,
          page_url: window.location.href,
          status: 0,
          duration_ms: Date.now() - started,
          trace_id: traceId,
          request_headers: reqHeaders,
          request_body: reqBody,
          error: err instanceof Error ? err.message : String(err),
        }, started);
        throw err;
      }
    };
  }

  interface XhrMeta {
    method: string;
    url: string;
    headers: [string, string][];
    started: number;
    skip: boolean;
    traceId?: string;
  }

  const xhrMeta = new WeakMap<XMLHttpRequest, XhrMeta>();

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    const urlStr = typeof url === 'string' ? url : url.toString();
    xhrMeta.set(this, {
      method: method.toUpperCase(),
      url: urlStr,
      headers: [],
      started: 0,
      skip: shouldSkipUrl(urlStr, options.ingestEndpoint),
    });
    return origOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name: string, value: string) {
    const meta = xhrMeta.get(this);
    if (meta && !meta.skip) {
      meta.headers.push([name, value]);
    }
    return origSetHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    const meta = xhrMeta.get(this);
    if (meta && !meta.skip) {
      options.onActivity?.();
      meta.started = Date.now();
      const canPropagate = shouldPropagateHeader(meta.url, options.propagateOrigins ?? []);
      if (canPropagate && options.sessionId && options.sessionHeaderName) {
        const headerLower = options.sessionHeaderName.toLowerCase();
        if (!meta.headers.some(([k]) => k.toLowerCase() === headerLower)) {
          try {
            origSetHeader.call(this, options.sessionHeaderName, options.sessionId);
            meta.headers.push([options.sessionHeaderName, options.sessionId]);
          } catch {
            // Ignore if XHR is not in OPENED state.
          }
        }
      }
      const existingTp = meta.headers.find(([k]) => k.toLowerCase() === 'traceparent')?.[1];
      meta.traceId = extractTraceId(existingTp);
      if (canPropagate && options.propagateTraceContext && !existingTp) {
        const tid = randomHex(16);
        const tp = `00-${tid}-${randomHex(8)}-01`;
        try {
          origSetHeader.call(this, 'traceparent', tp);
          meta.headers.push(['traceparent', tp]);
          meta.traceId = tid;
        } catch {
          // Ignore if XHR is not in OPENED state.
        }
      }
      const reqBody = options.captureBodies
        ? stringifyBody(body, options.maxBodyBytes)
        : undefined;

      let ttfbMs: number | undefined;
      this.addEventListener('readystatechange', () => {
        if (this.readyState === XMLHttpRequest.HEADERS_RECEIVED && ttfbMs === undefined) {
          ttfbMs = Date.now() - meta.started;
        }
      });

      this.addEventListener('loadend', () => {
        const resHeaders = parseRawXhrHeaders(this.getAllResponseHeaders() || '');
        const ct = this.getResponseHeader('content-type');
        let resBody: string | undefined;
        if (options.captureBodies && isTextualContentType(ct)) {
          try {
            if (!this.responseType || this.responseType === 'text') {
              resBody = (this.responseText || '').slice(0, options.maxBodyBytes);
            } else if (this.responseType === 'json' && this.response !== undefined) {
              resBody = JSON.stringify(this.response).slice(0, options.maxBodyBytes);
            }
          } catch {
            // Ignore unreadable responseType.
          }
        }

        emit('network', {
          transport: 'xhr',
          method: meta.method,
          url: meta.url,
          page_url: window.location.href,
          status: this.status,
          duration_ms: Date.now() - meta.started,
          ttfb_ms: ttfbMs,
          trace_id: meta.traceId,
          request_headers: sanitizeHeaders(meta.headers),
          response_headers: resHeaders,
          request_body: reqBody,
          response_body: resBody,
        }, meta.started);
      });
    }

    return origSend.call(this, body);
  };

  return () => {
    if (origFetch) {
      window.fetch = origFetch;
    }
    XMLHttpRequest.prototype.open = origOpen;
    XMLHttpRequest.prototype.send = origSend;
    XMLHttpRequest.prototype.setRequestHeader = origSetHeader;
  };
}
