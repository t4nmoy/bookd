import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef } from 'react';

interface ConfirmDialogProps {
  title: string;
  lines: string[];
  // The text of the button that does it.
  action: string;
  // false for a question about something that removes nothing.
  danger?: boolean;
  onConfirm(): void;
  onClose(): void;
}

// The caller takes the dialog off the page: in onConfirm or in onClose.
export function ConfirmDialog({ title, lines, action, danger = true, onConfirm, onClose }: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && onClose()}>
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
            <AlertDialog.Close ref={cancel}>Cancel</AlertDialog.Close>
            <button type="button" className={danger ? 'button--danger' : 'button--main'} onClick={onConfirm}>
              {action}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
