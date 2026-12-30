import Dexie from 'dexie';
import type { PictureRow } from '@/lib/model';
import type { LibraryDb } from './library';

// The small copy that Bookd has of a picture of this bookmark. null: it has none.
export async function savedCopy(db: LibraryDb, { bookmarkId, url }: Pick<PictureRow, 'bookmarkId' | 'url'>): Promise<Blob | null> {
  const rows = await db.pictures.where(':id').between([bookmarkId, Dexie.minKey], [bookmarkId, Dexie.maxKey]).toArray();
  const row = rows.find((one) => one.url === url);
  return row ? new Blob([row.data], { type: row.type }) : null;
}
