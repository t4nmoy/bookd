import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { finishFullSync, savePage, startFullSync } from '@/lib/db/save-page';
import { addTag, ensureTag, tagsOf } from '@/lib/db/tags';
import { TEXT_MODEL } from '@/lib/embed/model';
import { NoAnswer } from '@/lib/images/fetch-picture';
import type { VectorRow } from '@/lib/model';
import { unit } from '@/lib/tags/vectors';
import { makeEntry, makeMedia, makeParsedPage } from '@/lib/testing/make-post';
import { countImageJobs } from './image-jobs';
import { IDLE_CLOSE_MS, LOAD_SILENCE_MS, PROPOSED_KEY, createIndexer } from './indexer';
import { PROTOCOL, type ToDashboard } from './messages';
import { drainTextJobs } from './runner';
import { tagNew } from './tagging';
import { axis, fakeEmbedder, fakeSight } from './testing';

// The real reader, as a function that one test can wrap.
vi.mock('./runner', async (original) => {
  const real = await original<typeof import('./runner')>();
  return { ...real, drainTextJobs: vi.fn(real.drainTextJobs) };
});

// The real work after a read, as a function that one test can make fail.
vi.mock('./tagging', async (original) => {
  const real = await original<typeof import('./tagging')>();
  return { ...real, tagNew: vi.fn(real.tagNew) };
});

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;

function setup(vectors: Record<string, Float32Array> = {}, pause: () => Promise<void> = async () => {}) {
  const fake = fakeEmbedder(vectors);
  const seeing = fakeSight();
  const timers: { run(): void; ms: number }[] = [];
  // The time of every timer that was started, also of those that are cleared.
  const started: number[] = [];
  let closed = 0;
  const pictures = {
    get: vi.fn(async (url: string): Promise<Blob | null> => new Blob([url])),
    copy: async () => ({ type: 'image/webp', data: new ArrayBuffer(1), width: 1, height: 1 }),
    reader: { read: vi.fn(async (_picture: Blob) => ''), stop: vi.fn() },
  };
  const indexer = createIndexer({
    embedder: fake.embedder,
    sight: seeing.sight,
    pictures,
    open: openLibrary,
    close: () => {
      closed += 1;
    },
    setTimer: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      started.push(ms);
      return timer;
    },
    clearTimer: (handle) => {
      const at = timers.indexOf(handle as { run(): void; ms: number });
      if (at >= 0) timers.splice(at, 1);
    },
    now: () => 0,
    sleep: async () => {},
    pause,
  });
  const sent: ToDashboard[] = [];
  const states = () => sent.flatMap((message) => (message.type === 'state' ? [message.state] : []));
  const picturesOf = (id: number) => sent.flatMap((message) => (message.type === 'hits' && message.id === id ? [message.pictures] : []))[0];
  const hitsOf = (id: number) => sent.flatMap((message) => (message.type === 'hits' && message.id === id ? [message.hits] : []))[0];
  // undefined until the answer to request `id` is here.
  const organized = (id: number) =>
    sent.flatMap((message) => (message.type === 'organized' && message.id === id ? [message.answer] : []))[0];
  const splitOf = (id: number) => sent.flatMap((message) => (message.type === 'split' && message.id === id ? [message.answer] : []))[0];
  const dashboard = (userId: string) => {
    const link = indexer.connect((message) => sent.push(message));
    link.receive({ type: 'hello', userId });
    return link;
  };
  return {
    indexer,
    fake,
    seeing: seeing.state,
    pictures,
    timers,
    started,
    closed: () => closed,
    sent,
    states,
    hitsOf,
    picturesOf,
    organized,
    splitOf,
    dashboard,
  };
}
const read = (db: LibraryDb, count: number) => vi.waitFor(async () => expect(await db.vectors.count()).toBe(count));

it('reads the pending texts of a library and tells the dashboard', async () => {
  const db = openLibrary('940');
  await savePage(db, makeParsedPage([1, 2, 3]), quick);
  const t = setup();
  t.dashboard('940');
  await read(db, 3);
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'ready', download: null, full: false }));
  expect(t.states().map((state) => state.model)).toContain('loading');
  expect(t.states().at(-1)!.revision).toBeGreaterThan(t.states()[0]!.revision);
});

it('does not load the model with no dashboard and nothing to read, and closes after three idle minutes', async () => {
  const t = setup();
  await t.indexer.useLibrary('941');
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  expect(t.fake.state.loads).toBe(0);
  expect(t.timers[0]!.ms).toBe(IDLE_CLOSE_MS);
  t.timers[0]!.run();
  expect(t.closed()).toBe(1);
});

it('reads new texts with no dashboard and closes after that', async () => {
  const db = openLibrary('942');
  await savePage(db, makeParsedPage([1, 2]), quick);
  const t = setup();
  await t.indexer.useLibrary('942');
  await read(db, 2);
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  t.timers[0]!.run();
  expect(t.closed()).toBe(1);
});

