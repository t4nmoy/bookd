import { liveQuery } from 'dexie';
import type { LibraryDb } from '@/lib/db/library';
import { withNote } from '@/lib/db/list';
import { NOTE_SOURCE, type SearchText } from './keyword-index';

// Gives the notes that changed. One that is gone comes with an empty text.
export function watchNotes(db: LibraryDb, onRows: (rows: SearchText[]) => void): () => void {
  let known = new Map<string, string>();
  const subscription = liveQuery(() => withNote(db).toArray()).subscribe({
    next: (bookmarks) => {
      const notes = new Map(bookmarks.map(({ id, note }) => [id, note]));
      const ids = new Set([...notes.keys(), ...known.keys()]);
      const changed = [...ids].filter((id) => notes.get(id) !== known.get(id));
      known = notes;
      if (changed.length > 0) onRows(changed.map((id) => ({ bookmarkId: id, source: NOTE_SOURCE, text: notes.get(id) ?? '' })));
    },
    error: (error) => console.error('Bookd could not watch the notes', error),
  });
  return () => subscription.unsubscribe();
}
