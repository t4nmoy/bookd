import { useState } from 'react';
import { useSavedCopies } from './SavedPictures';

// The first of these addresses that loads, of a picture or a video, and then the small copy of the picture that is saved for `url`. src is undefined when none is left to try.
export function usePicture(files: string[], url: string | null = null): { src: string | undefined; onError(): void } {
  const [failed, setFailed] = useState<string[]>([]);
  const file = files.find((one) => !failed.includes(one));
  const copy = useSavedCopies(file === undefined && url !== null ? [url] : []).get(url ?? '');
  const src = file ?? (copy && !failed.includes(copy) ? copy : undefined);
  return { src, onError: () => src !== undefined && setFailed((before) => [...before, src]) };
}