it('stays open while a dashboard is connected', async () => {
  const t = setup();
  await t.indexer.useLibrary('943');
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  const link = t.dashboard('943');
  await vi.waitFor(() => expect(t.fake.state.loads).toBe(1));
  expect(t.timers).toHaveLength(0);
  link.disconnect();
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
});

it('answers a search from the vectors of the library', async () => {
  const db = openLibrary('944');
  await savePage(db, makeParsedPage([4, 1, 2]), quick);
  const t = setup({ sourdough: axis(1), postgres: axis(2) });
  const link = t.dashboard('944');
  await read(db, 3);
  link.receive({ type: 'search', id: 7, query: `  all about sourdough ${'x'.repeat(3_000)}` });
  await vi.waitFor(() => expect(t.hitsOf(7)).toBeDefined());
  expect(t.hitsOf(7)!.map((hit) => hit.bookmarkId)).toEqual(['4']);
  expect(t.hitsOf(7)![0]!.score).toBeCloseTo(1);
});

it('answers with every bookmark over the floor, however far it is under the best one', async () => {
  const db = openLibrary('953');
  await savePage(db, makeParsedPage([4, 1, 2]), quick);
  const near = new Float32Array(TEXT_MODEL.dims);
  near[1] = 0.8;
  near[2] = 0.6;
  const t = setup({ sourdough: axis(1), postgres: near });
  const link = t.dashboard('953');
  await read(db, 3);
  link.receive({ type: 'search', id: 3, query: 'sourdough' });
  await vi.waitFor(() => expect(t.hitsOf(3)).toBeDefined());
  expect(t.hitsOf(3)!.map((hit) => hit.bookmarkId)).toEqual(['4', '1']);
});

it('leaves out a bookmark that is over the floor and lost in the crowd of a large library', async () => {
  const db = openLibrary('958');
  const row = (bookmarkId: string, score: number): VectorRow => {
    const data = new Float32Array(TEXT_MODEL.dims);
    data[1] = score;
    data[2] = Math.sqrt(1 - score * score);
    return { bookmarkId, source: 'main', model: TEXT_MODEL.id, index: 'text', textRev: 1, dims: TEXT_MODEL.dims, data };
  };
  // 60 bookmarks that score from 0.62 to 0.65 for the search, and one that scores 0.9.
  await db.vectors.bulkPut([...Array.from({ length: 60 }, (_, i) => row(String(i + 1), 0.62 + i * 0.0005)), row('99', 0.9)]);
  const t = setup({ sourdough: axis(1) });
  const link = t.dashboard('958');
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'ready' }));
  link.receive({ type: 'search', id: 5, query: 'sourdough' });
  await vi.waitFor(() => expect(t.hitsOf(5)).toBeDefined());
  expect(t.hitsOf(5)!.map((hit) => hit.bookmarkId)).toEqual(['99']);
});

it('has no answer for a search before the model is ready', async () => {
  const t = setup();
  t.fake.state.failLoad = true;
  const link = t.dashboard('945');
  link.receive({ type: 'search', id: 1, query: 'sourdough' });
  await vi.waitFor(() => expect(t.hitsOf(1)).toBeNull());
});

it('says when the model did not load, and loads it when the network is back', async () => {
  const db = openLibrary('946');
  await savePage(db, makeParsedPage([1]), quick);
  const t = setup();
  t.fake.state.failLoad = true;
  t.dashboard('946');
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'error', download: null }));
  t.fake.state.failLoad = false;
  t.indexer.retry();
  await read(db, 1);
  expect(t.states().at(-1)!.model).toBe('ready');
});

it('starts a new worker when the model stops working', async () => {
  const db = openLibrary('947');
  await savePage(db, makeParsedPage([1, 2]), quick);
  const t = setup();
  t.fake.state.failPassage = true;
  t.dashboard('947');
  await vi.waitFor(() => expect(t.states().at(-1)!.model).toBe('error'));
  expect(t.fake.state.stops).toBe(1);
  expect((await db.jobs.toArray()).map((job) => job.attempts)).toEqual([0, 0]);
  t.fake.state.failPassage = false;
  await t.indexer.useLibrary('947');
  await read(db, 2);
  expect(t.fake.state.loads).toBe(2);
});

it('says when the disk is full and still answers a search', async () => {
  const db = openLibrary('948');
  await savePage(db, makeParsedPage([1]), quick);
  vi.spyOn(db.vectors, 'bulkPut').mockRejectedValue(new DOMException('The disk is full', 'QuotaExceededError'));
  const t = setup();
  const link = t.dashboard('948');
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'ready', full: true }));
  link.receive({ type: 'search', id: 2, query: 'anything' });
  await vi.waitFor(() => expect(t.hitsOf(2)).toEqual([]));
});

it('changes to the library of another account', async () => {
  const first = openLibrary('949');
  const second = openLibrary('950');
  await savePage(first, makeParsedPage([4]), quick);
  await savePage(second, makeParsedPage([1]), quick);
  const t = setup({ sourdough: axis(1), postgres: axis(2) });
  const link = t.dashboard('949');
  await read(first, 1);
  await t.indexer.useLibrary('950');
  await read(second, 1);
  link.receive({ type: 'search', id: 1, query: 'sourdough' });
  link.receive({ type: 'search', id: 2, query: 'postgres' });
  await vi.waitFor(() => expect(t.hitsOf(2)).toBeDefined());
  expect(t.hitsOf(1)).toEqual([]);
  expect(t.hitsOf(2)!.map((hit) => hit.bookmarkId)).toEqual(['1']);
});

