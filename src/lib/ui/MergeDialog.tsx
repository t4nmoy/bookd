import { Dialog } from '@base-ui/react/dialog';
import { useState } from 'react';
import type { Tag } from '@/lib/model';
import { TagField } from './TagMenu';

interface MergeDialogProps {
  tag: Tag;
  // The tags that can take the bookmarks of `tag`.
  others: Tag[];
  onMerge(intoId: string): void;
  onClose(): void;
}

// The caller takes the dialog off the page: in onMerge or in onClose.
export function MergeDialog({ tag, others, onMerge, onClose }: MergeDialogProps) {
  const [intoId, setIntoId] = useState<string>();
  const into = others.find(({ id }) => id === intoId);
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
              if (into) onMerge(into.id);
            }}
          >
            <TagField label="Merge into" tags={others} picked={into} onPick={setIntoId} />
            <div className="dialog__actions">
              <Dialog.Close>Cancel</Dialog.Close>
              <button type="submit" className="button--main" disabled={!into}>
                Merge
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
