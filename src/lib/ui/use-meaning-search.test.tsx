import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { IndexState, MeaningHit } from '@/lib/indexer/messages';
import type { IndexClient, MeaningAnswer } from './index-client';
import { REFRESH_EVERY_MS, useMeaningSearch } from './use-meaning-search';

function fakeClient() {
  const asked: string[] = [];
  const answers: ((hits: MeaningHit[] | null, pictures?: MeaningHit[]) => void)[] = [];
  let tell: (state: IndexState | null) => void = () => {};
  const client: IndexClient = {
    search: (query) =>
      new Promise<MeaningAnswer>((resolve) => {
        asked.push(query);
        answers.push((hits, pictures) => resolve({ hits, pictures: pictures ?? null }));
      }),
    watch: (onState) => {
      tell = onState;
      return () => {};
    },
    close: vi.fn(),
    forget: vi.fn(),
    see: vi.fn(),
    propose: vi.fn(async () => ({ count: 2, few: false as const })),
    tagUntagged: vi.fn(async () => ({ count: 7, few: false as const })),
    split: vi.fn(async () => ({ main: { name: 'linux' }, count: 3, extras: [] })),
  };
  const connect = () => client;
  return { client, connect, asked, answers, tell: (state: IndexState | null) => act(() => tell(state)) };
}
const READY: IndexState = { model: 'ready', download: null, full: false, revision: 1 };
const hit = (bookmarkId: string): MeaningHit => ({ bookmarkId, score: 0.7 });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const start = (t: ReturnType<typeof fakeClient>, query: string) =>
  renderHook(({ query }) => useMeaningSearch('42', query, false, t.connect), { initialProps: { query } });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('asks 150 ms after the last change of the query', async () => {
  const t = fakeClient();
  const view = start(t, 'bre');
  t.tell(READY);
  await wait(100);
  view.rerender({ query: 'bread' });
  await wait(149);
  expect(t.asked).toEqual([]);
  await wait(1);
  expect(t.asked).toEqual(['bread']);
  expect(view.result.current).toMatchObject({ hits: null, pending: true });
  await act(async () => t.answers[0]!([hit('1')]));
  expect(view.result.current).toMatchObject({ hits: [hit('1')], pending: false });
});

it('takes the answer of the newest question only', async () => {
  const t = fakeClient();
  const view = start(t, 'bread');
  t.tell(READY);
  await wait(150);
  view.rerender({ query: 'coffee' });
  await wait(150);
  await act(async () => t.answers[1]!([hit('coffee')]));
  await act(async () => t.answers[0]!([hit('bread')]));
  expect(view.result.current.hits).toEqual([hit('coffee')]);
});

it('asks again when the vectors changed, once a second at most', async () => {
  const t = fakeClient();
  const view = start(t, 'bread');
  t.tell(READY);
  await wait(150);
  await act(async () => t.answers[0]!([hit('1')]));
  t.tell({ ...READY, revision: 2 });
  t.tell({ ...READY, revision: 3 });
  await wait(999);
  expect(t.asked).toHaveLength(1);
  await wait(1);
  expect(t.asked).toEqual(['bread', 'bread']);
  expect(view.result.current).toMatchObject({ hits: [hit('1')], pending: false });
});

it('asks nothing for an empty query, for one letter, for symbols, and before the model is ready', async () => {
  const t = fakeClient();
  const view = start(t, '');
  t.tell(READY);
  for (const query of ['   ', 'a', '(', '🙂 !']) {
    view.rerender({ query });
    await wait(200);
  }
  t.tell({ ...READY, model: 'loading' });
  view.rerender({ query: 'bread' });
  await wait(200);
  expect(t.asked).toEqual([]);
  expect(view.result.current).toMatchObject({ hits: null, pending: false });
});

it('asks the waiting query when the model gets ready', async () => {
  const t = fakeClient();
  const view = start(t, 'bread');
  t.tell({ ...READY, model: 'loading' });
  await wait(500);
  expect(t.asked).toEqual([]);
  t.tell(READY);
  await wait(REFRESH_EVERY_MS);
  expect(t.asked).toEqual(['bread']);
  expect(view.result.current.state).toEqual(READY);
});

it('closes the connection when the page goes away', () => {
  const t = fakeClient();
  start(t, 'bread').unmount();
  expect(t.client.close).toHaveBeenCalled();
});

it('passes a removal on to the offscreen document', () => {
  const t = fakeClient();
  const view = start(t, '');
  view.result.current.forget(['7', '8']);
  expect(t.client.forget).toHaveBeenCalledWith(['7', '8']);
});

it('passes the two requests for tags on, and has no answer with no connection', async () => {
  vi.useRealTimers();
  const t = fakeClient();
  const view = start(t, '');
  expect(await view.result.current.propose()).toEqual({ count: 2, few: false });
  expect(await view.result.current.tagUntagged()).toEqual({ count: 7, few: false });
  const none = renderHook(() => useMeaningSearch(null, '', false, t.connect));
  expect(await none.result.current.propose()).toBeNull();
  expect(await none.result.current.tagUntagged()).toBeNull();
});

it('passes the question about a split on, and has no answer with no connection', async () => {
  vi.useRealTimers();
  const t = fakeClient();
  const view = start(t, '');
  expect(await view.result.current.split('tag-1')).toEqual({ main: { name: 'linux' }, count: 3, extras: [] });
  expect(t.client.split).toHaveBeenCalledWith('tag-1');
  const none = renderHook(() => useMeaningSearch(null, '', false, t.connect));
  expect(await none.result.current.split('tag-1')).toBeNull();
});

it('searches in what pictures show while only that model is ready', async () => {
  const t = fakeClient();
  const view = renderHook(({ inPictures }) => useMeaningSearch('42', 'a map', inPictures, t.connect), {
    initialProps: { inPictures: true },
  });
  expect(t.client.see).toHaveBeenLastCalledWith(true);
  t.tell({ ...READY, model: 'error', sight: { model: 'ready', download: null, left: 0 } });
  await wait(150);
  expect(t.asked).toEqual(['a map']);
  await act(async () => t.answers[0]!(null, [{ ...hit('7'), picture: 0 }]));
  expect(view.result.current).toMatchObject({ hits: null, pictureHits: [{ bookmarkId: '7', picture: 0 }], pending: false });
  view.rerender({ inPictures: false });
  expect(t.client.see).toHaveBeenLastCalledWith(false);
});