it('shows the download of the model', async () => {
  const t = setup();
  t.fake.state.progress = [0.25, 0.5];
  t.dashboard('951');
  await vi.waitFor(() => expect(t.states().at(-1)!.model).toBe('ready'));
  expect(
    t
      .states()
      .filter((state) => state.model === 'loading')
      .map((state) => state.download),
  ).toEqual([null, 0.25, 0.5]);
  expect(t.timers.filter((timer) => timer.ms === LOAD_SILENCE_MS)).toEqual([]);
});

it('gives up a load of the model that stands still, and loads again at the next call', async () => {
  const db = openLibrary('954');
  await savePage(db, makeParsedPage([1]), quick);
  const t = setup();
  t.fake.state.stallLoad = true;
  t.fake.state.progress = [0.25, 0.5];
  t.dashboard('954');
  // With the library open, nothing but the end of the wait can change the state.
  await t.indexer.useLibrary('954');
  expect(t.states().at(-1)).toMatchObject({ model: 'loading', download: 0.5 });
  // The start of the load and each of the two signs of life started the wait again. One wait is left.
  expect(t.started.filter((ms) => ms === LOAD_SILENCE_MS)).toHaveLength(3);
  const waits = t.timers.filter((timer) => timer.ms === LOAD_SILENCE_MS);
  expect(waits).toHaveLength(1);
  waits[0]!.run();
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'error', download: null }));
  expect(t.fake.state.stops).toBe(1);
  t.fake.state.stallLoad = false;
  t.indexer.retry();
  await read(db, 1);
  expect(t.states().at(-1)!.model).toBe('ready');
});

it('reads the texts that a sync saves later, and makes the vectors of an older model again', async () => {
  const db = openLibrary('952');
  await savePage(db, makeParsedPage([2]), quick);
  await db.vectors.put({
    bookmarkId: '2',
    source: 'main',
    model: 'text:older',
    index: 'text',
    textRev: 1,
    dims: TEXT_MODEL.dims,
    data: axis(3),
  });
  await db.jobs.update('text:2', { state: 'done' });
  const t = setup();
  t.dashboard('952');
  await vi.waitFor(async () => expect((await db.vectors.toCollection().primaryKeys()).map((key) => key[2])).toEqual([TEXT_MODEL.id]));
  await savePage(db, makeParsedPage([1]), { ...quick, now: 2 });
  await t.indexer.useLibrary('952');
  await read(db, 2);
});

it('stops the reading of a library when the account changes, and goes on with it later', async () => {
  const first = openLibrary('955');
  const second = openLibrary('956');
  await savePage(first, makeParsedPage([1, 2, 3]), quick);
  await savePage(second, makeParsedPage([4]), quick);
  const t = setup();
  let release = () => {};
  t.fake.state.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.dashboard('955');
  await vi.waitFor(() => expect(t.fake.state.passages).toBe(1));
  const changed = t.indexer.useLibrary('956');
  await new Promise((resolve) => setTimeout(resolve, 0));
  t.fake.state.hold = null;
  release();
  await changed;
  await read(second, 1);
  expect(await first.vectors.count()).toBe(1);
  await t.indexer.useLibrary('955');
  await read(first, 3);
});

it('reads a text that arrives just after the last look of the reader', async () => {
  const db = openLibrary('957');
  await savePage(db, makeParsedPage([1]), quick);
  const t = setup();
  const real = vi.mocked(drainTextJobs).getMockImplementation()!;
  vi.mocked(drainTextJobs).mockImplementationOnce(async (library, deps) => {
    const end = await real(library, deps);
    // The reader found no more job. Now a sync saves a page and calls for work, before the reader is gone.
    await savePage(library, makeParsedPage([2]), { ...quick, now: 2 });
    await t.indexer.useLibrary('957');
    return end;
  });
  await t.indexer.useLibrary('957');
  await read(db, 2);
});

it('forgets the vectors of removed bookmarks', async () => {
  const db = openLibrary('960');
  await savePage(db, makeParsedPage([4, 1, 2]), quick);
  const t = setup({ sourdough: axis(1), postgres: axis(2) });
  const link = t.dashboard('960');
  await read(db, 3);
  const found = async (id: number) => {
    link.receive({ type: 'search', id, query: 'sourdough' });
    await vi.waitFor(() => expect(t.hitsOf(id)).toBeDefined());
    return t.hitsOf(id)!.map((hit) => hit.bookmarkId);
  };
  expect(await found(1)).toEqual(['4']);
  const revision = t.states().at(-1)!.revision;
  // The library of another account is not open here, so nothing is forgotten for it.
  link.receive({ type: 'forget', userId: '961', bookmarkIds: ['4'] });
  expect(await found(2)).toEqual(['4']);
  expect(t.states().at(-1)!.revision).toBe(revision);
  link.receive({ type: 'forget', userId: '960', bookmarkIds: ['4'] });
  expect(t.states().at(-1)!.revision).toBe(revision + 1);
  expect(await found(3)).toEqual([]);
});

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ids = (...ns: number[]) => ns.map(String);

