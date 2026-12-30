import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { savedCopy } from '@/lib/db/saved-copy';

type ReadCopy = (url: string) => Promise<Blob | null>;

const SavedPicturesContext = createContext<ReadCopy>(async () => null);

// Gives the pictures inside it the small copies that Bookd has of the pictures of this bookmark.
export function SavedPictures({ db, bookmarkId, children }: { db: LibraryDb; bookmarkId: string; children: ReactNode }) {
  const read = useCallback<ReadCopy>((url) => savedCopy(db, { bookmarkId, url }), [db, bookmarkId]);
  return <SavedPicturesContext.Provider value={read}>{children}</SavedPicturesContext.Provider>;
}

// Addresses on this page for the small copies of these pictures, by their address on X. null: Bookd has none. A picture is missing until its copy is read.
export function useSavedCopies(urls: string[]): ReadonlyMap<string, string | null> {
  const read = useContext(SavedPicturesContext);
  const [copies, setCopies] = useState<ReadonlyMap<string, string | null>>(new Map());
  const wanted = urls.join('\n');
  useEffect(() => {
    if (wanted === '') return undefined;
    const made = new Map<string, string | null>();
    let gone = false;
    void (async () => {
      try {
        for (const url of wanted.split('\n')) {
          const blob = await read(url);
          if (gone) return;
          made.set(url, blob && URL.createObjectURL(blob));
        }
        setCopies(made);
      } catch (error) {
        console.error('Bookd could not read the small copies of pictures.', error);
      }
    })();
    return () => {
      gone = true;
      for (const address of made.values()) if (address !== null) URL.revokeObjectURL(address);
    };
  }, [wanted, read]);
  return copies;
}
