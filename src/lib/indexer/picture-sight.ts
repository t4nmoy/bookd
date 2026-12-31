import type { LibraryDb } from '@/lib/db/library';
import { PICTURE_MODEL } from '@/lib/embed/model';
import { pictureSource } from '@/lib/images/picture-text';
import type { SmallCopy } from '@/lib/images/small-copy';
import type { PictureRow, VectorRow } from '@/lib/model';
import { ModelBroken, isStorageFull, vectorOrNull } from './runner';

const BATCH_SIZE = 10;

// 'broken': the model fails. 'storage': the disk is full.
export type SightEnd = 'done' | 'stopped' | 'broken' | 'storage';

export interface SeenPicture {
  bookmarkId: string;
  n: number;
  data: Float32Array;
}

export interface SightDeps {
  embedPicture(copy: SmallCopy): Promise<Float32Array>;
  // A call that a working model answers.
  probe(): Promise<unknown>;
  // How many pictures the model has not seen yet.
  onLeft(count: number): void;
  onSaved(saved: SeenPicture[]): void;
  // Asked before each picture.
  shouldStop(): boolean;
}

interface Looked {
  row: PictureRow;
  // null: the model cannot take this picture.
  data: Float32Array | null;
}

function picturesNotSeen(db: LibraryDb): Promise<[string, number][]> {
  return db.transaction('r', [db.pictures, db.vectors], async () => {
    const vectors = await db.vectors.toCollection().primaryKeys();
    const seen = new Set(vectors.flatMap(([bookmarkId, source, model]) => (model === PICTURE_MODEL.id ? [`${bookmarkId}|${source}`] : [])));
    const pictures = await db.pictures.toCollection().primaryKeys();
    return pictures.filter(([bookmarkId, n]) => !seen.has(`${bookmarkId}|${pictureSource(n)}`));
  });
}

// An empty vector says that the model cannot take the picture, so that no later run tries it again.
const vectorRow = ({ row, data }: Looked): VectorRow => ({
  bookmarkId: row.bookmarkId,
  source: pictureSource(row.n),
  model: PICTURE_MODEL.id,
  index: 'image',
  textRev: 0,
  dims: PICTURE_MODEL.dims,
  data: data ?? new Float32Array(0),
});

// Returns the pictures that got their row: the library can have another picture in that place now, or none.
function save(db: LibraryDb, looked: Looked[]): Promise<Looked[]> {
  return db.transaction('rw', [db.pictures, db.vectors], async () => {
    const now = await db.pictures.bulkGet(looked.map(({ row }): [string, number] => [row.bookmarkId, row.n]));
    const current = looked.filter(({ row }, i) => now[i]?.url === row.url);
    await db.vectors.bulkPut(current.map(vectorRow));
    return current;
  });
}

// Shows the saved copies to the model that knows what a picture shows. X is not asked.
export async function lookAtPictures(db: LibraryDb, deps: SightDeps): Promise<SightEnd> {
  const keys = await picturesNotSeen(db);
  deps.onLeft(keys.length);
  try {
    for (let at = 0; at < keys.length; at += BATCH_SIZE) {
      const looked: Looked[] = [];
      for (const row of await db.pictures.bulkGet(keys.slice(at, at + BATCH_SIZE))) {
        if (deps.shouldStop()) return 'stopped';
        if (row) looked.push({ row, data: await vectorOrNull(() => deps.embedPicture(row), deps.probe) });
      }
      const saved = (await save(db, looked)).flatMap(({ row, data }) =>
        data === null ? [] : [{ bookmarkId: row.bookmarkId, n: row.n, data }],
      );
      if (saved.length > 0) deps.onSaved(saved);
      deps.onLeft(Math.max(0, keys.length - at - BATCH_SIZE));
    }
    return 'done';
  } catch (error) {
    if (deps.shouldStop()) return 'stopped';
    if (error instanceof ModelBroken) return 'broken';
    if (isStorageFull(error)) return 'storage';
    throw error;
  }
}
