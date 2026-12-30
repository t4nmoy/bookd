import { liveQuery } from 'dexie';
import type { LibraryDb } from '@/lib/db/library';
import type { TextRow } from '@/lib/model';

export function watchTexts(db: LibraryDb, onRows: (rows: TextRow[]) => void): () => void {
  let last = 0;
  let first = true;
  let stopped = false;
  let reading: Promise<void> = Promise.resolve();

  const readNewRows = async () => {
    if (stopped) return;
    const rows = await db.texts.where('rev').above(last).toArray();
    if (stopped) return;
    for (const row of rows) last = Math.max(last, row.rev);
    // The first call tells the caller that the existing texts are in, also when there are none.
    if (first || rows.length > 0) onRows(rows);
    first = false;
  };

  const subscription = liveQuery(() => db.meta.get('textsRev')).subscribe({
    next: () => {
      reading = reading.then(readNewRows).catch((error) => console.error('Bookd could not read new texts', error));
    },
    error: (error) => console.error('Bookd could not watch the texts', error),
  });

  return () => {
    stopped = true;
    subscription.unsubscribe();
  };
}
