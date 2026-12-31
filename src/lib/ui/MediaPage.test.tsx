import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { type PostMedia, mediaOf } from '@/lib/media/media-of';
import type { MediaType } from '@/lib/model';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { MediaPage } from './MediaPage';
import { giveTheListRoom } from './testing';
import { type MediaKind, isPicture, mediaKey } from './use-list-media';

const TYPES: MediaType[] = ['photo', 'photo', 'photo', 'video', 'animated_gif'];
const all = TYPES.flatMap((type, n) =>
  mediaOf(makeBookmark(n, { media: [{ ...makeMedia(type), url: `https://pbs.twimg.com/media/${n}.jpg` }] })),
);

function page(userId: string, over: Partial<Parameters<typeof MediaPage>[0]> = {}, kind: MediaKind = 'all') {
  giveTheListRoom(100);
  const db = openLibrary(userId);
  const onOpen = vi.fn();
  const shown = kind === 'all' ? all : all.filter((one) => isPicture(one) === (kind === 'pictures'));
  const show = (more = {}) => (
    <MediaPage db={db} media={{ all, shown }} kind={kind} scope="" openKey={null} reveal={null} onOpen={onOpen} {...over} {...more} />
  );
  return { db, onOpen, show };
}
const tiles = (view: HTMLElement) => [...view.querySelectorAll<HTMLElement>('.tile')];

it('shows every picture and video with its author, and opens the one that is clicked', async () => {
  const t = page('9830');
  const view = render(t.show()).container;
  expect(tiles(view)).toHaveLength(5);
  expect(tiles(view).map((tile) => tile.querySelector('.tile__kind')?.textContent ?? '')).toEqual(['', '', '', 'Video', 'GIF']);
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^GIF, ${all[4]!.post.author.name}`) }));
  expect(t.onOpen).toHaveBeenCalledExactlyOnceWith(all[4]);
});

it('says when there is none of a kind', () => {
  render(page('9831', { media: { all: all.slice(0, 3), shown: [] } }, 'videos').show());
  expect(screen.getByText('No bookmark here has a video.')).toBeTruthy();
});

it('shows the small copy of Bookd, and asks X only for a picture that has none', async () => {
  const t = page('9832');
  await t.db.pictures.put({
    bookmarkId: '0',
    n: 0,
    url: all[0]!.item.url,
    type: 'image/webp',
    data: new Uint8Array([1]).buffer,
    width: 4,
    height: 3,
  });
  const view = render(t.show()).container;
  const files = () => tiles(view).map((tile) => tile.querySelector('img')?.getAttribute('src') ?? '');
  await waitFor(() => expect(files().every((src) => src !== '')).toBe(true));
  expect(files()[0]).toMatch(/^blob:/);
  expect(files()[1]).toBe('https://pbs.twimg.com/media/1?format=jpg&name=360x360');
  fireEvent.error(tiles(view)[1]!.querySelector('img')!);
  expect(files()[1]).toBe('https://pbs.twimg.com/media/1.jpg');
});

it('marks the picture whose post is open, and gives the focus to the one that a key went to', () => {
  const t = page('9833');
  const key = mediaKey(all[2]!);
  const view = render(t.show());
  view.rerender(t.show({ openKey: key, reveal: { id: key } }));
  expect(tiles(view.container).map((tile) => tile.getAttribute('aria-current'))).toEqual([null, null, 'true', null, null]);
  expect(document.activeElement).toBe(tiles(view.container)[2]);
});

it('puts each picture into the shortest column, also after a new one came', () => {
  const [tall, wide] = [
    { width: 900, height: 1600 },
    { width: 1600, height: 900 },
  ];
  const pictures = [wide, tall, wide, wide, wide, wide].flatMap((size, n) =>
    mediaOf(makeBookmark(n, { media: [{ ...makeMedia('photo'), ...size, url: `https://pbs.twimg.com/media/${n}.jpg` }] })),
  );
  const t = page('9837');
  const of = (shown: PostMedia[]) => t.show({ media: { all: shown, shown } });
  const columns = (container: HTMLElement) => {
    const lefts = tiles(container).map((tile) => Number.parseFloat(tile.style.transform.slice('translate('.length)));
    const all = [...new Set(lefts)].sort((a, b) => a - b);
    return lefts.map((left) => all.indexOf(left));
  };
  const view = render(of(pictures.slice(1)));
  expect(columns(view.container)).toEqual([0, 1, 2, 1, 2]);
  view.rerender(of(pictures));
  expect(columns(view.container)).toEqual([0, 1, 2, 0, 2, 0]);
});
