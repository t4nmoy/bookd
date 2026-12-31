import type { Proposal, ProposedExtra } from '@/lib/model';
import type { LibraryDb } from './library';
import { knownIds } from './list';
import { cleanTagName, ensureTag, putAutoTag, refuseTag } from './tags';

export interface NamedGroup {
  // The tag for every bookmark of the group. Empty for a group that shares no word: it gets a number.
  name: string;
  bookmarkIds: string[];
  // The word of the name, when the tag is to keep it.
  word?: string;
  // Further tags, each for the bookmarks of the group that say its word.
  extras?: { word: string; bookmarkIds: string[] }[];
}

const largestFirst = (a: Proposal, b: Proposal) => b.bookmarkIds.length - a.bookmarkIds.length || a.name.localeCompare(b.name, 'en');

const openOnes = async (db: LibraryDb) => (await db.proposals.toArray()).filter((row) => row.state === 'open').sort(largestFirst);

// An open proposal that the user changed. A run leaves it as it is.
const stays = (row: Proposal) => row.state === 'open' && (row.nameFrom === 'user' || row.edited === true);

const withOut = (row: Proposal) => [...row.bookmarkIds, ...(row.out ?? [])];

// The bookmarks that a run does not group: those of the proposals that stay, and those that the user took out of them.
export async function heldBookmarks(db: LibraryDb): Promise<Set<string>> {
  return new Set((await db.proposals.toArray()).filter(stays).flatMap(withOut));
}

// The groups that a run keeps, as places in `groups`, each with its bookmarks that are in the library and in no proposal that stays.
function keptGroups(groups: { bookmarkIds: string[] }[], known: ReadonlySet<string>, before: Proposal[], most: number, minGroup: number) {
  const dropped = before.filter((row) => row.state === 'dropped').map((row) => new Set(withOut(row)));
  const staying = before.filter(stays);
  const held = new Set(staying.flatMap(withOut));
  const kept: { at: number; bookmarkIds: string[] }[] = [];
  for (const [at, group] of groups.entries()) {
    if (kept.length >= most - staying.length) break;
    const bookmarkIds = group.bookmarkIds.filter((id) => known.has(id) && !held.has(id));
    if (bookmarkIds.length < minGroup) continue;
    // The user said no to this group before, when half of it or more was in one dropped proposal.
    if (dropped.some((ids) => bookmarkIds.filter((id) => ids.has(id)).length * 2 >= bookmarkIds.length)) continue;
    kept.push({ at, bookmarkIds });
  }
  return kept;
}

const idsOf = (groups: { bookmarkIds: string[] }[]) => groups.flatMap((group) => group.bookmarkIds);

// The places in `groups` of the groups that saveProposals would keep.
export function groupsToSave(db: LibraryDb, groups: { bookmarkIds: string[] }[], most: number, minGroup: number): Promise<number[]> {
  return db.transaction('r', [db.proposals, db.bookmarks], async () => {
    const known = new Set(await knownIds(db, idsOf(groups)));
    return keptGroups(groups, known, await db.proposals.toArray(), most, minGroup).map(({ at }) => at);
  });
}

// Replaces the open proposals that the user did not change by these groups, `most` open proposals at most. Returns how many it saved.
export function saveProposals(db: LibraryDb, groups: NamedGroup[], most: number, minGroup: number): Promise<number> {
  return db.transaction('rw', [db.proposals, db.bookmarks, db.tags], async () => {
    const before = await db.proposals.toArray();
    const known = new Set(await knownIds(db, idsOf(groups)));
    // "Accept" puts a proposal into the tag of its name. A name by number must be new, or two subjects end in one tag.
    const taken = new Set([...(await db.tags.toArray()), ...before.filter(stays)].map((named) => named.name.toLowerCase()));
    let number = 0;
    const byNumber = () => {
      do number += 1;
      while (taken.has(`group ${number}`));
      return `Group ${number}`;
    };
    const rows: Proposal[] = [];
    for (const { at, bookmarkIds } of keptGroups(groups, known, before, most, minGroup)) {
      const group = groups[at]!;
      const name = cleanTagName(group.name) || byNumber();
      taken.add(name.toLowerCase());
      const inGroup = new Set(bookmarkIds);
      const extras = (group.extras ?? [])
        .map((extra): ProposedExtra => ({
          word: extra.word,
          name: cleanTagName(extra.word),
          bookmarkIds: extra.bookmarkIds.filter((id) => inGroup.has(id)),
        }))
        .filter((extra) => extra.name !== '' && extra.bookmarkIds.length > 0);
      rows.push({
        id: crypto.randomUUID(),
        name,
        nameFrom: 'words',
        bookmarkIds,
        ...(group.word === undefined ? {} : { word: group.word }),
        ...(extras.length === 0 ? {} : { extras }),
        state: 'open',
      });
    }
    await db.proposals.bulkDelete(before.filter((row) => row.state === 'open' && !stays(row)).map((row) => row.id));
    await db.proposals.bulkAdd(rows);
    return rows.length;
  });
}

