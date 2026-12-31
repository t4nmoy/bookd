import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SyncOutcome } from '@/lib/sync/engine';
import { createNewBookmarkWatcher } from './new-bookmark';

const OLDER = 'https://x.com/i/api/graphql/C1/CreateBookmark';
const saved = (added: number): SyncOutcome => ({ done: true, added, markedGone: 0 });
const failed = (kind: 'network' | 'stopped' | 'rate-limited'): SyncOutcome => ({ done: false, kind, httpStatus: null, added: 0 });

// Each sync ends with the next of the outcomes, and later ones with a saved bookmark.
function setup(...outcomes: (SyncOutcome | null)[]) {
  const sync = vi.fn(async (_tabId: number) => (outcomes.length > 0 ? outcomes.shift()! : saved(1)));
  let awake = 0;
  const watcher = createNewBookmarkWatcher({
    sync,
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    keepAlive: () => {
      awake += 1;
      return () => {
        awake -= 1;
      };
    },
  });
  return { sync, isAwake: () => awake > 0, add: (tabId = 7) => watcher.onAnswer({ url: OLDER, method: 'POST', statusCode: 200, tabId }) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('starts one quick sync 1.2 seconds after the last of several new bookmarks', async () => {
  const { sync, add } = setup();
  add(7);
  await vi.advanceTimersByTimeAsync(1000);
  add(8);
  await vi.advanceTimersByTimeAsync(1199);
  expect(sync).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(sync.mock.calls).toEqual([[8]]);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sync).toHaveBeenCalledTimes(1);
});

it.each([
  ['X does not list the bookmark yet', saved(0)],
  ['the sync fails', failed('network')],
])('tries once more after a minute when %s', async (_when, outcome) => {
  const { sync, add } = setup(outcome, outcome);
  add();
  await vi.advanceTimersByTimeAsync(1200 + 59_999);
  expect(sync).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(sync).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sync).toHaveBeenCalledTimes(2);
});

it.each(['stopped', 'rate-limited'] as const)('does not try again after a sync that ended as "%s"', async (kind) => {
  const { sync, add } = setup(failed(kind));
  add();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sync).toHaveBeenCalledTimes(1);
});

it('waits for its turn while another sync runs, and still has its second try', async () => {
  const { sync, add } = setup(null, null, saved(0));
  add();
  await vi.advanceTimersByTimeAsync(3 * 1200);
  expect(sync).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sync).toHaveBeenCalledTimes(4);
});

it('a new bookmark takes the place of the second try', async () => {
  const { sync, add } = setup(saved(0));
  add(7);
  await vi.advanceTimersByTimeAsync(30_000);
  add(8);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sync.mock.calls).toEqual([[7], [8]]);
});

it('a bookmark added during a sync gets a sync of its own, and no second try of the first one', async () => {
  let end = (_outcome: SyncOutcome) => {};
  const { sync, add } = setup();
  sync.mockImplementationOnce(() => new Promise((resolve) => (end = resolve)));
  add(7);
  await vi.advanceTimersByTimeAsync(1200);
  add(8);
  end(saved(0));
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sync.mock.calls).toEqual([[7], [8]]);
});

it('keeps the service worker awake until the second try', async () => {
  const { add, isAwake } = setup(saved(0));
  add();
  await vi.advanceTimersByTimeAsync(1200 + 59_999);
  expect(isAwake()).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(isAwake()).toBe(false);
});

it("notices a new bookmark on X's older and newer page, once X confirmed it", () => {
  const noticed = (url: string, method = 'POST', statusCode = 200) => {
    const setTimer = vi.fn();
    createNewBookmarkWatcher({ sync: vi.fn(), setTimer, clearTimer: vi.fn(), keepAlive: () => vi.fn() }).onAnswer({
      url,
      method,
      statusCode,
      tabId: 7,
    });
    return setTimer.mock.calls.length === 1;
  };
  expect(noticed(OLDER)).toBe(true);
  expect(noticed('https://api.x.com/graphql/C_1-a/BookmarkAdd')).toBe(true);
  expect(noticed('https://api.x.com/graphql/C1/BookmarkAdd', 'OPTIONS')).toBe(false);
  expect(noticed(OLDER, 'POST', 403)).toBe(false);
  for (const url of [
    'https://x.com/i/api/graphql/B1/Bookmarks',
    'https://x.com/i/api/graphql/D1/DeleteBookmark',
    'https://api.x.com/graphql/D1/BookmarkDelete',
    'https://api.x.com/graphql/F1/BookmarkAddToFolder',
    'https://api.x.com/graphql/BookmarkAdd',
    'https://api.x.com.evil.example/graphql/C1/BookmarkAdd',
    'https://evil.example/graphql/C1/BookmarkAdd',
    'http://api.x.com/graphql/C1/BookmarkAdd',
    'not a url',
  ]) {
    expect(noticed(url), url).toBe(false);
  }
});
