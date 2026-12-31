import { expect, it, vi } from 'vitest';
import { downloadFiles } from './download';
import type { MediaFile } from './media-files';

const picture: MediaFile = {
  name: 'maya_1_1.jpg',
  kind: 'image/',
  addresses: ['https://pbs.twimg.com/media/1'],
  bytes: 1,
  bookmarkId: '1',
  url: 'https://pbs.twimg.com/media/1.jpg',
};
const video: MediaFile = { ...picture, name: 'maya_1_2.mp4', kind: 'video/', addresses: ['https://video.twimg.com/1.mp4'] };
const gone = async () => new Response('', { status: 404 });

it('gives a picture to Chrome as a file of this page, and a video by its address', async () => {
  const start = vi.fn(async () => 1);
  const ask = vi.fn(async () => new Response('data', { headers: { 'content-type': 'image/jpeg' } }));
  expect(await downloadFiles([picture, video], { ask, copyOf: async () => null, start })).toBe(0);
  expect(start.mock.calls).toEqual([
    [expect.stringMatching(/^blob:/), 'Bookd/maya_1_1.jpg'],
    ['https://video.twimg.com/1.mp4', 'Bookd/maya_1_2.mp4'],
  ]);
  expect(ask).toHaveBeenCalledOnce();
});

it('takes the small copy of a picture that is gone, and counts one with no copy', async () => {
  const start = vi.fn(async () => 1);
  expect(await downloadFiles([picture], { ask: gone, copyOf: async () => new Blob(['small']), start })).toBe(0);
  expect(start).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^blob:/), 'Bookd/maya_1_1_small.webp');
  expect(await downloadFiles([picture], { ask: gone, copyOf: async () => null, start })).toBe(1);
  expect(start).toHaveBeenCalledOnce();
});
