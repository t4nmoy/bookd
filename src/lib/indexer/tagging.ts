import type { LibraryDb } from '@/lib/db/library';
import { listIds } from '@/lib/db/list';
import { contentText } from '@/lib/db/main-text';
import { type NamedGroup, groupsToSave, heldBookmarks, saveProposals } from '@/lib/db/proposals';
import { MOST_AUTO_TAGS, addAutoTags } from '@/lib/db/tags';
import type { Bookmark } from '@/lib/model';
import { type TagCenter, tagCenter, tagsFor } from '@/lib/tags/auto';
import { tagsOfGroups } from '@/lib/tags/group-tags';
import { groupVectors } from '@/lib/tags/groups';
import { TAG_LIMITS, type TagLimits } from '@/lib/tags/limits';
import { hashtagKeys, textKeys, wordKey } from '@/lib/tags/names';
import { type Candidate, canBeGrouped } from '@/lib/tags/propose';
import { averageOf, centered } from '@/lib/tags/vectors';
import type { WordVectors } from '@/lib/tags/words';
import type { OrganizeAnswer, SplitAnswer } from './messages';
import type { VectorIndex } from './vector-index';

export interface TaggingDeps {
  // Lets a search go first: this work is long, and the page has one thread for both.
  pause(): Promise<void>;
  // Tests give other limits.
  limits?: TagLimits;
}

// For the work that chooses tags: it asks the text model for the vectors of words.
export interface NamingDeps extends TaggingDeps {
  words: WordVectors;
}

const ROWS_AT_A_TIME = 500;

async function tooFew(db: LibraryDb, limits: TagLimits): Promise<OrganizeAnswer> {
  return { count: 0, few: (await db.bookmarks.count()) < limits.minLibrary ? 'library' : 'unread' };
}

// Gives each of these bookmarks that is in the library to `use`.
async function eachBookmark(
  db: LibraryDb,
  ids: string[],
  pause: () => Promise<void>,
  use: (id: string, row: Bookmark) => void,
): Promise<void> {
  for (let from = 0; from < ids.length; from += ROWS_AT_A_TIME) {
    const piece = ids.slice(from, from + ROWS_AT_A_TIME);
    const rows = await db.bookmarks.bulkGet(piece);
    rows.forEach((row, i) => {
      if (row) use(piece[i]!, row);
    });
    await pause();
  }
}

// Groups the untagged bookmarks and saves the groups, each with its tags, as open proposals. A proposal that the user changed stays, with its bookmarks.
export async function proposeTags(db: LibraryDb, index: VectorIndex, deps: NamingDeps): Promise<OrganizeAnswer> {
  const limits = deps.limits ?? TAG_LIMITS;
  const mains = index.mains();
  if (mains.size < limits.minLibrary) return tooFew(db, limits);
  const average = averageOf([...mains.values()]);
  const untagged = new Set(await listIds(db, 'untagged'));
  const held = await heldBookmarks(db);
  const read = (await listIds(db, 'all')).filter((id) => mains.has(id));

  const ids: string[] = [];
  const candidates: Candidate[] = [];
  // Of the whole library: a tagged bookmark also shows which words people use as hashtags.
  const hashtags = new Set<string>();
  await eachBookmark(db, read, deps.pause, (id, row) => {
    const text = contentText(row);
    for (const key of hashtagKeys(text)) hashtags.add(key);
    if (!untagged.has(id) || held.has(id) || ids.length >= limits.mostGrouped || !canBeGrouped(row.lang, text, limits.minWords)) return;
    ids.push(id);
    candidates.push({ vector: centered(mains.get(id)!, average), text });
  });

  const groups = await groupVectors(
    candidates.map((candidate) => candidate.vector),
    limits,
    deps.pause,
  );
  const bookmarkIds = groups.map((group) => group.map((member) => ids[member]!));
  // The model is asked for the words of the groups that are saved, and for no other.
  const kept = await groupsToSave(
    db,
    bookmarkIds.map((list) => ({ bookmarkIds: list })),
    limits.mostProposals,
    limits.minGroup,
  );
  const tags = await tagsOfGroups(
    candidates,
    kept.map((at) => groups[at]!),
    hashtags,
    deps.words,
    limits,
  );
  const named = kept.map((at, i): NamedGroup => ({
    name: tags[i]!.main,
    bookmarkIds: bookmarkIds[at]!,
    ...(tags[i]!.mainSaid ? { word: tags[i]!.main } : {}),
    extras: tags[i]!.extras.map((extra) => ({ word: extra.word, bookmarkIds: extra.members.map((member) => ids[member]!) })),
  }));
  return { count: await saveProposals(db, named, limits.mostProposals, limits.minGroup), few: false };
}

