import type { BookmarkTag, Tag } from '@/lib/model';
import { freeColor } from '@/lib/tags/colors';
import type { LibraryDb } from './library';
import { knownIds } from './list';

export const TAG_NAME_MAX = 40;
export const MOST_AUTO_TAGS = 3;

export function cleanTagName(raw: string): string {
  const oneLine = raw.replace(/\s+/g, ' ').trim();
  // By code point: the cut leaves no half of a surrogate pair. An emoji of several code points can lose a part.
  return [...oneLine].slice(0, TAG_NAME_MAX).join('').trim();
}

// Two tags never have the same name, without regard to case.
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function listTags(db: LibraryDb): Promise<Tag[]> {
  const tags = await db.tags.toArray();
  return tags.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.name.localeCompare(b.name, 'en'));
}

// The tag with this name. It is made when no tag has the name, and only then does it get the word. null for an empty name.
export function ensureTag(db: LibraryDb, name: string, word?: string): Promise<Tag | null> {
  const clean = cleanTagName(name);
  if (clean === '') return Promise.resolve(null);
  return db.transaction('rw', db.tags, async () => {
    const tags = await db.tags.toArray();
    const known = tags.find((tag) => sameName(tag.name, clean));
    if (known) return known;
    const tag: Tag = { id: crypto.randomUUID(), name: clean, color: freeColor(tags), ...(word === undefined ? {} : { word }) };
    await db.tags.add(tag);
    return tag;
  });
}

// For the tags that an older version made.
export function colorTags(db: LibraryDb): Promise<void> {
  return db.transaction('rw', db.tags, async () => {
    const tags = await listTags(db);
    for (const tag of tags) {
      if (tag.color !== undefined) continue;
      tag.color = freeColor(tags);
      await db.tags.update(tag.id, { color: tag.color });
    }
  });
}

export type RenameResult = 'renamed' | 'empty' | 'taken' | 'gone';

export function renameTag(db: LibraryDb, id: string, name: string): Promise<RenameResult> {
  const clean = cleanTagName(name);
  if (clean === '') return Promise.resolve('empty');
  return db.transaction('rw', db.tags, async () => {
    const tags = await db.tags.toArray();
    if (!tags.some((tag) => tag.id === id)) return 'gone';
    if (tags.some((tag) => tag.id !== id && sameName(tag.name, clean))) return 'taken';
    await db.tags.update(id, { name: clean });
    return 'renamed';
  });
}

const keysOf = (bookmarkIds: string[], tagId: string) => bookmarkIds.map((bookmarkId): [string, string] => [bookmarkId, tagId]);

// put, take, drop, mergeInto, putAutoTag and refuseTag run inside the transaction of their caller.
async function put(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  // No row without its tag and its bookmark: the count of "Untagged" depends on it.
  if (!(await db.tags.get(tagId))) return;
  const present = await knownIds(db, bookmarkIds);
  await db.bookmarkTags.bulkPut(present.map((bookmarkId) => ({ bookmarkId, tagId })));
  await db.tagRejections.bulkDelete(keysOf(present, tagId));
}

async function take(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  const rows = await db.bookmarkTags.bulkGet(keysOf(bookmarkIds, tagId));
  const had = rows.flatMap((row) => (row ? [row.bookmarkId] : []));
  await db.bookmarkTags.bulkDelete(keysOf(had, tagId));
  await db.tagRejections.bulkPut(had.map((bookmarkId) => ({ bookmarkId, tagId })));
}

async function drop(db: LibraryDb, tagId: string): Promise<void> {
  await db.bookmarkTags.where('tagId').equals(tagId).delete();
  await db.tagRejections.where('tagId').equals(tagId).delete();
  await db.tags.delete(tagId);
}

export function addTag(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  return db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], () => put(db, bookmarkIds, tagId));
}

// Remembers each bookmark that had the tag: Bookd never adds the tag there again by itself.
export function removeTag(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  return db.transaction('rw', [db.bookmarkTags, db.tagRejections], () => take(db, bookmarkIds, tagId));
}

export function moveToTag(db: LibraryDb, bookmarkIds: string[], fromTagId: string, toTagId: string): Promise<void> {
  return db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], async () => {
    if (fromTagId === toTagId || !(await db.tags.get(toTagId))) return;
    await take(db, bookmarkIds, fromTagId);
    await put(db, bookmarkIds, toTagId);
  });
}

export function deleteTag(db: LibraryDb, id: string): Promise<void> {
  return db.transaction('rw', [db.tags, db.bookmarkTags, db.tagRejections], () => drop(db, id));
}

// The row of a tag that a bookmark gets from two sides. Automatic only when neither of them was the user's.
export function joinRows(row: BookmarkTag, other: BookmarkTag | undefined, tagId: string): BookmarkTag {
  const { bookmarkId } = row;
  return row.auto && (!other || other.auto) ? { bookmarkId, tagId, auto: true } : { bookmarkId, tagId };
}