// proposals: the open ones, the largest first. outside: the untagged bookmarks that are in none of them.
export function proposalsPage(db: LibraryDb): Promise<{ proposals: Proposal[]; outside: number }> {
  return db.transaction('r', [db.proposals, db.bookmarks, db.bookmarkTags], async () => {
    const [proposals, all, pairs] = await Promise.all([openOnes(db), db.bookmarks.count(), db.bookmarkTags.toCollection().primaryKeys()]);
    const tagged = new Set(pairs.map(([bookmarkId]) => bookmarkId));
    const inside = new Set(proposals.flatMap((row) => row.bookmarkIds).filter((id) => !tagged.has(id)));
    return { proposals, outside: all - tagged.size - inside.size };
  });
}

const acceptStores = (db: LibraryDb) => [db.proposals, db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections];

// Runs inside the transaction of its caller. null: the proposal has no name for a tag.
async function makeTags(db: LibraryDb, proposal: Proposal): Promise<string | null> {
  const main = await ensureTag(db, proposal.name, proposal.word);
  if (!main) return null;
  const out = proposal.out ?? [];
  await putAutoTag(db, proposal.bookmarkIds, main.id);
  // What the user took off on the card stays off: Bookd does not add it by itself later.
  await refuseTag(db, out, main.id);
  for (const extra of proposal.extras ?? []) {
    const tag = await ensureTag(db, extra.name, extra.word);
    if (!tag) continue;
    await putAutoTag(db, extra.bookmarkIds, tag.id);
    await refuseTag(db, [...out, ...(extra.off ?? [])], tag.id);
  }
  await db.proposals.delete(proposal.id);
  return main.id;
}

// Returns the ID of the main tag, or null when the proposal is not open any more.
export function acceptProposal(db: LibraryDb, id: string): Promise<string | null> {
  return db.transaction('rw', acceptStores(db), async () => {
    const proposal = await db.proposals.get(id);
    return proposal?.state === 'open' ? makeTags(db, proposal) : null;
  });
}

export function acceptAllProposals(db: LibraryDb): Promise<void> {
  return db.transaction('rw', acceptStores(db), async () => {
    for (const proposal of await openOnes(db)) await makeTags(db, proposal);
  });
}

export type NameResult = 'renamed' | 'empty' | 'gone';

// An open proposal and its further tag of this word, when it has one.
async function openOne(db: LibraryDb, id: string, word?: string) {
  const proposal = await db.proposals.get(id);
  if (proposal?.state !== 'open') return null;
  const extras = proposal.extras ?? [];
  return { proposal, extras, extra: extras.find((one) => one.word === word) };
}

// word: the further tag of that word gets the name. With no word, the main tag gets it.
export function renameProposal(db: LibraryDb, id: string, name: string, word?: string): Promise<NameResult> {
  const clean = cleanTagName(name);
  if (clean === '') return Promise.resolve('empty');
  return db.transaction('rw', db.proposals, async () => {
    const found = await openOne(db, id, word);
    if (found === null || (word !== undefined && !found.extra)) return 'gone';
    if (word === undefined) await db.proposals.update(id, { name: clean, nameFrom: 'user' });
    else
      await db.proposals.update(id, {
        extras: found.extras.map((extra) => (extra.word === word ? { ...extra, name: clean } : extra)),
        edited: true,
      });
    return 'renamed';
  });
}

