import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { PICTURE_MODEL } from '@/lib/embed/model';
import type { SmallCopy } from '@/lib/images/small-copy';
import { type SightDeps, lookAtPictures } from './picture-sight';

const byte = (value: number) => new Uint8Array([value]).buffer;
const seen = (value: number) => new Float32Array(PICTURE_MODEL.dims).fill(value);

// Bookmark n has one picture, whose only byte is n.
async function libraryOf(userId: string, ns: number[]): Promise<LibraryDb> {
  const db = openLibrary(userId);
  await db.pictures.bulkPut(
    ns.map((n) => ({ bookmarkId: String(n), n: 0, url: `u${n}`, type: 'image/webp', data: byte(n), width: 1, height: 1 })),
  );
  return db;
}

function tools<Over extends Partial<SightDeps>>(over: Over = {} as Over) {
  return {
    embedPicture: vi.fn(async ({ data }: SmallCopy) => seen(new Uint8Array(data)[0]!)),
    probe: vi.fn(async (): Promise<unknown> => undefined),
    onLeft: vi.fn(),
    onSaved: vi.fn(),
    shouldStop: () => false,
    ...over,
  };
}
const rowsOf = (db: LibraryDb) => db.vectors.toArray();

it('gives each saved picture one vector, and looks at none a second time', async () => {
  const db = await libraryOf('9900', [1, 2]);
  const t = tools();
  expect(await lookAtPictures(db, t)).toBe('done');
  expect(await rowsOf(db)).toEqual(
    [1, 2].map((n) => ({
      bookmarkId: String(n),
      source: 'ocr:0',
      model: PICTURE_MODEL.id,
      index: 'image',
      textRev: 0,
      dims: PICTURE_MODEL.dims,
      data: seen(n),
    })),
  );
  expect(t.onSaved).toHaveBeenCalledExactlyOnceWith([1, 2].map((n) => ({ bookmarkId: String(n), n: 0, data: seen(n) })));
  expect(t.onLeft.mock.calls).toEqual([[2], [0]]);
  await db.pictures.put({ ...(await db.pictures.get(['1', 0]))!, n: 1, data: byte(3) });
  await lookAtPictures(db, t);
  expect(t.embedPicture).toHaveBeenCalledTimes(3);
});

it('leaves out a picture that the model cannot take, and does not try it again', async () => {
  const db = await libraryOf('9901', [1, 2]);
  const embedPicture = vi.fn(async ({ data }: SmallCopy) => {
    if (new Uint8Array(data)[0] === 1) throw new Error('not a picture');
    return seen(2);
  });
  const t = tools({ embedPicture });
  expect(await lookAtPictures(db, t)).toBe('done');
  expect(t.onSaved).toHaveBeenCalledExactlyOnceWith([{ bookmarkId: '2', n: 0, data: seen(2) }]);
  await lookAtPictures(db, t);
  expect(embedPicture).toHaveBeenCalledTimes(2);
});

it('stops when the model is broken, and saves nothing for the picture', async () => {
  const db = await libraryOf('9902', [1]);
  const fail = () => Promise.reject(new Error('broken'));
  expect(await lookAtPictures(db, tools({ embedPicture: fail, probe: fail }))).toBe('broken');
  expect(await rowsOf(db)).toEqual([]);
});

it('stops between two pictures', async () => {
  const db = await libraryOf('9903', [1, 2]);
  let stop = false;
  const embedPicture = async () => {
    stop = true;
    return seen(1);
  };
  expect(await lookAtPictures(db, tools({ embedPicture, shouldStop: () => stop }))).toBe('stopped');
  // The user turned the search off while the model had a picture: the model is gone, not broken.
  stop = false;
  const gone = () => {
    stop = true;
    return Promise.reject(new Error('The worker was stopped.'));
  };
  expect(await lookAtPictures(db, tools({ embedPicture: gone, probe: gone, shouldStop: () => stop }))).toBe('stopped');
});

it('saves no vector for a picture that changed or was removed meanwhile', async () => {
  const db = await libraryOf('9904', [1, 2]);
  const embedPicture = async ({ data }: SmallCopy) => {
    if (new Uint8Array(data)[0] === 1) await db.pictures.update(['1', 0], { url: 'other' });
    else await db.pictures.delete(['2', 0]);
    return seen(1);
  };
  const t = tools({ embedPicture });
  expect(await lookAtPictures(db, t)).toBe('done');
  expect(await rowsOf(db)).toEqual([]);
  expect(t.onSaved).not.toHaveBeenCalled();
});
