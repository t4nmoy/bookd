import { expect, it, vi } from 'vitest';
import { type FromDashboard, type IndexState, PROTOCOL, type ToDashboard } from '@/lib/indexer/messages';
import { type IndexClientDeps, ORGANIZE_WAIT_MS, SEARCH_WAIT_MS, connectIndex } from './index-client';

interface Timer {
  run(): void;
  ms: number;
}

function fakeDeps() {
  const ports: { sent: FromDashboard[]; tell(message: ToDashboard): void; drop(): void; closed: boolean }[] = [];
  const timers: Timer[] = [];
  const state = { ensured: [] as string[], canOpen: true, canConnect: true };
  const deps: IndexClientDeps = {
    ensure: async (userId) => {
      state.ensured.push(userId);
      return state.canOpen;
    },
    connect: () => {
      if (!state.canConnect) throw new Error('runtime.connect failed');
      const listeners = { message: [] as ((message: ToDashboard) => void)[], gone: [] as (() => void)[] };
      const port = {
        sent: [] as FromDashboard[],
        closed: false,
        tell: (message: ToDashboard) => listeners.message.forEach((fn) => fn(message)),
        drop: () => listeners.gone.forEach((fn) => fn()),
      };
      ports.push(port);
      return {
        postMessage: (message) => {
          port.sent.push(message);
        },
        onMessage: (fn) => {
          listeners.message.push(fn);
        },
        onDisconnect: (fn) => {
          listeners.gone.push(fn);
        },
        disconnect: () => {
          port.closed = true;
        },
      };
    },
    setTimer: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      const at = timers.indexOf(handle as Timer);
      if (at >= 0) timers.splice(at, 1);
    },
  };
  return { deps, ports, timers, state };
}
const READY: IndexState = { model: 'ready', download: null, full: false, revision: 1 };
const connected = async () => {
  const t = fakeDeps();
  const client = connectIndex('42', t.deps);
  await vi.waitFor(() => expect(t.ports).toHaveLength(1));
  return { ...t, client };
};

it('opens the offscreen document, connects and names the library', async () => {
  const t = await connected();
  expect(t.state.ensured).toEqual(['42']);
  expect(t.ports[0]!.sent).toEqual([{ type: 'hello', userId: '42' }]);
});

it('gives each search its own answer', async () => {
  const t = await connected();
  const first = t.client.search('bread');
  const second = t.client.search('coffee');
  expect(t.ports[0]!.sent.slice(1)).toEqual([
    { type: 'search', id: 1, query: 'bread' },
    { type: 'search', id: 2, query: 'coffee' },
  ]);
  t.ports[0]!.tell({
    type: 'hits',
    id: 2,
    hits: [{ bookmarkId: '9', score: 0.8 }],
    pictures: [{ bookmarkId: '4', score: 0.3, picture: 0 }],
  });
  t.ports[0]!.tell({ type: 'hits', id: 1, hits: null });
  expect(await second).toEqual({ hits: [{ bookmarkId: '9', score: 0.8 }], pictures: [{ bookmarkId: '4', score: 0.3, picture: 0 }] });
  // The document of an older build says nothing about pictures.
  expect(await first).toEqual({ hits: null, pictures: null });
});

it('ends a search that gets no answer in time', async () => {
  const t = await connected();
  const slow = t.client.search('bread');
  const quick = t.client.search('coffee');
  expect(t.timers.map((timer) => timer.ms)).toEqual([SEARCH_WAIT_MS, SEARCH_WAIT_MS]);
  t.ports[0]!.tell({ type: 'hits', id: 2, hits: [] });
  expect(await quick).toEqual({ hits: [], pictures: null });
  expect(t.timers).toHaveLength(1);
  t.timers[0]!.run();
  expect(await slow).toBeNull();
  // An answer that comes after the wait goes nowhere.
  t.ports[0]!.tell({ type: 'hits', id: 1, hits: [{ bookmarkId: '9', score: 0.8 }] });
});

