export function BrandMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="6" fill="var(--accent)" />
      <path d="M9.5 8.2L16.2 12L9.5 15.8V8.2Z" fill="var(--accent-ink)" />
    </svg>
  );
}

export function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M4.2 3.1a.6.6 0 0 1 .9-.52l8.1 4.9a.6.6 0 0 1 0 1.04l-8.1 4.9a.6.6 0 0 1-.9-.52V3.1Z" />
    </svg>
  );
}

export function PauseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="3.5" y="2.8" width="3.2" height="10.4" rx="0.8" />
      <rect x="9.3" y="2.8" width="3.2" height="10.4" rx="0.8" />
    </svg>
  );
}

export function StepBackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 6.5H7.2M3.5 6.5V2.8M3.8 6.4A5.2 5.2 0 1 1 3 9.2" />
    </svg>
  );
}

export function StepForwardIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.5 6.5H8.8M12.5 6.5V2.8M12.2 6.4A5.2 5.2 0 1 0 13 9.2" />
    </svg>
  );
}

export function ChevronLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.5L5.5 8L10 12.5" />
    </svg>
  );
}

export function ShareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="3.5" r="1.8" />
      <circle cx="4" cy="8" r="1.8" />
      <circle cx="12" cy="12.5" r="1.8" />
      <path d="M5.6 7.1L10.4 4.4M5.6 8.9L10.4 11.6" />
    </svg>
  );
}

export function FullscreenIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 6V2.5H6M10 2.5H13.5V6M13.5 10V13.5H10M6 13.5H2.5V10" />
    </svg>
  );
}

export function SunMoonIcon({ dark }: { dark: boolean }) {
  if (dark) {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.8V3.2M8 12.8V14.2M1.8 8H3.2M12.8 8H14.2M3.6 3.6L4.6 4.6M11.4 11.4L12.4 12.4M12.4 3.6L11.4 4.6M4.6 11.4L3.6 12.4" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 9.7A5.4 5.4 0 0 1 6.3 3a5.4 5.4 0 1 0 6.7 6.7Z" />
    </svg>
  );
}

export function EventIcon({
  type,
}: {
  type: 'page' | 'click' | 'input' | 'scroll' | 'storage' | 'slow_request' | 'slow_render' | 'friction' | 'error';
}) {
  const color =
    type === 'error'
      ? 'var(--status-err)'
      : type === 'slow_request'
        ? 'var(--status-warn)'
        : type === 'slow_render' || type === 'friction'
          ? 'var(--track-friction)'
          : type === 'click' || type === 'input' || type === 'scroll'
            ? 'var(--track-actions)'
            : 'var(--ink-muted)';

  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {type === 'page' && (
        <>
          <path d="M4 2.5h5.5L13 6v7.5H4V2.5Z" />
          <path d="M9.5 2.5V6H13" />
        </>
      )}
      {type === 'click' && <path d="M4 2.5l8 5.2-3.5.9-1.8 3.6L4 2.5Z" />}
      {type === 'input' && <path d="M3 4.5h10M3 8h6M3 11.5h8" />}
      {type === 'scroll' && <path d="M8 2.5v11M5.5 5L8 2.5 10.5 5M5.5 11L8 13.5 10.5 11" />}
      {type === 'storage' && (
        <>
          <ellipse cx="8" cy="4.2" rx="4.8" ry="1.8" />
          <path d="M3.2 4.2v7.6c0 1 2.1 1.8 4.8 1.8s4.8-.8 4.8-1.8V4.2" />
        </>
      )}
      {type === 'slow_request' && (
        <>
          <circle cx="8" cy="8.2" r="5.5" />
          <path d="M8 5.2V8.2L10.2 9.6" />
        </>
      )}
      {type === 'slow_render' && (
        <>
          <path d="M4.2 2.5h7.6M4.2 13.5h7.6" />
          <path d="M5 2.5v2.2L8 8l3-3.3V2.5M5 13.5v-2.2L8 8l3 3.3v2.2" />
        </>
      )}
      {type === 'friction' && (
        <>
          <path d="M8 2.5L14 13H2L8 2.5Z" />
          <path d="M8 6.5V9.5M8 11.3h.01" />
        </>
      )}
      {type === 'error' && (
        <>
          <circle cx="8" cy="8" r="5.8" />
          <path d="M6 6l4 4M10 6l-4 4" />
        </>
      )}
    </svg>
  );
}
