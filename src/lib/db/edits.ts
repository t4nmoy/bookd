import type { Table } from 'dexie';
import type { Proposal } from '@/lib/model';
import type { LibraryDb } from './library';
import { knownIds, listIds } from './list';

export const NOTE_MAX = 10_000;

// For a store whose key starts with the ID of the bookmark. It reads every key once: see knownIds.
async function deleteRowsOf<Row, Key extends [string, ...unknown[]]>(table: Table<Row, Key>, gone: ReadonlySet<string>): Promise<void> {
  const keys = await table.toCollection().primaryKeys();
  await table.bulkDelete(keys.filter(([bookmarkId]) => gone.has(bookmarkId)));
}

// A proposal with no bookmark left goes away, and so does a further tag of a proposal.
async function leaveProposals(db: LibraryDb, gone: ReadonlySet<string>): Promise<void> {
  const left = (ids: string[]) => ids.filter((id) => !gone.has(id));
  const names = (row: Proposal) => [
    ...row.bookmarkIds,
    ...(row.out ?? []),
    ...(row.extras ?? []).flatMap((extra) => [...extra.bookmarkIds, ...(extra.off ?? [])]),
  ];
  const rows = (await db.proposals.toArray()).filter((row) => names(row).some((id) => gone.has(id)));
  const smaller = rows.map((row): Proposal => {
    const next: Proposal = { ...row, bookmarkIds: left(row.bookmarkIds) };
    if (row.out) next.out = left(row.out);
    if (row.extras) {
      next.extras = row.extras
        .map((extra) => ({ ...extra, bookmarkIds: left(extra.bookmarkIds), ...(extra.off ? { off: left(extra.off) } : {}) }))
        .filter((extra) => extra.bookmarkIds.length > 0);
    }
    return next;
  });
  await db.proposals.bulkDelete(smaller.filter((row) => row.bookmarkIds.length === 0).map((row) => row.id));
  await db.proposals.bulkPut(smaller.filter((row) => row.bookmarkIds.length > 0));
}

// X is not touched. A sync that finds a removed bookmark on X adds it again, as a new bookmark.
export function removeBookmarks(db: LibraryDb, bookmarkIds: string[]): Promise<void> {
  const gone = new Set(bookmarkIds);
  return db.transaction(
    'rw',
    [db.bookmarks, db.raw, db.texts, db.jobs, db.vectors, db.bookmarkTags, db.tagRejections, db.proposals, db.pictures],
    async () => {
      await db.bookmarks.bulkDelete(bookmarkIds);
      await db.raw.bulkDelete(bookmarkIds);
      await deleteRowsOf(db.texts, gone);
      await deleteRowsOf(db.vectors, gone);
      await deleteRowsOf(db.pictures, gone);
      await deleteRowsOf(db.bookmarkTags, gone);
      await deleteRowsOf(db.tagRejections, gone);
      await leaveProposals(db, gone);
      const jobs = await db.jobs.toArray();
      await db.jobs.bulkDelete(jobs.flatMap((job) => (gone.has(job.bookmarkId) ? [job.id] : [])));
    },
  );
}

// total: how many of the IDs are bookmarks of the library. gone: how many of those are no longer on X.
export function removalFacts(db: LibraryDb, bookmarkIds: string[]): Promise<{ total: number; gone: number }> {
  return db.transaction('r', db.bookmarks, async () => {
    const known = await knownIds(db, bookmarkIds);
    if (known.length === 0) return { total: 0, gone: 0 };
    const noLongerOnX = new Set(await listIds(db, 'gone'));
    return { total: known.length, gone: known.filter((id) => noLongerOnX.has(id)).length };
  });
}

// A note of spaces alone is no note.
export async function setNote(db: LibraryDb, bookmarkId: string, note: string): Promise<void> {
  await db.bookmarks.update(bookmarkId, { note: note.trim() === '' ? '' : note.slice(0, NOTE_MAX) });
}