it('passes the state on, also to a watcher that comes later', async () => {
  const t = await connected();
  const seen: (IndexState | null)[] = [];
  t.client.watch((state) => seen.push(state));
  t.ports[0]!.tell({ type: 'state', state: READY });
  const late: (IndexState | null)[] = [];
  t.client.watch((state) => late.push(state));
  expect(seen).toEqual([null, READY]);
  expect(late).toEqual([READY]);
});

it('ends the searches that wait and connects again when the document goes away', async () => {
  const t = await connected();
  const seen: (IndexState | null)[] = [];
  t.client.watch((state) => seen.push(state));
  t.ports[0]!.tell({ type: 'state', state: READY });
  const waiting = t.client.search('bread');
  t.ports[0]!.drop();
  expect(await waiting).toBeNull();
  expect(seen.at(-1)).toBeNull();
  expect(await t.client.search('coffee')).toBeNull();
  expect(t.timers.map((timer) => timer.ms)).toEqual([1_000]);
  t.timers[0]!.run();
  await vi.waitFor(() => expect(t.ports).toHaveLength(2));
  expect(t.ports[1]!.sent).toEqual([{ type: 'hello', userId: '42' }]);
});

it('waits longer after each try that failed', async () => {
  const t = fakeDeps();
  t.state.canOpen = false;
  connectIndex('42', t.deps);
  const waits: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    await vi.waitFor(() => expect(t.timers).toHaveLength(1));
    waits.push(t.timers[0]!.ms);
    t.timers.shift()!.run();
  }
  expect(waits).toEqual([1_000, 2_000, 5_000, 15_000, 15_000, 15_000]);
});

it('tries again when the port cannot open', async () => {
  const t = fakeDeps();
  t.state.canConnect = false;
  connectIndex('42', t.deps);
  await vi.waitFor(() => expect(t.timers).toHaveLength(1));
  t.state.canConnect = true;
  t.timers.shift()!.run();
  await vi.waitFor(() => expect(t.ports).toHaveLength(1));
});

it('ends everything when it is closed', async () => {
  const t = await connected();
  const waiting = t.client.search('bread');
  t.client.close();
  expect(await waiting).toBeNull();
  expect(t.ports[0]!.closed).toBe(true);
  t.ports[0]!.drop();
  expect(t.timers).toEqual([]);
});

it('tells the offscreen document which bookmarks are gone', async () => {
  const t = await connected();
  t.client.forget(['7', '8']);
  expect(t.ports[0]!.sent.at(-1)).toEqual({ type: 'forget', userId: '42', bookmarkIds: ['7', '8'] });
});

it('does nothing with a removal while the connection is down', async () => {
  const t = await connected();
  t.ports[0]!.drop();
  t.client.forget(['7']);
  expect(t.ports[0]!.sent).toEqual([{ type: 'hello', userId: '42' }]);
});

it('asks for proposals and for "Tag the untagged" with the account, and gives each its answer', async () => {
  const t = await connected();
  const proposed = t.client.propose();
  const tagged = t.client.tagUntagged();
  expect(t.ports[0]!.sent.slice(1)).toEqual([
    { type: 'propose', id: 1, userId: '42' },
    { type: 'tag-untagged', id: 2, userId: '42' },
  ]);
  t.ports[0]!.tell({ type: 'organized', id: 2, answer: { count: 5, few: false } });
  t.ports[0]!.tell({ type: 'organized', id: 1, answer: null });
  expect(await tagged).toEqual({ count: 5, few: false });
  expect(await proposed).toBeNull();
});

