import { expect, it } from 'vitest';
import type { Media } from '@/lib/model';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { copyName, filesOf } from './media-files';
import { mediaOf } from './media-of';

const filesWith = (media: Media[]) => filesOf(mediaOf(makeBookmark(1, { media })));
const { id, author } = makeBookmark(1);

it('takes the original of a picture, with the author and the post in its name', () => {
  expect(filesWith([makeMedia(), { ...makeMedia(), url: 'https://pbs.twimg.com/media/b.png' }])).toMatchObject([
    {
      name: `${author.handle}_${id}_1.jpg`,
      kind: 'image/',
      addresses: ['https://pbs.twimg.com/media/made-up?format=jpg&name=orig', 'https://pbs.twimg.com/media/made-up.jpg'],
      bytes: 134_400,
    },
    { name: `${author.handle}_${id}_2.png` },
  ]);
  expect(copyName(filesWith([makeMedia()])[0]!)).toBe(`${author.handle}_${id}_1_small.webp`);
});

it('takes the largest file of a video, and leaves out a video with no file', () => {
  const bestVideo = { url: 'https://video.twimg.com/amplify_video/1/vid/best.mp4', bytes: 5_000_000 };
  expect(
    filesWith([
      { ...makeMedia('video'), bestVideo },
      { ...makeMedia('video'), videoUrl: '' },
    ]),
  ).toMatchObject([{ name: `${author.handle}_${id}_1.mp4`, kind: 'video/', addresses: [bestVideo.url], bytes: 5_000_000 }]);
});

it('leaves out a video on a host that is not of X', () => {
  expect(filesWith([{ ...makeMedia('video'), bestVideo: { url: 'https://example.com/best.mp4', bytes: 1 } }])).toEqual([]);
});

it('takes a file once when two bookmarks quote the same post', () => {
  const quoted = { ...makeBookmark(9), media: [makeMedia()] };
  const media = [1, 2].flatMap((n) => mediaOf(makeBookmark(n, { quoted })));
  expect(media).toHaveLength(2);
  expect(filesOf(media)).toHaveLength(1);
});
