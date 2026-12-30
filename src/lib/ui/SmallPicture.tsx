import { pictureFilesFor } from './pictures';
import { useSavedCopies } from './SavedPictures';
import { usePicture } from './use-picture';

// The small copy of Bookd first: X is asked only for a picture that has none.
export function SmallPicture({ url }: { url: string }) {
  const copy = useSavedCopies([url]).get(url);
  const { src, onError } = usePicture(copy === null ? pictureFilesFor(url) : []);
  const shown = copy ?? src;
  return shown === undefined ? null : <img src={shown} alt="" decoding="async" draggable={false} onError={onError} />;
}