it('an answer to a search does not end a run of proposals', async () => {
  const t = await connected();
  const found = t.client.search('bread');
  const proposed = t.client.propose();
  let ended = false;
  void proposed.then(() => {
    ended = true;
  });
  t.ports[0]!.tell({ type: 'hits', id: 1, hits: [] });
  expect(await found).toEqual({ hits: [], pictures: null });
  expect(ended).toBe(false);
  t.ports[0]!.tell({ type: 'organized', id: 2, answer: { count: 0, few: 'library' } });
  expect(await proposed).toEqual({ count: 0, few: 'library' });
});

it('waits two minutes for the work on tags, and gives null after that', async () => {
  const t = await connected();
  const proposed = t.client.propose();
  expect(t.timers.map((timer) => timer.ms)).toEqual([ORGANIZE_WAIT_MS]);
  expect(ORGANIZE_WAIT_MS).toBe(120_000);
  t.timers[0]!.run();
  expect(await proposed).toBeNull();
});

it('gives null for the work on tags when the document goes away, or with no connection', async () => {
  const t = await connected();
  const proposed = t.client.propose();
  t.ports[0]!.drop();
  expect(await proposed).toBeNull();
  // Not connected again yet.
  expect(await t.client.tagUntagged()).toBeNull();
  expect(await t.client.propose()).toBeNull();
});

it('asks which short tags a tag would give, and gives the answer', async () => {
  const t = await connected();
  t.ports[0]!.tell({ type: 'state', state: { ...READY, protocol: PROTOCOL } });
  const split = t.client.split('tag-1');
  expect(t.ports[0]!.sent.at(-1)).toEqual({ type: 'split', id: 1, userId: '42', tagId: 'tag-1' });
  expect(t.timers.map((timer) => timer.ms)).toEqual([ORGANIZE_WAIT_MS]);
  const answer = {
    main: { name: 'linux', word: 'linux' },
    count: 6,
    extras: [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1', '2', '3'] }],
  };
  // The answer of another request is not the answer of this one.
  t.ports[0]!.tell({ type: 'organized', id: 1, answer: { count: 2, few: false } });
  t.ports[0]!.tell({ type: 'split', id: 1, answer });
  expect(await split).toBeNull();
  const again = t.client.split('tag-1');
  t.ports[0]!.tell({ type: 'split', id: 2, answer });
  expect(await again).toEqual(answer);
  const lost = t.client.split('tag-1');
  t.ports[0]!.drop();
  expect(await lost).toBeNull();
  expect(await t.client.split('tag-1')).toBeNull();
});

it('asks an offscreen document of an older build for no split', async () => {
  const t = await connected();
  // The state of the build before has no number. That build takes a split for "Tag the untagged".
  t.ports[0]!.tell({ type: 'state', state: READY });
  expect(await t.client.split('tag-1')).toBeNull();
  expect(t.ports[0]!.sent).toEqual([{ type: 'hello', userId: '42' }]);
  expect(t.timers).toEqual([]);
  // The requests of the first build go to it as before.
  void t.client.tagUntagged();
  expect(t.ports[0]!.sent.at(-1)).toEqual({ type: 'tag-untagged', id: 1, userId: '42' });
});

it('tells each offscreen document that knows it whether the user searches in what pictures show', async () => {
  const t = await connected();
  const told = (n: number) => t.ports[n]!.sent.filter((message) => message.type === 'sight');
  t.client.see(true);
  // The document of an older build would take it for another request.
  t.ports[0]!.tell({ type: 'state', state: { ...READY, protocol: 2 } });
  expect(told(0)).toEqual([]);
  t.ports[0]!.drop();
  t.timers[0]!.run();
  await vi.waitFor(() => expect(t.ports).toHaveLength(2));
  const state = { ...READY, protocol: PROTOCOL };
  t.ports[1]!.tell({ type: 'state', state });
  t.ports[1]!.tell({ type: 'state', state });
  expect(told(1)).toEqual([{ type: 'sight', on: true }]);
  t.client.see(false);
  t.client.see(false);
  expect(told(1)).toEqual([
    { type: 'sight', on: true },
    { type: 'sight', on: false },
  ]);
});