// The proposal makes no tag of this word. This and the next two return the proposal from before the change, or null when nothing changed.
export function dropProposalTag(db: LibraryDb, id: string, word: string): Promise<Proposal | null> {
  return db.transaction('rw', db.proposals, async () => {
    const found = await openOne(db, id, word);
    if (!found?.extra) return null;
    await db.proposals.update(id, { extras: found.extras.filter((extra) => extra.word !== word), edited: true });
    return found.proposal;
  });
}

// The further tag of this word does not go on this bookmark. A further tag with no bookmark left goes away.
export function takeOffProposalTag(db: LibraryDb, id: string, word: string, bookmarkId: string): Promise<Proposal | null> {
  return db.transaction('rw', db.proposals, async () => {
    const found = await openOne(db, id, word);
    if (!found?.extra?.bookmarkIds.includes(bookmarkId)) return null;
    const smaller = {
      ...found.extra,
      bookmarkIds: found.extra.bookmarkIds.filter((one) => one !== bookmarkId),
      off: [...(found.extra.off ?? []), bookmarkId],
    };
    const extras = found.extras.flatMap((extra) => (extra.word !== word ? [extra] : smaller.bookmarkIds.length > 0 ? [smaller] : []));
    await db.proposals.update(id, { extras, edited: true });
    return found.proposal;
  });
}

// The bookmark gets no tag of this proposal. With its last bookmark out, the proposal is dropped.
export function leaveProposal(db: LibraryDb, id: string, bookmarkId: string): Promise<Proposal | null> {
  return db.transaction('rw', db.proposals, async () => {
    const found = await openOne(db, id);
    if (!found?.proposal.bookmarkIds.includes(bookmarkId)) return null;
    const { proposal } = found;
    const bookmarkIds = proposal.bookmarkIds.filter((one) => one !== bookmarkId);
    const out = [...(proposal.out ?? []), bookmarkId];
    if (bookmarkIds.length === 0) {
      await db.proposals.put({ id, name: proposal.name, nameFrom: proposal.nameFrom, bookmarkIds: out, state: 'dropped' });
      return proposal;
    }
    const extras = found.extras
      .map((extra) => ({ ...extra, bookmarkIds: extra.bookmarkIds.filter((one) => one !== bookmarkId) }))
      .filter((extra) => extra.bookmarkIds.length > 0);
    await db.proposals.update(id, { bookmarkIds, out, ...(proposal.extras ? { extras } : {}), edited: true });
    return proposal;
  });
}

// Puts a proposal back as it was before a change, with the names that it has now and without the bookmarks that left the library.
export function restoreProposal(db: LibraryDb, before: Proposal): Promise<void> {
  return db.transaction('rw', [db.proposals, db.bookmarks], async () => {
    const now = await db.proposals.get(before.id);
    if (!now) return;
    const known = new Set(await knownIds(db, withOut(before)));
    const names = new Map(now.extras?.map((extra) => [extra.word, extra.name]));
    const left = (ids: string[]) => ids.filter((id) => known.has(id));
    const bookmarkIds = left(before.bookmarkIds);
    if (bookmarkIds.length === 0) return;
    const extras = before.extras
      ?.map((extra) => ({
        ...extra,
        name: names.get(extra.word) ?? extra.name,
        bookmarkIds: left(extra.bookmarkIds),
        ...(extra.off && { off: left(extra.off) }),
      }))
      .filter((extra) => extra.bookmarkIds.length > 0);
    await db.proposals.put({
      ...before,
      name: now.name,
      nameFrom: now.nameFrom,
      bookmarkIds,
      ...(before.out && { out: left(before.out) }),
      ...(extras && { extras }),
    });
  });
}

// A name from Chrome's built-in model. It replaces typical words only, never a name that the user wrote.
export function nameProposal(db: LibraryDb, id: string, name: string): Promise<void> {
  const clean = cleanTagName(name);
  return db.transaction('rw', db.proposals, async () => {
    const proposal = await db.proposals.get(id);
    if (clean === '' || proposal?.state !== 'open' || proposal.nameFrom !== 'words') return;
    await db.proposals.update(id, { name: clean, nameFrom: 'model' });
  });
}

export function dropProposal(db: LibraryDb, id: string): Promise<void> {
  return db.transaction('rw', db.proposals, async () => {
    if ((await db.proposals.get(id))?.state === 'open') await db.proposals.update(id, { state: 'dropped' });
  });
}
