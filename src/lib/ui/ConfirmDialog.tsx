import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useEffect, useRef } from 'react';

interface ConfirmDialogProps {
  title: string;
  lines: string[];
  // The text of the button that does it. Without one, there is nothing to do but to close the dialog.
  action?: string;
  // false for a question about something that removes nothing.
  danger?: boolean;
  // true while the action runs: it cannot be stopped, so the dialog stays.
  busy?: boolean;
  onConfirm(): void;
  onClose(): void;
}

// The caller takes the dialog off the page: in onConfirm or in onClose.
export function ConfirmDialog({ title, lines, action, danger = true, busy = false, onConfirm, onClose }: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  // Another action is another question, and a button that is off loses the focus.
  useEffect(() => cancel.current?.focus(), [action, busy]);
  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="dialog__backdrop" />
        <AlertDialog.Popup className="dialog" initialFocus={cancel}>
          <AlertDialog.Title className="dialog__title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="dialog__text" render={<div />}>
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </AlertDialog.Description>
          <div className="dialog__actions">
            <AlertDialog.Close ref={cancel} disabled={busy}>
              {action === undefined ? 'Close' : 'Cancel'}
            </AlertDialog.Close>
            {action !== undefined && (
              <button type="button" className={danger ? 'button--danger' : 'button--main'} disabled={busy} onClick={onConfirm}>
                {action}
              </button>
            )}
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