// What the fake model gives the text of each bookmark from 1 to count: a vector of its own, or the vector of the one subject.
// The `loose` bookmarks say more of their own than the others of the subject.
function vectorsFor(count: number, subject: number[], loose: number[] = []): Record<string, Float32Array> {
  const vectors: Record<string, Float32Array> = {};
  for (const n of range(1, count)) {
    const vector = axis(subject.includes(n) ? 700 : n);
    if (subject.includes(n)) vector[n] = loose.includes(n) ? 0.3 : 0.1;
    vectors[`Post ${n} about`] = unit(vector);
  }
  return vectors;
}

async function afterAFullSync(userId: string, ns: number[]): Promise<LibraryDb> {
  const db = openLibrary(userId);
  await startFullSync(db, 1);
  await savePage(db, makeParsedPage(ns), { mode: 'full', cursorAfter: null, now: 1 });
  await finishFullSync(db, 2);
  return db;
}

it('a bookmark that is read gets the tag that it is close to', async () => {
  const db = await afterAFullSync('970', range(1, 60));
  const t = setup(vectorsFor(61, [...range(1, 8), 61], [1, 2, 3]));
  t.dashboard('970');
  await read(db, 60);
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  await savePage(db, makeParsedPage([61]), { ...quick, now: 2 });
  await t.indexer.useLibrary('970');
  await vi.waitFor(async () => expect(await tagsOf(db, '61')).toEqual([{ bookmarkId: '61', tagId: tag.id, auto: true }]));
  // Bookmark 4 has the subject too. It was read before the tag was there, so it waits for "Tag the untagged".
  expect(await tagsOf(db, '4')).toEqual([]);
});

it('proposes tags by itself, after a full sync and with every text read', async () => {
  const db = await afterAFullSync('971', range(1, 60));
  const t = setup(vectorsFor(60, range(1, 6)));
  t.dashboard('971');
  await vi.waitFor(async () => expect(await db.proposals.toArray()).toMatchObject([{ state: 'open', nameFrom: 'words' }]));
  expect((await db.proposals.toArray())[0]!.bookmarkIds.sort()).toEqual(ids(...range(1, 6)).sort());
  expect(await db.meta.get(PROPOSED_KEY)).toBeDefined();
});

it('does not propose by itself before a full sync has finished, and does it at the wake after one', async () => {
  const db = openLibrary('972');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 6)));
  const link = t.dashboard('972');
  await read(db, 60);
  // The work on tags runs one job at a time: this answer comes after a run of proposals that started by itself.
  link.receive({ type: 'tag-untagged', id: 1, userId: '972' });
  await vi.waitFor(() => expect(t.organized(1)).toBeDefined());
  expect(await db.proposals.count()).toBe(0);
  expect(await db.meta.get(PROPOSED_KEY)).toBeUndefined();
  await startFullSync(db, 5);
  await finishFullSync(db, 6);
  await t.indexer.useLibrary('972');
  await vi.waitFor(async () => expect(await db.proposals.count()).toBe(1));
});

it('does not propose by itself a second time', async () => {
  const db = await afterAFullSync('973', range(1, 60));
  const t = setup(vectorsFor(66, range(61, 66)));
  const link = t.dashboard('973');
  await vi.waitFor(async () => expect(await db.meta.get(PROPOSED_KEY)).toBeDefined());
  expect(await db.proposals.count()).toBe(0);
  // Six new bookmarks of one subject.
  await savePage(db, makeParsedPage(range(61, 66)), { ...quick, now: 3 });
  await t.indexer.useLibrary('973');
  await read(db, 66);
  link.receive({ type: 'tag-untagged', id: 1, userId: '973' });
  await vi.waitFor(() => expect(t.organized(1)).toBeDefined());
  expect(await db.proposals.count()).toBe(0);
  // The user asks for them.
  link.receive({ type: 'propose', id: 2, userId: '973' });
  await vi.waitFor(() => expect(t.organized(2)).toEqual({ count: 1, few: false }));
});

it('answers "propose" with the number of proposals, and does not propose by itself after that', async () => {
  const db = openLibrary('974');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 6)));
  const link = t.dashboard('974');
  await read(db, 60);
  link.receive({ type: 'propose', id: 3, userId: '974' });
  await vi.waitFor(() => expect(t.organized(3)).toEqual({ count: 1, few: false }));
  expect(await db.proposals.count()).toBe(1);
  expect(await db.meta.get(PROPOSED_KEY)).toBeDefined();
});

