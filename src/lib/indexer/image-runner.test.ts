import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { NoAnswer } from '@/lib/images/fetch-picture';
import { NoReader } from '@/lib/images/text-reader';
import { makeEntry, makeMedia } from '@/lib/testing/make-post';
import { countImageJobs } from './image-jobs';
import { type ImageDrainDeps, WORDS_FOR_MEANING, drainImageJobs } from './image-runner';
import { PROBE_TEXT } from './runner';
import { axis } from './testing';

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;
const LONG = Array.from({ length: WORDS_FOR_MEANING }, (_, i) => `word${i}`).join(' ');
const address = (n: number) => `https://pbs.twimg.com/media/P${n}.jpg`;

async function libraryOf(userId: string, ns: number[]): Promise<LibraryDb> {
  const db = openLibrary(userId);
  const entries = ns.map((n) => makeEntry(n, { media: [{ ...makeMedia(), url: address(n) }] }));
  await savePage(db, { entries, unavailable: 0, unread: [], uncertain: false, bottomCursor: null }, quick);
  return db;
}

function tools<Over extends Partial<ImageDrainDeps>>(over: Over = {} as Over) {
  return {
    getPicture: vi.fn(async (url: string): Promise<Blob | null> => new Blob([url])),
    readText: vi.fn(async (_picture: Blob) => 'Raise your prices'),
    makeCopy: vi.fn(async (_picture: Blob) => ({ type: 'image/webp', data: new ArrayBuffer(1), width: 1, height: 1 })),
    embedPassage: vi.fn(async (_text: string) => axis(1)),
    onSaved: vi.fn(),
    shouldStop: () => false,
    textsWait: () => false,
    ...over,
  };
}
const textOf = async (db: LibraryDb, n: number) => (await db.texts.get([String(n), 'ocr:0']))?.text;

it('reads the pictures of every bookmark, the newest first', async () => {
  const db = await libraryOf('9700', [2, 1]);
  const t = tools();
  expect(await drainImageJobs(db, t)).toBe('done');
  expect(t.getPicture.mock.calls.map(([url]) => url)).toEqual([address(1), address(2)]);
  expect(await textOf(db, 1)).toBe('Raise your prices');
  expect(await db.pictures.count()).toBe(2);
  expect(await countImageJobs(db)).toBe(0);
});

it('gives a vector only to a text with enough words', async () => {
  const db = await libraryOf('9701', [1, 2]);
  const readText = vi.fn(async (picture: Blob) => ((await picture.text()) === address(1) ? LONG : 'Two words'));
  const t = tools({ readText });
  await drainImageJobs(db, t);
  expect(t.embedPassage.mock.calls).toEqual([[LONG]]);
  expect(t.onSaved.mock.calls).toEqual([
    [{ bookmarkId: '1', vectors: new Map([['ocr:0', axis(1)]]), kept: [] }],
    [{ bookmarkId: '2', vectors: new Map(), kept: [] }],
  ]);
});

it('leaves out a picture that X no longer has', async () => {
  const db = await libraryOf('9702', [1]);
  expect(await drainImageJobs(db, tools({ getPicture: async () => null }))).toBe('done');
  expect(await textOf(db, 1)).toBeUndefined();
  expect(await db.pictures.count()).toBe(0);
  expect(await countImageJobs(db)).toBe(0);
});

it('stops after three bookmarks with no answer, and counts no try while the network is away', async () => {
  const db = await libraryOf('9703', [1, 2, 3, 4, 5]);
  const getPicture = vi.fn(() => Promise.reject(new NoAnswer('offline', false)));
  expect(await drainImageJobs(db, tools({ getPicture }))).toBe('no answer');
  expect(getPicture).toHaveBeenCalledTimes(3);
  expect((await db.jobs.toArray()).every((job) => job.attempts === 0)).toBe(true);
  expect(await countImageJobs(db)).toBe(5);
});

it('counts a try for one picture with no answer when X answers for the next', async () => {
  const db = await libraryOf('9704', [1, 2]);
  const getPicture = (url: string) =>
    url === address(1) ? Promise.reject(new NoAnswer('timeout', false)) : Promise.resolve(new Blob([url]));
  expect(await drainImageJobs(db, tools({ getPicture }))).toBe('left');
  expect(await db.jobs.get('image:1')).toMatchObject({ state: 'pending', attempts: 1 });
  expect(await textOf(db, 2)).toBe('Raise your prices');
});

