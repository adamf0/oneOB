import type { EmitFn } from './types';

interface ClickRecord {
  ts: number;
  x: number;
  y: number;
  selector: string;
}

const RAGE_WINDOW_MS = 800;
const RAGE_MIN_CLICKS = 3;
const RAGE_RADIUS_PX = 36;
const RAGE_COOLDOWN_MS = 1200;
const DEAD_CLICK_CHECK_MS = 900;

export function buildSelector(el: Element | null): string {
  if (!el) return '';
  if (el.id) return `#${el.id}`;
  const parts: string[] = [];
  let cur: Element | null = el;
  let depth = 0;
  while (cur && depth < 4 && cur !== document.body && cur !== document.documentElement) {
    let seg = cur.tagName.toLowerCase();
    const testId = cur.getAttribute('data-testid');
    if (testId) {
      parts.unshift(`${seg}[data-testid="${testId}"]`);
      break;
    }
    if (cur.className && typeof cur.className === 'string') {
      const classes = cur.className
        .trim()
        .split(/\s+/)
        .filter((c) => c && !c.startsWith('sr-'))
        .slice(0, 2);
      if (classes.length > 0) {
        seg += `.${classes.join('.')}`;
      }
    }
    parts.unshift(seg);
    cur = cur.parentElement;
    depth += 1;
  }
  return parts.join(' > ').slice(0, 240);
}

function isInteractiveCandidate(target: Element): boolean {
  const interactive = target.closest(
    'a, button, input[type="button"], input[type="submit"], [role="button"], [role="link"], [role="tab"], [tabindex]',
  );
  if (interactive) {
    const disabled =
      (interactive as HTMLButtonElement).disabled ||
      interactive.getAttribute('aria-disabled') === 'true';
    return !disabled;
  }

  try {
    const style = window.getComputedStyle(target);
    return style.cursor === 'pointer';
  } catch {
    return false;
  }
}

export interface FrictionTrackerHandle {
  stop: () => void;
  notifyNetworkActivity: () => void;
}

export function startFrictionAndNavTracker(emit: EmitFn): FrictionTrackerHandle {
  let recentClicks: ClickRecord[] = [];
  let lastRageEmitAt = 0;
  let lastDomMutationAt = 0;
  let lastNetworkAt = 0;
  let lastUrl = window.location.href;
  const timers = new Set<number>();

  // Record initial page visit so server tracks loop sessions across MPA and SPA routes.
  emit('nav', { url: window.location.href, trigger: 'init' });

  const emitNavIfChanged = (trigger: string) => {
    const next = window.location.href;
    if (next !== lastUrl) {
      lastUrl = next;
      emit('nav', { url: next, trigger });
    }
  };

  const origPushState = history.pushState.bind(history);
  const origReplaceState = history.replaceState.bind(history);

  history.pushState = (...args: Parameters<History['pushState']>) => {
    const res = origPushState(...args);
    emitNavIfChanged('pushState');
    return res;
  };
  history.replaceState = (...args: Parameters<History['replaceState']>) => {
    const res = origReplaceState(...args);
    emitNavIfChanged('replaceState');
    return res;
  };

  const onPopState = () => emitNavIfChanged('popstate');
  const onHashChange = () => emitNavIfChanged('hashchange');
  window.addEventListener('popstate', onPopState);
  window.addEventListener('hashchange', onHashChange);

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    observer = new MutationObserver(() => {
      lastDomMutationAt = Date.now();
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  }

  const onClick = (ev: MouseEvent) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    const now = Date.now();
    const selector = buildSelector(target);
    const labelText = (target.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);

    // Rage click detection: >=3 clicks in RAGE_WINDOW_MS inside RAGE_RADIUS_PX.
    recentClicks = recentClicks.filter((c) => now - c.ts <= RAGE_WINDOW_MS);
    recentClicks.push({ ts: now, x: ev.clientX, y: ev.clientY, selector });

    const cluster = recentClicks.filter(
      (c) => Math.hypot(c.x - ev.clientX, c.y - ev.clientY) <= RAGE_RADIUS_PX,
    );

    if (cluster.length >= RAGE_MIN_CLICKS && now - lastRageEmitAt > RAGE_COOLDOWN_MS) {
      lastRageEmitAt = now;
      emit(
        'friction',
        {
          kind: 'rage_click',
          selector,
          text: labelText,
          x: Math.round(ev.clientX),
          y: Math.round(ev.clientY),
          count: cluster.length,
          url: window.location.href,
        },
        now,
      );
      return;
    }

    // Dead click detection: interactive candidate with no DOM, URL, scroll, or network effect.
    if (!isInteractiveCandidate(target)) return;

    const clickUrl = window.location.href;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      const hadDomChange = lastDomMutationAt >= now;
      const hadNetwork = lastNetworkAt >= now;
      const hadNav = window.location.href !== clickUrl;
      const hadScroll = window.scrollX !== scrollX || window.scrollY !== scrollY;
      // Avoid double-flagging a dead click when the user already triggered a rage click burst.
      const hadRage = lastRageEmitAt >= now;

      if (!hadDomChange && !hadNetwork && !hadNav && !hadScroll && !hadRage) {
        emit(
          'friction',
          {
            kind: 'dead_click',
            selector,
            text: labelText,
            x: Math.round(ev.clientX),
            y: Math.round(ev.clientY),
            url: clickUrl,
          },
          now,
        );
      }
    }, DEAD_CLICK_CHECK_MS);
    timers.add(timer);
  };

  document.addEventListener('click', onClick, true);

  return {
    notifyNetworkActivity() {
      lastNetworkAt = Date.now();
    },
    stop() {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
      history.pushState = origPushState;
      history.replaceState = origReplaceState;
      observer?.disconnect();
      for (const id of timers) {
        window.clearTimeout(id);
      }
      timers.clear();
    },
  };
}
