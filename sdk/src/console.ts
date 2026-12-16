import type { EmitFn } from './types';

type ConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';
const LEVELS: ConsoleLevel[] = ['log', 'info', 'warn', 'error', 'debug'];
const MAX_ARG_CHARS = 1024;

function serializeArg(value: unknown, depth = 0): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value.slice(0, MAX_ARG_CHARS);
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Error) {
    return `${value.name}: ${value.message}${value.stack ? `\n${value.stack}` : ''}`.slice(0, MAX_ARG_CHARS);
  }
  if (depth >= 2) return '[Object]';
  try {
    const seen = new WeakSet<object>();
    const json = JSON.stringify(value, (_k, v) => {
      if (typeof v === 'object' && v !== null) {
        if (seen.has(v)) return '[Circular]';
        seen.add(v);
      }
      return v;
    });
    return (json ?? String(value)).slice(0, MAX_ARG_CHARS);
  } catch {
    return String(value).slice(0, MAX_ARG_CHARS);
  }
}

export function startConsoleInterceptor(emit: EmitFn): () => void {
  const originals = new Map<ConsoleLevel, (...args: unknown[]) => void>();

  for (const level of LEVELS) {
    const orig = console[level];
    if (typeof orig !== 'function') continue;
    originals.set(level, orig.bind(console));

    console[level] = (...args: unknown[]) => {
      try {
        const serialized = args.map((arg) => serializeArg(arg));
        emit('console', {
          kind: 'console',
          level,
          message: serialized.join(' ').slice(0, 2048),
          args: serialized,
          url: window.location.href,
        });
      } catch {
        // Never disrupt host application logging.
      }
      originals.get(level)?.(...args);
    };
  }

  const onError = (event: ErrorEvent) => {
    emit('console', {
      kind: 'exception',
      level: 'error',
      message: event.message || 'Uncaught window error',
      filename: event.filename || '',
      lineno: event.lineno || 0,
      colno: event.colno || 0,
      stack: event.error instanceof Error ? (event.error.stack ?? '').slice(0, 4096) : '',
      url: window.location.href,
    });
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? `${reason.name}: ${reason.message}`
        : serializeArg(reason);
    emit('console', {
      kind: 'unhandledrejection',
      level: 'error',
      message: message.slice(0, 2048),
      stack: reason instanceof Error ? (reason.stack ?? '').slice(0, 4096) : '',
      url: window.location.href,
    });
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  return () => {
    for (const [level, orig] of originals.entries()) {
      console[level] = orig;
    }
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
