import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let pressedOutside = false;

    const isOutside = (ev: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        ev.clientX < rect.left ||
        ev.clientX > rect.right ||
        ev.clientY < rect.top ||
        ev.clientY > rect.bottom
      );
    };

    const onDown = (ev: PointerEvent) => {
      pressedOutside = isOutside(ev);
    };
    const onUp = (ev: PointerEvent) => {
      if (pressedOutside && isOutside(ev) && !busy) {
        onClose();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [busy, onClose]);

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) {
          e.preventDefault();
        }
      }}
    >
      <div className="p-6 space-y-4">
        <h1 id={titleId} className="text-lg font-semibold m-0">
          {title}
        </h1>
        <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
          {description}
        </p>

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onClose}
            className="min-h-11 px-4 py-2 text-sm font-medium border rounded-md cursor-pointer"
            style={{
              borderColor: 'var(--border-control)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-11 px-4 py-2 text-sm font-semibold border rounded-md cursor-pointer"
            style={{
              borderColor: 'var(--status-err)',
              backgroundColor: 'var(--status-err)',
              color: '#FFFFFF',
            }}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