it('answers "tag-untagged" with the number of bookmarks that got a tag', async () => {
  const db = openLibrary('975');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 8), [1, 2, 3]));
  const link = t.dashboard('975');
  await read(db, 60);
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  link.receive({ type: 'tag-untagged', id: 4, userId: '975' });
  await vi.waitFor(() => expect(t.organized(4)).toEqual({ count: 5, few: false }));
  expect(await tagsOf(db, '8')).toEqual([{ bookmarkId: '8', tagId: tag.id, auto: true }]);
});

it('says that the library is too small for proposals, and tries again by itself later', async () => {
  const db = await afterAFullSync('976', range(1, 10));
  const t = setup(vectorsFor(10, range(1, 6)));
  const link = t.dashboard('976');
  await read(db, 10);
  link.receive({ type: 'propose', id: 5, userId: '976' });
  await vi.waitFor(() => expect(t.organized(5)).toEqual({ count: 0, few: 'library' }));
  expect(await db.meta.get(PROPOSED_KEY)).toBeUndefined();
});

it('has no answer for the library of another account', async () => {
  const db = openLibrary('977');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 6)));
  const link = t.dashboard('977');
  await read(db, 60);
  link.receive({ type: 'propose', id: 6, userId: '978' });
  await vi.waitFor(() => expect(t.organized(6)).toBeNull());
  expect(await db.proposals.count()).toBe(0);
});

it('goes on when the tagging after a read fails', async () => {
  const db = await afterAFullSync('979', range(1, 40));
  vi.mocked(tagNew).mockRejectedValueOnce(new Error('The disk is full.'));
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const t = setup();
  t.dashboard('979');
  await read(db, 40);
  await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
  expect(t.states().at(-1)).toMatchObject({ model: 'ready', full: false });
});