async function mergeInto(db: LibraryDb, fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) return;
  const [from, into] = await db.tags.bulkGet([fromId, intoId]);
  if (!from || !into) return;
  const rows = await db.bookmarkTags.where('tagId').equals(fromId).toArray();
  const ids = rows.map((row) => row.bookmarkId);
  const there = await db.bookmarkTags.bulkGet(keysOf(ids, intoId));
  const refused = await db.tagRejections.bulkGet(keysOf(ids, intoId));
  // A tag that Bookd gave does not win over the user, who took the other tag off the bookmark.
  const moved = rows.flatMap((row, i) => (row.auto && refused[i] ? [] : [{ row, other: there[i] }]));
  await db.bookmarkTags.bulkPut(moved.map(({ row, other }) => joinRows(row, other, intoId)));
  await db.tagRejections.bulkDelete(
    keysOf(
      moved.map(({ row }) => row.bookmarkId),
      intoId,
    ),
  );
  // What the user took off stays off under the name that is left.
  const lost = (await db.tagRejections.where('tagId').equals(fromId).toArray()).map((row) => row.bookmarkId);
  const kept = await db.bookmarkTags.bulkGet(keysOf(lost, intoId));
  await db.tagRejections.bulkPut(lost.flatMap((bookmarkId, i) => (kept[i] ? [] : [{ bookmarkId, tagId: intoId }])));
  await drop(db, fromId);
}

export function mergeTags(db: LibraryDb, fromId: string, intoId: string): Promise<void> {
  return db.transaction('rw', [db.tags, db.bookmarkTags, db.tagRejections], () => mergeInto(db, fromId, intoId));
}

// The tag as an automatic one on each of these bookmarks that does not have it and that the user did not take it off.
export async function putAutoTag(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  const known = await knownIds(db, bookmarkIds);
  const keys = keysOf(known, tagId);
  const [has, tookOff] = await Promise.all([db.bookmarkTags.bulkGet(keys), db.tagRejections.bulkGet(keys)]);
  const fresh = known.filter((_, i) => !has[i] && !tookOff[i]);
  await db.bookmarkTags.bulkAdd(fresh.map((bookmarkId) => ({ bookmarkId, tagId, auto: true as const })));
}

// The user said no to this tag for these bookmarks, before the tag was on them.
export async function refuseTag(db: LibraryDb, bookmarkIds: string[], tagId: string): Promise<void> {
  const known = await knownIds(db, bookmarkIds);
  const has = await db.bookmarkTags.bulkGet(keysOf(known, tagId));
  await db.tagRejections.bulkPut(known.flatMap((bookmarkId, i) => (has[i] ? [] : [{ bookmarkId, tagId }])));
}

export interface SplitPart {
  name: string;
  // The word that Bookd made the tag from.
  word?: string;
  // Of a further tag: the bookmarks that say its word. The main tag has none: it takes every bookmark.
  bookmarkIds?: string[];
}

// `main` takes every bookmark of the tag, as a merge does. A further tag goes on its bookmarks that still have the tag. null: the tag is gone.
export function splitTag(db: LibraryDb, tagId: string, main: SplitPart, extras: SplitPart[]): Promise<string | null> {
  return db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], async () => {
    if (!(await db.tags.get(tagId))) return null;
    const had = new Set((await db.bookmarkTags.where('tagId').equals(tagId).primaryKeys()).map(([bookmarkId]) => bookmarkId));
    const into = await ensureTag(db, main.name, main.word);
    if (!into) return null;
    for (const extra of extras) {
      const tag = await ensureTag(db, extra.name, extra.word);
      if (!tag || tag.id === tagId || tag.id === into.id) continue;
      await putAutoTag(
        db,
        (extra.bookmarkIds ?? []).filter((id) => had.has(id)),
        tag.id,
      );
    }
    await mergeInto(db, tagId, into.id);
    return into.id;
  });
}

// Only for a bookmark that has no tag, and never a tag that the user took off it. Returns how many bookmarks got a tag.
export function addAutoTags(db: LibraryDb, pairs: { bookmarkId: string; tagId: string }[]): Promise<number> {
  return db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], async () => {
    if (pairs.length === 0) return 0;
    const tags = new Set(await db.tags.toCollection().primaryKeys());
    const known = new Set(
      await knownIds(
        db,
        pairs.map((pair) => pair.bookmarkId),
      ),
    );
    const tagged = new Set((await db.bookmarkTags.toCollection().primaryKeys()).map(([bookmarkId]) => bookmarkId));
    const wanted = pairs.filter(({ bookmarkId, tagId }) => tags.has(tagId) && known.has(bookmarkId) && !tagged.has(bookmarkId));
    const refused = await db.tagRejections.bulkGet(wanted.map(({ bookmarkId, tagId }): [string, string] => [bookmarkId, tagId]));
    const rows = new Map<string, BookmarkTag>();
    const given = new Map<string, number>();
    wanted.forEach(({ bookmarkId, tagId }, i) => {
      const key = `${bookmarkId}|${tagId}`;
      const count = given.get(bookmarkId) ?? 0;
      if (refused[i] || rows.has(key) || count >= MOST_AUTO_TAGS) return;
      rows.set(key, { bookmarkId, tagId, auto: true });
      given.set(bookmarkId, count + 1);
    });
    await db.bookmarkTags.bulkPut([...rows.values()]);
    return given.size;
  });
}

export function tagsOf(db: LibraryDb, bookmarkId: string): Promise<BookmarkTag[]> {
  return db.bookmarkTags.where('bookmarkId').equals(bookmarkId).toArray();
}
