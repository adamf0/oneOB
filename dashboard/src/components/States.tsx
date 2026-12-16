import type { ReactNode } from 'react';

export function LoadingState({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border rounded-lg p-10 text-center space-y-1.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <p className="text-sm font-semibold m-0">{label}</p>
      <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
        Loading live telemetry from MariaDB.
      </p>
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border rounded-lg p-5 space-y-3"
      style={{
        backgroundColor: 'var(--status-err-soft)',
        borderColor: 'var(--status-err)',
      }}
    >
      <h2 className="text-sm font-semibold m-0" style={{ color: 'var(--ink-primary)' }}>
        {title}
      </h2>
      <p className="text-sm m-0" style={{ color: 'var(--ink-primary)' }}>
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 px-4 py-2 text-sm font-semibold border rounded-md cursor-pointer"
          style={{
            borderColor: 'var(--status-err)',
            backgroundColor: 'var(--status-err)',
            color: '#FFFFFF',
          }}
        >
          Retry request
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  reason,
  action,
}: {
  title: string;
  reason: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="border rounded-lg p-8 space-y-2.5 text-center flex flex-col items-center"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <h2 className="text-base font-semibold m-0">{title}</h2>
      <p className="text-sm m-0 max-w-md" style={{ color: 'var(--ink-muted)' }}>
        {reason}
      </p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function ScorePill({ score }: { score: number }) {
  const high = score >= 45;
  const medium = score >= 15 && score < 45;
  const bg = high
    ? 'var(--status-err-soft)'
    : medium
      ? 'var(--status-warn-soft)'
      : 'var(--status-ok-soft)';
  const fg = high
    ? 'var(--status-err)'
    : medium
      ? 'var(--status-warn)'
      : 'var(--status-ok)';
  const tier = high ? 'High' : medium ? 'Medium' : 'Healthy';

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border font-mono-data"
      style={{
        backgroundColor: bg,
        color: fg,
        borderColor: fg,
      }}
    >
      <span>{score}</span>
      <span>{tier}</span>
    </span>
  );
}
