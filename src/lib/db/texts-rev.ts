import type { LibraryDb } from './library';

// Every change of the texts gets the next number, so that the search of the page reads only what is new.
export async function nextTextsRev(db: LibraryDb): Promise<number> {
  return ((await db.meta.get('textsRev'))?.value ?? 0) + 1;
}

export async function saveTextsRev(db: LibraryDb, rev: number): Promise<void> {
  await db.meta.put({ key: 'textsRev', value: rev });
}