it('does not close while it groups', async () => {
  const db = await afterAFullSync('980', range(1, 60));
  let waiting: (() => void) | null = null;
  const t = setup(vectorsFor(60, range(1, 6)), () => new Promise<void>((resolve) => (waiting = resolve)));
  await t.indexer.useLibrary('980');
  await read(db, 60);
  // The grouping stands at its first pause. No dashboard is connected and nothing waits to be read.
  await vi.waitFor(() => expect(waiting).not.toBeNull());
  expect(t.timers).toHaveLength(0);
  while ((await db.proposals.count()) === 0) {
    waiting!();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await vi.waitFor(() => expect(t.timers.map((timer) => timer.ms)).toEqual([IDLE_CLOSE_MS]));
});

// The IDs that each call of tagNew got.
const tagNewCalls = () => vi.mocked(tagNew).mock.calls.map((call) => [...call[2]].sort((a, b) => Number(a) - Number(b)));

it('tags the bookmarks of a read once, when every text is read', async () => {
  const db = await afterAFullSync('981', range(1, 60));
  const t = setup(vectorsFor(100, [...range(1, 8), 61, 100], [1, 2, 3]));
  t.dashboard('981');
  await read(db, 60);
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  vi.mocked(tagNew).mockClear();
  // 40 new bookmarks: the reader takes them in three batches.
  await savePage(db, makeParsedPage(range(61, 100)), { ...quick, now: 3 });
  await t.indexer.useLibrary('981');
  await vi.waitFor(async () => expect(await tagsOf(db, '100')).toEqual([{ bookmarkId: '100', tagId: tag.id, auto: true }]));
  expect(await tagsOf(db, '61')).toEqual([{ bookmarkId: '61', tagId: tag.id, auto: true }]);
  expect(tagNewCalls()).toEqual([ids(...range(61, 100))]);
});

it('gives no tag by itself before a full sync has finished, and gives it at the wake after one', async () => {
  const db = openLibrary('982');
  await startFullSync(db, 1);
  await savePage(db, makeParsedPage(range(1, 60)), { mode: 'full', cursorAfter: 'more', now: 1 });
  const t = setup(vectorsFor(61, [...range(1, 8), 61], [1, 2, 3]));
  await t.indexer.useLibrary('982');
  await read(db, 60);
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  await savePage(db, makeParsedPage([61]), { mode: 'full', cursorAfter: null, now: 2 });
  await t.indexer.useLibrary('982');
  await read(db, 61);
  // Nothing is left to do: the timer of the idle close runs.
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  expect(await tagsOf(db, '61')).toEqual([]);
  await finishFullSync(db, 3);
  await t.indexer.useLibrary('982');
  // Every bookmark that was read before the end of the first full sync is new then.
  await vi.waitFor(async () => expect(await tagsOf(db, '61')).toEqual([{ bookmarkId: '61', tagId: tag.id, auto: true }]));
  expect(await tagsOf(db, '4')).toEqual([{ bookmarkId: '4', tagId: tag.id, auto: true }]);
});

it('a text that is read again for a new model gets no tag by itself', async () => {
  const db = await afterAFullSync('983', range(1, 60));
  // An older model read every text, and the user made a tag of three bookmarks.
  await db.vectors.bulkPut(
    range(1, 60).map((n): VectorRow => ({
      bookmarkId: String(n),
      source: 'main',
      model: 'text:older',
      index: 'text',
      textRev: 1,
      dims: TEXT_MODEL.dims,
      data: axis(n),
    })),
  );
  await db.jobs.toCollection().modify({ state: 'done' });
  await db.meta.put({ key: PROPOSED_KEY, value: 1 });
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  vi.mocked(tagNew).mockClear();
  const t = setup(vectorsFor(60, range(1, 8), [1, 2, 3]));
  await t.indexer.useLibrary('983');
  await vi.waitFor(async () =>
    expect((await db.vectors.toCollection().primaryKeys()).filter((key) => key[2] === TEXT_MODEL.id)).toHaveLength(60),
  );
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  expect(tagNewCalls().flat()).toEqual([]);
  expect(await tagsOf(db, '4')).toEqual([]);
  expect((await db.jobs.toArray()).filter((job) => job.again)).toEqual([]);
  // A bookmark that a later sync brings is new.
  await savePage(db, makeParsedPage([61]), { ...quick, now: 4 });
  await t.indexer.useLibrary('983');
  await vi.waitFor(() => expect(tagNewCalls()).toEqual([['61']]));
});

it('does not carry the new bookmarks of one account over to another', async () => {
  const vectors = vectorsFor(60, range(1, 8), [1, 2, 3]);
  // Account 984: its first full sync has not finished, so its 60 bookmarks wait for their tags.
  const first = openLibrary('984');
  await startFullSync(first, 1);
  await savePage(first, makeParsedPage(range(1, 60)), { mode: 'full', cursorAfter: 'more', now: 1 });
  // Account 985 has the same posts. They were read long ago, and the user made a tag of three of them.
  const second = await afterAFullSync('985', range(1, 60));
  await second.vectors.bulkPut(
    range(1, 60).map((n): VectorRow => ({
      bookmarkId: String(n),
      source: 'main',
      model: TEXT_MODEL.id,
      index: 'text',
      textRev: 1,
      dims: TEXT_MODEL.dims,
      data: vectors[`Post ${n} about`]!,
    })),
  );
  await second.jobs.toCollection().modify({ state: 'done' });
  await second.meta.put({ key: PROPOSED_KEY, value: 1 });
  const tag = (await ensureTag(second, 'Bread'))!;
  await addTag(second, ids(1, 2, 3), tag.id);
  vi.mocked(tagNew).mockClear();
  const t = setup(vectors);
  await t.indexer.useLibrary('984');
  await read(first, 60);
  await t.indexer.useLibrary('985');
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  expect(tagNewCalls()).toEqual([]);
  expect(await tagsOf(second, '4')).toEqual([]);
});

it('answers "split" with the short tags that the bookmarks of a tag would get', async () => {
  const db = openLibrary('1020');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 6)));
  const link = t.dashboard('1020');
  await read(db, 60);
  const tag = (await ensureTag(db, 'a long tag name'))!;
  await addTag(db, ids(...range(1, 6)), tag.id);
  link.receive({ type: 'split', id: 7, userId: '1020', tagId: tag.id });
  await vi.waitFor(() => expect(t.splitOf(7)).toBeDefined());
  expect(t.splitOf(7)).toMatchObject({ count: 6, main: { name: expect.any(String) }, extras: [] });
  expect(t.fake.state.words.length).toBeGreaterThan(0);
  // The answer is a preview: the tag is as it was.
  expect(await db.tags.toArray()).toEqual([{ id: tag.id, name: 'a long tag name', color: 0 }]);
  expect(await db.bookmarkTags.count()).toBe(6);
  // No answer for the library of another account, and none for a tag that is gone.
  link.receive({ type: 'split', id: 8, userId: '1021', tagId: tag.id });
  await vi.waitFor(() => expect(t.splitOf(8)).toBeNull());
  link.receive({ type: 'split', id: 9, userId: '1020', tagId: 'no-such-tag' });
  await vi.waitFor(() => expect(t.splitOf(9)).toBeNull());
});

it('says in its state which requests it knows', async () => {
  const t = setup();
  t.dashboard('1050');
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'ready' }));
  expect(PROTOCOL).toBeGreaterThanOrEqual(2);
  expect(t.states().map((state) => state.protocol)).toEqual(t.states().map(() => PROTOCOL));
});

it('does no work for a request that it does not know', async () => {
  const db = openLibrary('1051');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 8), [1, 2, 3]));
  const link = t.dashboard('1051');
  await read(db, 60);
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  // A dashboard of a later build can send such a request.
  link.receive({ type: 'merge-preview', id: 5, userId: '1051' } as never);
  link.receive({ type: 'tag-untagged', id: 6, userId: '1051' });
  // The jobs for tags run in turn: the five bookmarks are still without a tag when the second request runs.
  await vi.waitFor(() => expect(t.organized(6)).toEqual({ count: 5, few: false }));
  expect(t.sent.some((message) => message.type !== 'state' && message.id === 5)).toBe(false);
});

