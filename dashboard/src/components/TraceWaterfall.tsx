import type { SessionTraceGroup, TraceSpanView } from '../api';

function formatSpanMs(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 1) return `${safe.toFixed(1)}ms`;
  if (safe < 1000) return `${Math.round(safe)}ms`;
  const sec = safe / 1000;
  return `${sec >= 10 ? sec.toFixed(1) : sec.toFixed(2).replace(/\.?0+$/, '')}s`;
}

function buildOrderedSpans(spans: TraceSpanView[]): Array<{ span: TraceSpanView; depth: number }> {
  const byParent = new Map<string | null, TraceSpanView[]>();
  const ids = new Set(spans.map((s) => s.span_id));
  for (const s of spans) {
    const key = s.parent_span_id && ids.has(s.parent_span_id) ? s.parent_span_id : null;
    const list = byParent.get(key) ?? [];
    list.push(s);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.offset_ms - b.offset_ms);
  }

  const ordered: Array<{ span: TraceSpanView; depth: number }> = [];
  const visited = new Set<string>();
  const visit = (parentId: string | null, depth: number) => {
    const children = byParent.get(parentId);
    if (!children) return;
    for (const child of children) {
      if (visited.has(child.span_id)) continue;
      visited.add(child.span_id);
      ordered.push({ span: child, depth: Math.min(4, depth) });
      visit(child.span_id, depth + 1);
    }
  };
  visit(null, 0);
  for (const s of spans) {
    if (!visited.has(s.span_id)) {
      ordered.push({ span: s, depth: 0 });
    }
  }
  return ordered;
}

export function TraceWaterfall({
  trace,
  matchedBy,
}: {
  trace: SessionTraceGroup;
  matchedBy?: 'trace_id' | 'session_id';
}) {
  const ordered = buildOrderedSpans(trace.spans);
  const totalMs = Math.max(1, trace.duration_ms);

  return (
    <div
      className="mt-2 rounded border p-2 space-y-2 text-[11px]"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono-data" style={{ color: 'var(--ink-muted)' }}>
        <span title={`Trace ID: ${trace.trace_id}`}>
          <strong style={{ color: 'var(--ink-primary)' }}>{trace.service_name}</strong> · {trace.trace_id.slice(0, 12)}
        </span>
        <span>
          {matchedBy === 'session_id' ? 'via Session UUID · ' : ''}
          {trace.span_count} {trace.span_count === 1 ? 'span' : 'spans'}
          {trace.sql_count > 0 ? ` · ${trace.sql_count} SQL` : ''}
          {trace.event_count > 0 ? ` · ${trace.event_count} ${trace.event_count === 1 ? 'event' : 'events'}` : ''}
        </span>
      </div>

      <div className="space-y-1.5">
        {ordered.map(({ span, depth }) => {
          const isErr = span.status_code === 2 || (span.http_status !== null && span.http_status >= 500);
          const isSql = Boolean(span.db_statement || span.db_system);
          const isHttp = Boolean(span.http_method || span.kind === 2);
          const tag = isErr ? 'ERR' : isSql ? 'SQL' : isHttp ? 'HTTP' : 'SPAN';
          const tagColor = isErr
            ? 'var(--status-err)'
            : isSql
              ? 'var(--status-warn)'
              : isHttp
                ? 'var(--accent)'
                : 'var(--ink-muted)';
          const leftPct = Math.max(0, Math.min(98, (span.offset_ms / totalMs) * 100));
          const widthPct = Math.max(2, Math.min(100 - leftPct, (span.duration_ms / totalMs) * 100));

          const extraAttrs = Object.fromEntries(
            Object.entries(span.attributes ?? {}).filter(
              ([k]) => k !== 'db.statement' && k !== 'db.query.text',
            ),
          );
          const hasAttrs = Object.keys(extraAttrs).length > 0;
          const hasDetails = Boolean(span.db_statement || span.status_message || span.events.length > 0 || hasAttrs);

          const rowHead = (
            <div className="space-y-1 min-w-0 flex-1" style={{ paddingLeft: `${depth * 10}px` }}>
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className="px-1 py-0 rounded border text-[9px] font-mono-data font-semibold shrink-0"
                    style={{ color: tagColor, borderColor: tagColor }}
                  >
                    {tag}
                  </span>
                  <span className="truncate font-mono-data" style={{ color: 'var(--ink-primary)' }} title={span.name}>
                    {span.name || '(unnamed span)'}
                  </span>
                  {span.events.length > 0 && (
                    <span className="text-[10px] font-mono-data shrink-0" style={{ color: 'var(--accent)' }}>
                      +{span.events.length} ev
                    </span>
                  )}
                </div>
                <span className="font-mono-data shrink-0 font-medium" style={{ color: isErr ? 'var(--status-err)' : 'var(--ink-muted)' }}>
                  {formatSpanMs(span.duration_ms)}
                </span>
              </div>
              <div className="h-1.5 rounded-xs relative overflow-hidden" style={{ backgroundColor: 'var(--track-bg)' }}>
                <span
                  className="absolute top-0 bottom-0 rounded-xs"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: tagColor }}
                />
              </div>
            </div>
          );

          if (!hasDetails) {
            return (
              <div key={span.span_id} className="px-1 py-0.5">
                {rowHead}
              </div>
            );
          }

          return (
            <details
              key={span.span_id}
              className="rounded border px-1.5 py-1"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
            >
              <summary className="cursor-pointer list-none flex items-start gap-1">{rowHead}</summary>
              <div className="mt-2 space-y-1.5 font-mono-data text-[10px]">
                {span.status_message && (
                  <div style={{ color: 'var(--status-err)' }}>Error: {span.status_message}</div>
                )}
                {span.db_statement && (
                  <div>
                    <strong>{span.db_system ? `Query (${span.db_system})` : 'Query'}</strong>
                    <pre
                      className="m-0 mt-0.5 p-1.5 rounded border overflow-x-auto whitespace-pre-wrap break-words"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      {span.db_statement}
                    </pre>
                  </div>
                )}
                {span.events.length > 0 && (
                  <div className="space-y-1">
                    <strong>Events / dumps ({span.events.length})</strong>
                    {span.events.map((ev, i) => (
                      <div
                        key={`${ev.name}-${i}`}
                        className="p-1.5 rounded border space-y-0.5"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold" style={{ color: 'var(--accent)' }}>{ev.name}</span>
                          <span style={{ color: 'var(--ink-muted)' }}>+{formatSpanMs(ev.offset_ms)}</span>
                        </div>
                        {ev.attributes && Object.keys(ev.attributes).length > 0 && (
                          <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words">
                            {JSON.stringify(ev.attributes, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {hasAttrs && (
                  <div>
                    <strong>Attributes</strong>
                    <pre
                      className="m-0 mt-0.5 p-1.5 rounded border overflow-x-auto whitespace-pre-wrap break-words"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      {JSON.stringify(extraAttrs, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
