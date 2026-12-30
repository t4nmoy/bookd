import { Dialog } from '@base-ui/react/dialog';
import { useState } from 'react';
import type { Tag } from '@/lib/model';

interface MergeDialogProps {
  tag: Tag;
  // The tags that can take the bookmarks of `tag`.
  others: Tag[];
  onMerge(intoId: string): void;
  onClose(): void;
}

// The caller takes the dialog off the page: in onMerge or in onClose.
export function MergeDialog({ tag, others, onMerge, onClose }: MergeDialogProps) {
  const [intoId, setIntoId] = useState(others[0]?.id ?? '');
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog__backdrop" />
        <Dialog.Popup className="dialog">
          <Dialog.Title className="dialog__title">{`Merge "${tag.name}" into another tag`}</Dialog.Title>
          <Dialog.Description className="dialog__text">
            {`Every bookmark of "${tag.name}" gets the tag that you pick. Then Bookd deletes "${tag.name}".`}
          </Dialog.Description>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (intoId !== '') onMerge(intoId);
            }}
          >
            <label className="dialog__field">
              <span>Merge into</span>
              <select value={intoId} onChange={(event) => setIntoId(event.target.value)}>
                {others.map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="dialog__actions">
              <Dialog.Close>Cancel</Dialog.Close>
              <button type="submit" className="button--main" disabled={intoId === ''}>
                Merge
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