// A library of 60 bookmarks whose texts were read before, and a model whose load waits until `loaded` is called.
async function whileTheModelLoads(userId: string) {
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const vectors = vectorsFor(60, range(1, 6));
  await db.vectors.bulkPut(
    range(1, 60).map((n): VectorRow => ({
      bookmarkId: String(n),
      source: 'main',
      model: TEXT_MODEL.id,
      index: 'text',
      textRev: 1,
      dims: TEXT_MODEL.dims,
      data: vectors[`Post ${n} about`]!,
    })),
  );
  await db.jobs.toCollection().modify({ state: 'done' });
  const t = setup(vectors);
  let loaded: () => void = () => {};
  t.fake.state.holdLoad = new Promise<void>((resolve) => {
    loaded = resolve;
  });
  const link = t.dashboard(userId);
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ model: 'loading' }));
  return { db, t, link, loaded: () => loaded() };
}

it('a run of proposals that comes while the model loads waits for the model', async () => {
  const { t, link, loaded } = await whileTheModelLoads('1022');
  link.receive({ type: 'propose', id: 1, userId: '1022' });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(t.organized(1)).toBeUndefined();
  expect(t.fake.state.words).toEqual([]);
  loaded();
  await vi.waitFor(() => expect(t.organized(1)).toEqual({ count: 1, few: false }));
  expect(t.fake.state.words.length).toBeGreaterThan(0);
});

it('a split that comes while the model loads waits for the model', async () => {
  const { db, t, link, loaded } = await whileTheModelLoads('1052');
  const tag = (await ensureTag(db, 'a long tag name'))!;
  await addTag(db, ids(...range(1, 6)), tag.id);
  link.receive({ type: 'split', id: 1, userId: '1052', tagId: tag.id });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(t.splitOf(1)).toBeUndefined();
  expect(t.fake.state.words).toEqual([]);
  loaded();
  await vi.waitFor(() => expect(t.splitOf(1)).toMatchObject({ count: 6 }));
  expect(t.fake.state.words.length).toBeGreaterThan(0);
});

it('a run of proposals has no answer when the model gives no word, and the next run asks again', async () => {
  const db = openLibrary('1023');
  await savePage(db, makeParsedPage(range(1, 60)), quick);
  const t = setup(vectorsFor(60, range(1, 6)));
  const link = t.dashboard('1023');
  await read(db, 60);
  t.fake.state.failWords = true;
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  link.receive({ type: 'propose', id: 2, userId: '1023' });
  await vi.waitFor(() => expect(t.organized(2)).toBeNull());
  expect(logged).toHaveBeenCalledTimes(1);
  expect(await db.proposals.count()).toBe(0);
  expect(await db.meta.get(PROPOSED_KEY)).toBeUndefined();
  t.fake.state.failWords = false;
  link.receive({ type: 'propose', id: 3, userId: '1023' });
  await vi.waitFor(() => expect(t.organized(3)).toEqual({ count: 1, few: false }));
});

const TWENTY_WORDS = Array.from({ length: 20 }, (_, i) => `pricing${i}`).join(' ');
const pageWithPictures = (ns: number[]) => ({ ...makeParsedPage([]), entries: ns.map((n) => makeEntry(n, { media: [makeMedia()] })) });

it('reads the pictures when every text is read, and answers a search from their text', async () => {
  const db = openLibrary('9801');
  await savePage(db, pageWithPictures([1]), quick);
  const t = setup({ pricing: axis(1), Post: axis(2) });
  t.pictures.reader.read.mockImplementation(async () => {
    expect(await db.vectors.get(['1', 'main', TEXT_MODEL.id])).toBeDefined();
    return TWENTY_WORDS;
  });
  const link = t.dashboard('9801');
  await vi.waitFor(async () => expect(await countImageJobs(db)).toBe(0));
  await vi.waitFor(() => expect(t.pictures.reader.stop).toHaveBeenCalled());
  link.receive({ type: 'search', id: 1, query: 'pricing' });
  await vi.waitFor(() => expect(t.hitsOf(1)).toEqual([{ bookmarkId: '1', score: 1, picture: 0 }]));
});

it('reads the pictures that wait with no dashboard, and closes after that', async () => {
  const db = openLibrary('9802');
  await savePage(db, pageWithPictures([1, 2]), quick);
  await db.jobs.where('id').startsWith('text:').modify({ state: 'done' });
  const t = setup();
  await t.indexer.useLibrary('9802');
  await vi.waitFor(async () => expect(await countImageJobs(db)).toBe(0));
  await vi.waitFor(() => expect(t.timers.map((timer) => timer.ms)).toEqual([IDLE_CLOSE_MS]));
});

it('says when X gives no pictures, and asks again when the network is back', async () => {
  const db = openLibrary('9803');
  await savePage(db, pageWithPictures([1]), quick);
  const t = setup();
  t.pictures.get.mockRejectedValueOnce(new NoAnswer('offline', false));
  t.dashboard('9803');
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ noPictures: true }));
  expect(await countImageJobs(db)).toBe(1);
  t.indexer.retry();
  await vi.waitFor(async () => expect(await countImageJobs(db)).toBe(0));
  await vi.waitFor(() => expect(t.states().at(-1)).toMatchObject({ noPictures: false }));
});

