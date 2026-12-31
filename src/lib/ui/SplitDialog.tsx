import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useEffect, useRef, useState } from 'react';
import type { SplitAnswer } from '@/lib/indexer/messages';
import type { Tag } from '@/lib/model';
import { canSplit, splitLines } from './organize-text';

interface SplitDialogProps {
  tag: Tag;
  // The names of the other tags.
  existing: string[];
  // Asks which short tags the bookmarks of the tag would get. null: no answer.
  preview(tagId: string): Promise<SplitAnswer | null>;
  onSplit(answer: SplitAnswer): void;
  onClose(): void;
}

// Shows what a split would do before it is done. The caller takes the dialog off the page: in onSplit or in onClose.
export function SplitDialog({ tag, existing, preview, onSplit, onClose }: SplitDialogProps) {
  // undefined: the answer is on its way.
  const [answer, setAnswer] = useState<SplitAnswer | null | undefined>(undefined);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let open = true;
    void preview(tag.id).then((got) => {
      if (open) setAnswer(got);
    });
    return () => {
      open = false;
    };
  }, [preview, tag.id]);
  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="dialog__backdrop" />
        <AlertDialog.Popup className="dialog" initialFocus={cancel}>
          <AlertDialog.Title className="dialog__title">{`Split the tag "${tag.name}" into short tags`}</AlertDialog.Title>
          <AlertDialog.Description className="dialog__text" render={<div />} aria-live="polite">
            {splitLines(tag.name, answer, existing).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </AlertDialog.Description>
          <div className="dialog__actions">
            <AlertDialog.Close ref={cancel}>{answer === undefined || canSplit(tag.name, answer) ? 'Cancel' : 'Close'}</AlertDialog.Close>
            {canSplit(tag.name, answer) && (
              <button type="button" className="button--main" onClick={() => onSplit(answer)}>
                Split
              </button>
            )}
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
