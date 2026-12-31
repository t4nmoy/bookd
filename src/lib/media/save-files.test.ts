import { expect, it, vi } from 'vitest';
import type { MediaFile } from './media-files';
import { AT_ONCE, type Folder, type SaveCounts, saveFiles } from './save-files';

const file = (n: number, over: Partial<MediaFile> = {}): MediaFile => ({
  name: `maya_${n}_1.jpg`,
  kind: 'image/',
  addresses: [`https://pbs.twimg.com/media/${n}`],
  bytes: 1,
  bookmarkId: String(n),
  url: `https://pbs.twimg.com/media/${n}.jpg`,
  ...over,
});
const files = (count: number) => Array.from({ length: count }, (_, n) => file(n));
const answer = (type = 'image/jpeg') => new Response('data', { headers: { 'content-type': type } });
const status = (code: number) => new Response('', { status: code });

function fakeFolder(there: string[] = []) {
  const saved = new Map<string, unknown>(there.map((name) => [name, 'before']));
  const folder: Folder = {
    name: 'Bookd media',
    has: async (name) => saved.has(name),
    write: vi.fn(async (name, content) => void saved.set(name, await new Response(content).text())),
  };
  return { folder, saved };
}

function run(
  list: MediaFile[],
  folder: Folder,
  ask: (url: string) => Promise<Response>,
  copy: Blob | null = null,
  stop = new AbortController(),
) {
  const seen: SaveCounts[] = [];
  const ended = saveFiles(list, folder, { ask: vi.fn(ask), copyOf: async () => copy }, stop.signal, (counts) => seen.push(counts));
  return { ended, seen, stop };
}

it('saves every file, a few at once, and says how far it is', async () => {
  const { folder, saved } = fakeFolder();
  let open = 0;
  let most = 0;
  const { ended, seen } = run([...files(9), file(9, { name: 'maya_9_1.mp4', kind: 'video/' })], folder, async (url) => {
    most = Math.max(most, (open += 1));
    await new Promise((resolve) => setTimeout(resolve, 2));
    open -= 1;
    return answer(url.endsWith('/9') ? 'video/mp4' : undefined);
  });
  expect(await ended).toEqual({ end: 'done', counts: { total: 10, saved: 10, there: 0, copies: 0, gone: 0, failed: 0 } });
  expect(saved.get('maya_3_1.jpg')).toBe('data');
  expect(most).toBe(AT_ONCE);
  expect(seen.map((counts) => counts.saved)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it('does not ask X for a file that the folder has', async () => {
  const { folder } = fakeFolder(['maya_0_1.jpg', 'maya_1_1_small.webp']);
  const asked: string[] = [];
  const { ended } = run(files(3), folder, async (url) => {
    asked.push(url);
    return answer();
  });
  expect((await ended).counts).toMatchObject({ there: 2, saved: 1 });
  expect(asked).toEqual(['https://pbs.twimg.com/media/2']);
});

it('saves the small copy of a picture that X no longer has, under a name that says so', async () => {
  const { folder, saved } = fakeFolder();
  expect((await run([file(1)], folder, async () => status(404), new Blob(['small'])).ended).counts).toMatchObject({
    saved: 1,
    copies: 1,
    gone: 0,
  });
  expect([...saved]).toEqual([['maya_1_1_small.webp', 'small']]);
  expect((await run([file(2)], folder, async () => status(404)).ended).counts).toMatchObject({ saved: 0, gone: 1 });
});

it('goes on after a file that X refuses, and ends when X gives no answer', async () => {
  const { folder } = fakeFolder();
  expect(await run(files(8), folder, async () => status(403)).ended).toMatchObject({ end: 'done', counts: { failed: 8 } });
  const away = await run(files(40), folder, async () => status(429)).ended;
  expect(away.end).toBe('no-answer');
  expect(away.counts.failed).toBeLessThan(8);
});

it('ends when the folder cannot take a file', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { folder } = fakeFolder();
  folder.write = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
  expect(await run(files(20), folder, async () => answer()).ended).toMatchObject({ end: 'folder', counts: { saved: 0 } });
});

it('stops when the user stops it', async () => {
  const { folder } = fakeFolder();
  const { ended, stop } = run(files(20), folder, async () => {
    stop.abort();
    return answer();
  });
  expect(await ended).toMatchObject({ end: 'stopped', counts: { saved: 0 } });
  expect(folder.write).not.toHaveBeenCalled();
});