it('reads new texts between two bookmarks with pictures', async () => {
  const db = openLibrary('9804');
  await savePage(db, pageWithPictures([1, 2]), quick);
  const t = setup();
  const order: string[] = [];
  t.pictures.reader.read.mockImplementation(async () => {
    if (order.length === 0) {
      await savePage(db, makeParsedPage([3]), quick);
      await t.indexer.useLibrary('9804');
    }
    order.push((await db.vectors.get(['3', 'main', TEXT_MODEL.id])) ? 'text 3 is read' : 'text 3 waits');
    return '';
  });
  t.dashboard('9804');
  await vi.waitFor(() => expect(order).toEqual(['text 3 waits', 'text 3 is read']));
});

const withPicture = (n: number) => makeEntry(n, { media: [{ ...makeMedia(), url: `https://pbs.twimg.com/media/P${n}.jpg` }] });

it('looks at the saved pictures only after the user asks for it, and answers a search from what they show', async () => {
  const db = openLibrary('9950');
  await savePage(db, { ...makeParsedPage([]), entries: [withPicture(1), makeEntry(2), withPicture(3)] }, quick);
  const t = setup();
  const link = t.dashboard('9950');
  await vi.waitFor(async () => expect(await countImageJobs(db)).toBe(0));
  await vi.waitFor(() => expect(t.pictures.reader.stop).toHaveBeenCalled());
  link.receive({ type: 'search', id: 1, query: 'a map' });
  await vi.waitFor(() => expect(t.hitsOf(1)).toBeDefined());
  expect(t.picturesOf(1)).toBeNull();
  expect(t.seeing).toMatchObject({ loads: 0, looks: 0 });
  expect(t.states().at(-1)!.sight).toEqual({ model: 'off', download: null, left: 0 });

  t.seeing.progress = [0.4];
  link.receive({ type: 'sight', on: true });
  await vi.waitFor(() => expect(t.seeing.looks).toBe(2));
  await vi.waitFor(() => expect(t.states().at(-1)!.sight).toEqual({ model: 'ready', download: null, left: 0 }));
  expect(t.states().map((state) => state.sight!.download)).toContain(0.4);
  expect(t.states().map((state) => state.sight!.left)).toContain(2);
  link.receive({ type: 'search', id: 2, query: 'a map' });
  await vi.waitFor(() => expect(t.picturesOf(2)).toHaveLength(2));
  expect(t.picturesOf(2)!.map(({ bookmarkId, picture }) => [bookmarkId, picture])).toEqual([
    ['1', 0],
    ['3', 0],
  ]);

  link.receive({ type: 'forget', userId: '9950', bookmarkIds: ['1'] });
  link.receive({ type: 'search', id: 3, query: 'a map' });
  await vi.waitFor(() => expect(t.picturesOf(3)).toHaveLength(1));
  // A second dashboard with the same wish starts nothing.
  t.dashboard('9950').receive({ type: 'sight', on: true });
  expect(t.seeing.loads).toBe(1);
});

it('frees the model that sees pictures when the user turns it off, also in the middle of its load', async () => {
  const t = setup();
  const link = t.dashboard('9951');
  link.receive({ type: 'sight', on: false });
  expect(t.seeing.stops).toBe(0);
  t.seeing.hold = true;
  link.receive({ type: 'sight', on: true });
  await vi.waitFor(() => expect(t.states().at(-1)!.sight!.model).toBe('loading'));
  link.receive({ type: 'sight', on: false });
  await vi.waitFor(() => expect(t.states().at(-1)!.sight).toEqual({ model: 'off', download: null, left: 0 }));
  expect(t.seeing.stops).toBe(1);
  t.seeing.hold = false;
  link.receive({ type: 'sight', on: true });
  await vi.waitFor(() => expect(t.states().at(-1)!.sight!.model).toBe('ready'));
});

it('says when the model that sees pictures does not load or breaks, and tries again when the network is back', async () => {
  const db = openLibrary('9952');
  await savePage(db, { ...makeParsedPage([]), entries: [withPicture(1)] }, quick);
  const t = setup();
  t.seeing.failLoad = true;
  const link = t.dashboard('9952');
  link.receive({ type: 'sight', on: true });
  await vi.waitFor(() => expect(t.states().at(-1)!.sight!.model).toBe('error'));
  await vi.waitFor(async () => expect(await countImageJobs(db)).toBe(0));
  await vi.waitFor(() => expect(t.states().at(-1)!.model).toBe('ready'));
  t.seeing.failLoad = false;
  t.seeing.broken = true;
  t.indexer.retry();
  await vi.waitFor(() => expect(t.seeing.stops).toBe(1));
  await vi.waitFor(() => expect(t.states().at(-1)!.sight!.model).toBe('error'));
  // Search by meaning goes on.
  link.receive({ type: 'search', id: 1, query: 'a map' });
  await vi.waitFor(() => expect(t.hitsOf(1)).not.toBeUndefined());
  expect(t.hitsOf(1)).not.toBeNull();
  t.seeing.broken = false;
  t.indexer.retry();
  await vi.waitFor(async () => expect((await db.vectors.toArray()).map((row) => row.index)).toContain('image'));
});