// only: the bookmarks to look at. null: every untagged bookmark.
async function autoTag(db: LibraryDb, index: VectorIndex, deps: TaggingDeps, only: string[] | null): Promise<OrganizeAnswer> {
  const limits = deps.limits ?? TAG_LIMITS;
  const mains = index.mains();
  if (mains.size < limits.minLibrary) return tooFew(db, limits);

  const tagged = new Set<string>();
  const members = new Map<string, string[]>();
  for (const [bookmarkId, tagId] of await db.bookmarkTags.toCollection().primaryKeys()) {
    tagged.add(bookmarkId);
    members.set(tagId, [...(members.get(tagId) ?? []), bookmarkId]);
  }
  const nothing: OrganizeAnswer = { count: 0, few: false };
  if (![...members.values()].some((bookmarkIds) => bookmarkIds.length >= limits.minTagged)) return nothing;
  const untagged = (only ?? [...mains.keys()]).filter((id) => !tagged.has(id) && mains.has(id));
  if (untagged.length === 0) return nothing;

  const average = averageOf([...mains.values()]);
  await deps.pause();
  const centers: TagCenter[] = [];
  for (const [tagId, bookmarkIds] of members) {
    const vectors = bookmarkIds.flatMap((id) => {
      const vector = mains.get(id);
      return vector ? [centered(vector, average)] : [];
    });
    const center = tagCenter(tagId, vectors, limits);
    if (center) centers.push(center);
  }
  if (centers.length === 0) return nothing;
  await deps.pause();

  // Every tag that the bookmark is close to, the nearest first.
  const close = new Map<string, string[]>();
  for (const [i, bookmarkId] of untagged.entries()) {
    const tagIds = tagsFor(centered(mains.get(bookmarkId)!, average), centers, centers.length);
    if (tagIds.length > 0) close.set(bookmarkId, tagIds);
    if ((i + 1) % ROWS_AT_A_TIME === 0) await deps.pause();
  }
  // A tag that Bookd made from a word goes only to a bookmark that says the word.
  const wordOf = new Map(
    (await db.tags.toArray()).flatMap((tag) => (tag.word === undefined ? [] : [[tag.id, wordKey(tag.word)] as const])),
  );
  const wanted: { bookmarkId: string; tagId: string }[] = [];
  await eachBookmark(db, [...close.keys()], deps.pause, (bookmarkId, row) => {
    const text = contentText(row);
    // As for a proposal: a text in another language or of a few words is close to others by its form, not by a subject.
    if (!canBeGrouped(row.lang, text, limits.minWords)) return;
    const keys = textKeys(text);
    const fits = close.get(bookmarkId)!.filter((tagId) => !wordOf.has(tagId) || keys.has(wordOf.get(tagId)!));
    for (const tagId of fits.slice(0, MOST_AUTO_TAGS)) wanted.push({ bookmarkId, tagId });
  });
  // The write looks again: a bookmark that got a tag by hand meanwhile gets none here.
  return { count: await addAutoTags(db, wanted), few: false };
}

// "Tag the untagged": every untagged bookmark gets the tags that it is close to.
export function tagUntagged(db: LibraryDb, index: VectorIndex, deps: TaggingDeps): Promise<OrganizeAnswer> {
  return autoTag(db, index, deps, null);
}

// After a read: the same for these bookmarks. Returns how many of them got a tag.
export async function tagNew(db: LibraryDb, index: VectorIndex, bookmarkIds: string[], deps: TaggingDeps): Promise<number> {
  return (await autoTag(db, index, deps, bookmarkIds)).count;
}

// The short tags that the bookmarks of a tag would get. It writes nothing. null: the tag is gone.
export async function splitPreview(db: LibraryDb, index: VectorIndex, tagId: string, deps: NamingDeps): Promise<SplitAnswer | null> {
  const limits = deps.limits ?? TAG_LIMITS;
  if (!(await db.tags.get(tagId))) return null;
  const tagged = (await db.bookmarkTags.where('tagId').equals(tagId).primaryKeys()).map(([bookmarkId]) => bookmarkId);
  const noTag: SplitAnswer = { main: null, count: tagged.length, extras: [] };
  const mains = index.mains();
  const members = new Set(tagged.filter((id) => mains.has(id)));
  if (members.size === 0) return noTag;

  const average = averageOf([...mains.values()]);
  // The words of the tag are typical against the newest bookmarks of the library.
  const newest = (await listIds(db, 'all')).filter((id) => mains.has(id) && !members.has(id)).slice(0, limits.mostGrouped);
  const ids: string[] = [];
  const candidates: Candidate[] = [];
  const hashtags = new Set<string>();
  await eachBookmark(db, [...members, ...newest], deps.pause, (id, row) => {
    const text = contentText(row);
    for (const key of hashtagKeys(text)) hashtags.add(key);
    ids.push(id);
    candidates.push({ vector: centered(mains.get(id)!, average), text });
  });
  const group = ids.flatMap((id, at) => (members.has(id) ? [at] : []));
  const [tags] = await tagsOfGroups(candidates, [group], hashtags, deps.words, limits);
  if (!tags || tags.main === '') return noTag;
  return {
    main: { name: tags.main, ...(tags.mainSaid ? { word: tags.main } : {}) },
    count: tagged.length,
    extras: tags.extras.map((extra) => ({ name: extra.word, word: extra.word, bookmarkIds: extra.members.map((member) => ids[member]!) })),
  };
}
