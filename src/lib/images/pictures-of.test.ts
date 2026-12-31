import { expect, it } from 'vitest';
import type { Media } from '@/lib/model';
import { makeBookmark } from '@/lib/testing/make-post';
import { MAX_PICTURES, filesAtSize, formatOf, picturesOf } from './pictures-of';

const photo = (name: string, over: Partial<Media> = {}): Media => ({
  type: 'photo',
  url: `https://pbs.twimg.com/media/${name}.jpg`,
  alt: '',
  width: 1200,
  height: 800,
  ...over,
});
const link = { url: 'u', expandedUrl: 'https://example.com', displayUrl: 'example.com', cardTitle: 'T', cardDescription: '' };

it('names the pictures of the post, of its article, of its link and of the quoted post', () => {
  const quoted = { ...makeBookmark(2), media: [photo('Quoted')] };
  const bookmark = makeBookmark(1, {
    media: [photo('Own')],
    article: { id: 'a', title: 'T', previewText: '', coverUrl: 'https://pbs.twimg.com/media/Cover.jpg' },
    links: [{ ...link, cardImageUrl: 'https://pbs.twimg.com/card_img/1/Card?format=jpg&name=600x314' }],
    quoted,
  });
  expect(picturesOf(bookmark)).toEqual([
    'https://pbs.twimg.com/media/Own.jpg',
    'https://pbs.twimg.com/media/Cover.jpg',
    'https://pbs.twimg.com/card_img/1/Card?format=jpg&name=600x314',
    'https://pbs.twimg.com/media/Quoted.jpg',
  ]);
});

it('names no picture twice, none of another host, and four at most', () => {
  const media = [photo('A'), photo('A'), photo('X', { url: 'https://example.com/x.jpg' }), photo('B'), photo('C'), photo('D'), photo('E')];
  const pictures = picturesOf(makeBookmark(1, { media }));
  expect(pictures).toHaveLength(MAX_PICTURES);
  expect(pictures.map((url) => url.slice(28))).toEqual(['A.jpg', 'B.jpg', 'C.jpg', 'D.jpg']);
});

it('names none for a bookmark with no picture', () => {
  expect(picturesOf(makeBookmark(1, { media: [] }))).toEqual([]);
});

it('asks for a size first and then for the saved address', () => {
  expect(filesAtSize('https://pbs.twimg.com/media/A.jpg', 'medium')).toEqual([
    'https://pbs.twimg.com/media/A?format=jpg&name=medium',
    'https://pbs.twimg.com/media/A.jpg',
  ]);
  expect(filesAtSize('https://pbs.twimg.com/card_img/1/C?format=png&name=280x280', 'orig')).toEqual([
    'https://pbs.twimg.com/card_img/1/C?format=png&name=orig',
    'https://pbs.twimg.com/card_img/1/C?format=png&name=280x280',
  ]);
  expect(filesAtSize('https://pbs.twimg.com/media/A', 'medium')).toEqual(['https://pbs.twimg.com/media/A']);
});

it('reads the type of a file from its address', () => {
  expect(formatOf('https://pbs.twimg.com/media/A.png')).toBe('png');
  expect(formatOf('https://pbs.twimg.com/media/A?format=webp&name=large')).toBe('webp');
  expect(formatOf('https://pbs.twimg.com/media/A')).toBe('jpg');
});
