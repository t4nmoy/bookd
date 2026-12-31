import { NOTE_MAX } from '@/lib/db/edits';
import type { LibraryDb } from '@/lib/db/library';
import { mainText } from '@/lib/db/main-text';
import { textJob } from '@/lib/db/save-page';
import { cleanTagName, joinRows, sameName } from '@/lib/db/tags';
import { nextTextsRev, saveTextsRev } from '@/lib/db/texts-rev';
import { imageJob } from '@/lib/images/image-job';
import { picturesOf } from '@/lib/images/pictures-of';
import type { Bookmark, BookmarkTag, Tag, TagRejection, TextRow } from '@/lib/model';
import { fromBase64 } from './base64';
import type { LibraryFile } from './library-file';

export interface ImportCounts {
  // Those that the library does not have.
  bookmarks: number;
  tags: number;
  // The bookmarks that get a note, or more of one.
  notes: number;
  // The bookmarks of the library whose tags change.
  retagged: number;
}

interface ImportPlan {
  counts: ImportCounts;
  fresh: Bookmark[];
  // The bookmarks of the file that the library has.
  knownIds: string[];
  notes: { id: string; note: string }[];
  tags: Tag[];
  tagRows: BookmarkTag[];
  refusals: TagRejection[];
}

const keyOf = ({ bookmarkId, tagId }: TagRejection) => `${bookmarkId}|${tagId}`;

// The note of the file goes under that of the library, unless it is there already.
function joinNotes(own: string, other: string): string {
  if (own === '' || other === '') return own || other;
  return `\n\n${own}\n\n`.includes(`\n\n${other}\n\n`) ? own : `${own}\n\n${other}`.slice(0, NOTE_MAX);
}

// The tags to add, and for each tag of the file its ID in the library. The ID finds a tag that has another name by now.
function matchTags(own: Tag[], others: Tag[]): { tags: Tag[]; idOf: Map<string, string> } {
  const all = [...own];
  const idOf = new Map<string, string>();
  for (const other of others) {
    const name = cleanTagName(other.name);
    if (name === '') continue;
    let tag = all.find(({ id }) => id === other.id) ?? all.find((one) => sameName(one.name, name));
    if (!tag) {
      tag = { ...other, name };
      all.push(tag);
    }
    idOf.set(other.id, tag.id);
  }
  return { tags: all.slice(own.length), idOf };
}

// What the import of the file adds. It writes nothing.
export function planImport(db: LibraryDb, file: LibraryFile): Promise<ImportPlan> {
  return db.transaction('r', [db.bookmarks, db.tags, db.bookmarkTags, db.tagRejections], async () => {
    const found = await db.bookmarks.bulkGet(file.bookmarks.map(({ id }) => id));
    const fresh = file.bookmarks.filter((_, i) => !found[i]).map((bookmark) => ({ ...bookmark, note: bookmark.note.slice(0, NOTE_MAX) }));
    const known = new Map(found.flatMap((bookmark) => (bookmark ? [[bookmark.id, bookmark]] : [])));
    const notes = file.bookmarks.flatMap(({ id, note }) => {
      const own = known.get(id);
      const joined = own && joinNotes(own.note, note);
      return own && joined !== undefined && joined !== own.note ? [{ id, note: joined }] : [];
    });

    const { tags, idOf } = matchTags(await db.tags.toArray(), file.tags);
    const has = new Map((await db.bookmarkTags.toArray()).map((row) => [keyOf(row), row]));
    const refused = new Set((await db.tagRejections.toArray()).map(keyOf));
    const inFile = new Set(file.bookmarks.map(({ id }) => id));
    // The rows of the file with the tags of the library.
    const ownRows = <Row extends TagRejection>(rows: Row[]) =>
      rows.flatMap((row) => {
        const tagId = idOf.get(row.tagId);
        return tagId !== undefined && inFile.has(row.bookmarkId) ? [{ ...row, tagId }] : [];
      });
    const tagRows = new Map<string, BookmarkTag>();
    for (const row of ownRows(file.bookmarkTags)) {
      const key = keyOf(row);
      const own = has.get(key);
      const joined = joinRows(row, own, row.tagId);
      // The user took it off after the export, or in this library.
      if (refused.has(key) || (own && own.auto === joined.auto)) continue;
      has.set(key, joined);
      tagRows.set(key, joined);
    }
    const refusals = ownRows(file.tagRejections).filter((row) => !has.has(keyOf(row)) && !refused.has(keyOf(row)));

    const retagged = new Set([...tagRows.values(), ...refusals].map(({ bookmarkId }) => bookmarkId).filter((id) => known.has(id)));
    return {
      counts: {
        bookmarks: fresh.length,
        tags: tags.length,
        notes: notes.length + fresh.filter(({ note }) => note !== '').length,
        retagged: retagged.size,
      },
      fresh,
      knownIds: [...known.keys()],
      notes,
      tags,
      tagRows: [...tagRows.values()],
      refusals,
    };
  });
}

// Adds what the library does not have, and deletes nothing.
export function importLibrary(db: LibraryDb, file: LibraryFile): Promise<ImportCounts> {
  const stores = [db.bookmarks, db.raw, db.texts, db.jobs, db.tags, db.bookmarkTags, db.tagRejections, db.proposals, db.pictures, db.meta];
  return db.transaction('rw', stores, async () => {
    const plan = await planImport(db, file);
    const { fresh } = plan;
    const freshIds = new Set(fresh.map(({ id }) => id));
    const ofFresh = <Row extends { bookmarkId: string }>(rows: Row[]) => rows.filter(({ bookmarkId }) => freshIds.has(bookmarkId));

    await db.bookmarks.bulkPut(fresh);
    for (const { id, note } of plan.notes) await db.bookmarks.update(id, { note });
    await db.raw.bulkPut(file.raw.filter(({ id }) => freshIds.has(id)));
    await db.pictures.bulkPut(ofFresh(file.pictures).map((row) => ({ ...row, data: fromBase64(row.data) })));
    if (fresh.length > 0) {
      const rev = await nextTextsRev(db);
      await db.texts.bulkPut([
        ...fresh.map((bookmark): TextRow => ({ bookmarkId: bookmark.id, source: 'main', text: mainText(bookmark), rev })),
        ...ofFresh(file.pictureTexts).map((row) => ({ ...row, rev })),
      ]);
      await saveTextsRev(db, rev);
    }

    // The user had these bookmarks before, and left some without a tag. `again` keeps Bookd from tagging those by itself.
    const waiting = (await db.jobs.bulkGet(plan.knownIds.map((id) => textJob(id, '').id))).flatMap((job) =>
      job?.state === 'pending' ? [job] : [],
    );
    await db.jobs.bulkPut([
      ...[...waiting, ...fresh.map(({ id, sortIndex }) => textJob(id, sortIndex))].map((job) => ({ ...job, again: true as const })),
      ...fresh.flatMap((bookmark) => (picturesOf(bookmark).length > 0 ? [imageJob(bookmark.id, bookmark.sortIndex)] : [])),
    ]);

    await db.tags.bulkAdd(plan.tags);
    await db.bookmarkTags.bulkPut(plan.tagRows);
    await db.tagRejections.bulkPut(plan.refusals);
    const dropped = await db.proposals.bulkGet(file.proposals.map(({ id }) => id));
    await db.proposals.bulkAdd(file.proposals.filter((_, i) => !dropped[i]));
    return plan.counts;
  });
}
