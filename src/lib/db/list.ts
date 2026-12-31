import Dexie from 'dexie';
import type { Tag } from '@/lib/model';
import type { LibraryDb } from './library';

export type ListView = 'all' | 'untagged' | 'notes' | 'gone' | `tag:${string}`;

// The bookmarks that have any of the tags. All bookmarks for no tag.
export function tagView(...tagIds: string[]): ListView {
  return tagIds.length === 0 ? 'all' : `tag:${tagIds.join()}`;
}

export const isTagView = (view: ListView) => view.startsWith('tag:');

const tagIdsOf = (view: ListView) => (isTagView(view) ? view.slice('tag:'.length).split(',') : []);

// null also for a list of several tags.
export function tagOfView(view: ListView): string | null {
  const [tagId = null, ...others] = tagIdsOf(view);
  return others.length === 0 ? tagId : null;
}

// Without the tags that are gone.
export function tagsOfView(view: ListView, tags: Tag[]): Tag[] {
  return tagIdsOf(view).flatMap((tagId) => tags.find((tag) => tag.id === tagId) ?? []);
}

export function viewAfterMerge(view: ListView, fromId: string, intoId: string): ListView {
  const tagIds = tagIdsOf(view);
  return tagIds.includes(fromId) ? tagView(...new Set(tagIds.map((tagId) => (tagId === fromId ? intoId : tagId)))) : view;
}

const noLongerOnX = (db: LibraryDb) => db.bookmarks.where('[onX+sortIndex]').between([0, Dexie.minKey], [0, Dexie.maxKey]);

export const withNote = (db: LibraryDb) => db.bookmarks.where('note').above('');

// Read forward and turned here: in a Chrome without getAllRecords, a backward read takes one step of a cursor for each bookmark.
const newestFirst = async (keys: Promise<string[]>) => (await keys).reverse();

// The list reads keys only. It loads no bookmark.
export function listIds(db: LibraryDb, view: ListView): Promise<string[]> {
  if (view === 'gone') return newestFirst(noLongerOnX(db).primaryKeys());
  const all = () => newestFirst(db.bookmarks.orderBy('sortIndex').primaryKeys());
  if (view === 'all') return all();
  if (view === 'notes') {
    return db.transaction('r', db.bookmarks, async () => {
      const noted = new Set(await withNote(db).primaryKeys());
      return (await all()).filter((id) => noted.has(id));
    });
  }
  const ofTags = isTagView(view);
  return db.transaction('r', [db.bookmarks, db.bookmarkTags], async () => {
    const pairs = await (ofTags ? db.bookmarkTags.where('tagId').anyOf(tagIdsOf(view)) : db.bookmarkTags.toCollection()).primaryKeys();
    const tagged = new Set(pairs.map(([bookmarkId]) => bookmarkId));
    return (await all()).filter((id) => tagged.has(id) === ofTags);
  });
}

export interface ListCounts {
  all: number;
  gone: number;
  untagged: number;
  notes: number;
  // A tag with no bookmark is not in the map.
  byTag: Map<string, number>;
}

export function countLists(db: LibraryDb): Promise<ListCounts> {
  return db.transaction('r', [db.bookmarks, db.bookmarkTags], async () => {
    const [all, gone, notes, pairs] = await Promise.all([
      db.bookmarks.count(),
      noLongerOnX(db).count(),
      withNote(db).count(),
      db.bookmarkTags.toCollection().primaryKeys(),
    ]);
    const tagged = new Set<string>();
    const byTag = new Map<string, number>();
    for (const [bookmarkId, tagId] of pairs) {
      tagged.add(bookmarkId);
      byTag.set(tagId, (byTag.get(tagId) ?? 0) + 1);
    }
    return { all, gone, untagged: all - tagged.size, notes, byTag };
  });
}

// Reads every key once. A lookup for each ID is slow from a few hundred IDs on.
export async function knownIds(db: LibraryDb, bookmarkIds: string[]): Promise<string[]> {
  if (bookmarkIds.length === 0) return [];
  const wanted = new Set(bookmarkIds);
  return (await db.bookmarks.toCollection().primaryKeys()).filter((id) => wanted.has(id));
}
