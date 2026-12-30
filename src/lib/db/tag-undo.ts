import type { BookmarkTag, TagRejection } from '@/lib/model';
import type { LibraryDb } from './library';
import { knownIds } from './list';

// These tags on these bookmarks, as they were before a change.
export interface TagsBefore {
  keys: [bookmarkId: string, tagId: string][];
  tags: BookmarkTag[];
  refused: TagRejection[];
}

export async function tagsBefore(db: LibraryDb, bookmarkIds: string[], tagIds: string[]): Promise<TagsBefore> {
  const keys = tagIds.flatMap((tagId) => bookmarkIds.map((bookmarkId): [string, string] => [bookmarkId, tagId]));
  const [tags, refused] = await Promise.all([db.bookmarkTags.bulkGet(keys), db.tagRejections.bulkGet(keys)]);
  return { keys, tags: tags.flatMap((row) => row ?? []), refused: refused.flatMap((row) => row ?? []) };
}

export function restoreTags(db: LibraryDb, { keys, tags, refused }: TagsBefore): Promise<void> {
  return db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], async () => {
    const liveTags = new Set(await db.tags.toCollection().primaryKeys());
    const liveBookmarks = new Set(await knownIds(db, [...new Set(keys.map(([bookmarkId]) => bookmarkId))]));
    const live = ({ bookmarkId, tagId }: { bookmarkId: string; tagId: string }) => liveTags.has(tagId) && liveBookmarks.has(bookmarkId);
    await db.bookmarkTags.bulkDelete(keys);
    await db.tagRejections.bulkDelete(keys);
    await db.bookmarkTags.bulkPut(tags.filter(live));
    await db.tagRejections.bulkPut(refused.filter(live));
  });
}