it('gives up a picture that X refuses in four runs, and stops after three of them', async () => {
  const db = await libraryOf('9711', [1]);
  const refuse = { getPicture: () => Promise.reject(new NoAnswer('403', true)) };
  const ends = [];
  for (let run = 0; run < 4; run += 1) ends.push(await drainImageJobs(db, tools(refuse)));
  expect(ends).toEqual(['left', 'left', 'left', 'done']);
  const many = await libraryOf('9712', [1, 2, 3, 4]);
  expect(await drainImageJobs(many, tools(refuse))).toBe('no answer');
  expect((await many.jobs.get('image:4'))!.attempts).toBe(0);
});

it('counts no try when the reader does not start', async () => {
  const db = await libraryOf('9713', [1, 2]);
  expect(await drainImageJobs(db, tools({ readText: () => Promise.reject(new NoReader('no file')) }))).toBe('no reader');
  expect((await db.jobs.toArray()).every((job) => job.attempts === 0)).toBe(true);
});

it('lets new texts go first, after the bookmark that it reads', async () => {
  const db = await libraryOf('9714', [1, 2]);
  let wait = false;
  const t = tools({ textsWait: () => wait, onSaved: vi.fn(() => void (wait = true)) });
  expect(await drainImageJobs(db, t)).toBe('stopped');
  expect(await countImageJobs(db)).toBe(1);
});

it('goes on after a picture that cannot be read, and gives it up after four runs', async () => {
  const db = await libraryOf('9705', [1, 2]);
  const readText = async (picture: Blob) => {
    if ((await picture.text()) === address(1)) throw new Error('not a picture');
    return 'Fine';
  };
  const ends = [];
  for (let run = 0; run < 4; run += 1) ends.push(await drainImageJobs(db, tools({ readText })));
  expect(ends).toEqual(['left', 'left', 'left', 'done']);
  expect(await textOf(db, 2)).toBe('Fine');
  expect((await db.jobs.get('image:1'))!.state).toBe('failed');
});

it('reports a broken model and keeps the job', async () => {
  const db = await libraryOf('9706', [1]);
  const embedPassage = () => Promise.reject(new Error('the model is broken'));
  expect(await drainImageJobs(db, tools({ readText: async () => LONG, embedPassage }))).toBe('broken');
  expect(await db.jobs.get('image:1')).toMatchObject({ state: 'pending', attempts: 0 });
});

it('keeps the words of a text that the model cannot take', async () => {
  const db = await libraryOf('9707', [1]);
  const embedPassage = async (text: string) => {
    if (text !== PROBE_TEXT) throw new Error('this text');
    return axis(0);
  };
  expect(await drainImageJobs(db, tools({ readText: async () => LONG, embedPassage }))).toBe('done');
  expect(await textOf(db, 1)).toBe(LONG);
  expect((await db.vectors.toArray()).filter((row) => row.source !== 'main')).toEqual([]);
});

it('stops between two pictures', async () => {
  const db = await libraryOf('9708', [1, 2]);
  let stop = false;
  const t = tools({ shouldStop: () => stop, onSaved: vi.fn(() => void (stop = true)) });
  expect(await drainImageJobs(db, t)).toBe('stopped');
  expect(await countImageJobs(db)).toBe(1);
});

it('asks X for no picture that is saved already', async () => {
  const db = await libraryOf('9709', [1]);
  await drainImageJobs(db, tools({ readText: async () => LONG }));
  await db.jobs.update('image:1', { state: 'pending' });
  const t = tools();
  expect(await drainImageJobs(db, t)).toBe('done');
  expect(t.getPicture).not.toHaveBeenCalled();
  expect(t.embedPassage).toHaveBeenCalledExactlyOnceWith(LONG);
  expect(await db.pictures.count()).toBe(1);
});

it('says that the disk is full', async () => {
  const db = await libraryOf('9710', [1]);
  vi.spyOn(db.pictures, 'put').mockImplementation(() => {
    throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  });
  expect(await drainImageJobs(db, tools())).toBe('storage');
});
