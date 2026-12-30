import { expect, it, vi } from 'vitest';
import { createNewBookmarkWatcher } from './new-bookmark';

it('starts one quick sync 5 seconds after a burst of new bookmarks', () => {
  vi.useFakeTimers();
  const onBurst = vi.fn();
  const watcher = createNewBookmarkWatcher({ onBurst, setTimer: (run, ms) => setTimeout(run, ms), clearTimer: (h) => clearTimeout(h as number) });
  const add = (tabId: number) => watcher.onRequest({ url: 'https://x.com/i/api/graphql/C1/CreateBookmark', method: 'POST', tabId });
  add(7);
  vi.advanceTimersByTime(3000);
  add(8);
  vi.advanceTimersByTime(4999);
  expect(onBurst).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(onBurst).toHaveBeenCalledTimes(1);
  expect(onBurst).toHaveBeenCalledWith(8);
  watcher.onRequest({ url: 'https://x.com/i/api/graphql/B1/Bookmarks', method: 'GET', tabId: 7 });
  watcher.onRequest({ url: 'https://x.com/i/api/graphql/D1/DeleteBookmark', method: 'POST', tabId: 7 });
  vi.advanceTimersByTime(10_000);
  expect(onBurst).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it("notices a new bookmark on X's older and newer page", () => {
  const watched = (url: string, method = 'POST') => {
    const setTimer = vi.fn();
    createNewBookmarkWatcher({ onBurst: vi.fn(), setTimer, clearTimer: vi.fn() }).onRequest({ url, method, tabId: 7 });
    return setTimer.mock.calls.length === 1;
  };
  expect(watched('https://x.com/i/api/graphql/C1/CreateBookmark')).toBe(true);
  expect(watched('https://api.x.com/graphql/C_1-a/BookmarkAdd')).toBe(true);
  expect(watched('https://api.x.com/graphql/C1/BookmarkAdd', 'OPTIONS')).toBe(false);
  for (const url of ['https://api.x.com/graphql/D1/BookmarkDelete', 'https://api.x.com/graphql/F1/BookmarkAddToFolder', 'https://api.x.com/graphql/BookmarkAdd', 'https://api.x.com.evil.example/graphql/C1/BookmarkAdd', 'https://evil.example/graphql/C1/BookmarkAdd', 'http://api.x.com/graphql/C1/BookmarkAdd', 'not a url']) {
    expect(watched(url), url).toBe(false);
  }
});
