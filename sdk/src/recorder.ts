import { record } from 'rrweb';
import type { EmitFn, ReplayConfig } from './types';

// Compact 60fps cursor point tuple: [deltaMsFromBatchBase, x, y, kind]
// kind: 0 = move, 1 = down/click, 2 = up
type CursorTuple = [number, number, number, number];

function startHighFreqCursorRecorder(emit: EmitFn): () => void {
  let batchBaseTs = 0;
  let batch: CursorTuple[] = [];
  let pendingMove: { ts: number; x: number; y: number } | null = null;
  let lastRecorded: { x: number; y: number; ts: number } | null = null;
  let rafId: number | null = null;

  const flushBatch = () => {
    if (batch.length === 0) return;
    emit('cursor', { points: batch }, batchBaseTs);
    batch = [];
    batchBaseTs = 0;
  };

  const pushPoint = (ts: number, x: number, y: number, kind: number) => {
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (kind === 0 && lastRecorded && lastRecorded.x === rx && lastRecorded.y === ry && ts - lastRecorded.ts < 80) {
      return;
    }
    if (batch.length === 0) {
      batchBaseTs = ts;
    }
    batch.push([Math.max(0, ts - batchBaseTs), rx, ry, kind]);
    lastRecorded = { x: rx, y: ry, ts };
    if (batch.length >= 40) {
      flushBatch();
    }
  };

  const commitPendingMove = () => {
    rafId = null;
    if (!pendingMove) return;
    const m = pendingMove;
    pendingMove = null;
    pushPoint(m.ts, m.x, m.y, 0);
  };

  const onMove = (ev: PointerEvent | MouseEvent) => {
    pendingMove = { ts: Date.now(), x: ev.clientX, y: ev.clientY };
    if (rafId === null) {
      rafId = window.requestAnimationFrame(commitPendingMove);
    }
  };

  const onDown = (ev: PointerEvent | MouseEvent) => {
    if (pendingMove) {
      commitPendingMove();
    }
    pushPoint(Date.now(), ev.clientX, ev.clientY, 1);
    flushBatch();
  };

  const onUp = (ev: PointerEvent | MouseEvent) => {
    if (pendingMove) {
      commitPendingMove();
    }
    pushPoint(Date.now(), ev.clientX, ev.clientY, 2);
  };

  const flushTimer = window.setInterval(() => {
    if (pendingMove) {
      commitPendingMove();
    }
    flushBatch();
  }, 250);

  const onPageHide = () => {
    if (pendingMove) {
      commitPendingMove();
    }
    flushBatch();
  };

  const moveEvent = typeof window.PointerEvent !== 'undefined' ? 'pointermove' : 'mousemove';
  const downEvent = typeof window.PointerEvent !== 'undefined' ? 'pointerdown' : 'mousedown';
  const upEvent = typeof window.PointerEvent !== 'undefined' ? 'pointerup' : 'mouseup';

  window.addEventListener(moveEvent, onMove as EventListener, { capture: true, passive: true });
  window.addEventListener(downEvent, onDown as EventListener, { capture: true, passive: true });
  window.addEventListener(upEvent, onUp as EventListener, { capture: true, passive: true });
  window.addEventListener('pagehide', onPageHide);

  return () => {
    window.removeEventListener(moveEvent, onMove as EventListener, true);
    window.removeEventListener(downEvent, onDown as EventListener, true);
    window.removeEventListener(upEvent, onUp as EventListener, true);
    window.removeEventListener('pagehide', onPageHide);
    window.clearInterval(flushTimer);
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (pendingMove) {
      commitPendingMove();
    }
    flushBatch();
  };
}

export function startDomRecorder(config: ReplayConfig, emit: EmitFn): () => void {
  const stopCursor = startHighFreqCursorRecorder(emit);

  const stopRrweb = record({
    emit(event) {
      emit('rrweb', event as unknown as Record<string, unknown>, event.timestamp);
    },
    maskAllInputs: config.maskAllInputs ?? false,
    maskInputOptions: {
      password: true,
    },
    blockClass: config.blockClass ?? 'sr-block',
    ignoreClass: config.ignoreClass ?? 'sr-ignore',
    checkoutEveryNms: 60_000,
    checkoutEveryNth: 500,
    sampling: {
      mousemove: 16,
      mousemoveCallback: 100,
      mouseInteraction: true,
      scroll: 50,
      input: 'last',
    },
  });

  return () => {
    stopCursor();
    if (typeof stopRrweb === 'function') {
      stopRrweb();
    }
  };
}
