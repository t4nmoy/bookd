import type { LibraryDb } from '@/lib/db/library';
import { listIds } from '@/lib/db/list';
import { type StartDownload, saveBlob } from '@/lib/media/download';
import type { Account } from '@/lib/model';
import { toBase64 } from './base64';
import { FILE_VERSION, type LibraryFile, fileName } from './library-file';

const present = <Row>(rows: (Row | undefined)[]): Row[] => rows.flatMap((row) => row ?? []);

// The content of the file, as the library is at one moment.
export function exportLibrary(db: LibraryDb, account: Account, now: number): Promise<string> {
  return db.transaction(
    'r',
    [db.bookmarks, db.tags, db.bookmarkTags, db.tagRejections, db.proposals, db.raw, db.pictures, db.texts],
    async () => {
      const goneIds = await listIds(db, 'gone');
      const gone = new Set(goneIds);
      const ofGone = <Key extends [string, ...unknown[]]>(keys: Key[]) => keys.filter(([bookmarkId]) => gone.has(bookmarkId));
      const pictures = present(await db.pictures.bulkGet(ofGone(await db.pictures.toCollection().primaryKeys())));
      const texts = present(
        await db.texts.bulkGet(ofGone(await db.texts.toCollection().primaryKeys()).filter(([, source]) => source !== 'main')),
      );
      const file: LibraryFile = {
        app: 'bookd',
        version: FILE_VERSION,
        savedAt: now,
        account,
        bookmarks: await db.bookmarks.toArray(),
        tags: await db.tags.toArray(),
        bookmarkTags: await db.bookmarkTags.toArray(),
        tagRejections: await db.tagRejections.toArray(),
        proposals: await db.proposals.filter(({ state }) => state === 'dropped').toArray(),
        raw: present(await db.raw.bulkGet(goneIds)),
        pictures: pictures.map((row) => ({ ...row, data: toBase64(row.data) })),
        pictureTexts: texts.map(({ bookmarkId, source, text }) => ({ bookmarkId, source, text })),
      };
      return JSON.stringify(file);
    },
  );
}

// Saves the file in the Downloads folder.
export async function saveLibraryFile(db: LibraryDb, account: Account, start: StartDownload, now: number): Promise<void> {
  const content = await exportLibrary(db, account, now);
  await saveBlob(new Blob([content], { type: 'application/json' }), fileName(account.handle, now), start);
  await db.meta.put({ key: 'exportedAt', value: now });
}

// null: never.
export async function lastExportAt(db: LibraryDb): Promise<number | null> {
  return (await db.meta.get('exportedAt'))?.value ?? null;
}
