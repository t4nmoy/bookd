import { Dialog } from '@base-ui/react/dialog';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { pickFolder } from '@/lib/media/folder';
import { type MediaFile, filesOf } from '@/lib/media/media-files';
import { type PostMedia, withVideoFiles } from '@/lib/media/media-of';
import type { DownloadJob } from './DownloadLine';
import { counted } from './format';
import { FOLDER_PROBLEM, sizeText } from './media-text';
import type { MediaKind } from './use-list-media';

type FileKind = MediaFile['kind'];

const KINDS: { kind: FileKind; name(count: number): string; hint: string }[] = [
  { kind: 'image/', name: (count) => counted(count, 'picture', 'pictures'), hint: 'The original. If X no longer has it: the small copy.' },
  {
    kind: 'video/',
    name: (count) => counted(count, 'video or GIF', 'videos and GIFs'),
    hint: 'The best quality that X has. This can take hours.',
  },
];

interface DownloadDialogProps {
  db: LibraryDb;
  media: PostMedia[];
  // Names the list that has them.
  from: string;
  // What the grid shows.
  kind: MediaKind;
  onStart(job: DownloadJob): void;
  onProblem(text: string): void;
  onClose(): void;
}

// The caller takes the dialog off the page: in onStart or in onClose.
export function DownloadDialog({ db, media, from, kind, onStart, onProblem, onClose }: DownloadDialogProps) {
  const [wanted, setWanted] = useState<FileKind[]>([kind === 'videos' ? 'video/' : 'image/']);
  const files = useLiveQuery(async () => filesOf(await withVideoFiles(db, media)), [db, media]);
  if (!files) return null;
  const chosen = files.filter((file) => wanted.includes(file.kind));
  const choose = async () => {
    try {
      const folder = await pickFolder();
      if (folder) onStart({ files: chosen, folder });
    } catch (error) {
      console.error('Bookd could not open the folder.', error);
      onProblem(FOLDER_PROBLEM);
      onClose();
    }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog__backdrop" />
        <Dialog.Popup className="dialog">
          <Dialog.Title className="dialog__title">Download media</Dialog.Title>
          <Dialog.Description className="dialog__text">{`${from} A file that the folder has already is left out.`}</Dialog.Description>
          {KINDS.map(({ kind: own, name, hint }) => {
            const ofKind = files.filter((file) => file.kind === own);
            return (
              <label key={own} className="dialog__check checkline">
                <input
                  type="checkbox"
                  checked={wanted.includes(own) && ofKind.length > 0}
                  disabled={ofKind.length === 0}
                  onChange={(event) => setWanted(event.target.checked ? [...wanted, own] : wanted.filter((one) => one !== own))}
                />
                <span>{name(ofKind.length)}</span>
                {ofKind.length > 0 && <strong>{sizeText(ofKind.reduce((sum, { bytes }) => sum + bytes, 0))}</strong>}
                <small>{hint}</small>
              </label>
            );
          })}
          <p className="dialog__text">Make a new folder for them: Chrome does not give a page your whole Downloads folder.</p>
          <div className="dialog__actions">
            <Dialog.Close>Cancel</Dialog.Close>
            <button type="button" className="button--main" disabled={chosen.length === 0} onClick={() => void choose()}>
              Choose a folder
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
