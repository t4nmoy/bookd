import type { LibraryDb } from '@/lib/db/library';

export async function tagIdsOf(db: LibraryDb, bookmarkId: string): Promise<string[]> {
  const keys = await db.bookmarkTags.where('bookmarkId').equals(bookmarkId).primaryKeys();
  return keys.map(([, tagId]) => tagId);
}
