import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { Avatar } from './Avatar';
import type { Thumb as ThumbData } from './pictures';
import { SavedPictures } from './SavedPictures';
import { Thumb } from './Thumb';

const URL = 'https://pbs.twimg.com/media/a.jpg';
const thumb = (over: Partial<ThumbData> = {}): ThumbData => ({ url: URL, name: 'Picture', kind: 'photo', count: 1, ...over });
const image = (container: HTMLElement) => container.querySelector('img');

it('tries the small file, then the saved one, then keeps an empty box', () => {
  const { container } = render(<Thumb thumb={thumb()} />);
  expect(image(container)!.src).toContain('name=360x360');
  fireEvent.error(image(container)!);
  expect(image(container)!.src).toBe(URL);
  fireEvent.error(image(container)!);
  expect(image(container)).toBeNull();
  expect(container.querySelector('.thumb')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Picture' })).toBeTruthy();
});

it('shows the small copy when X has no file of the picture, and an empty box when the copy fails too', async () => {
  const db = openLibrary('9900');
  await db.pictures.put({ bookmarkId: '1', n: 2, url: URL, type: 'image/webp', data: new Uint8Array([1, 2]).buffer, width: 4, height: 3 });
  const drop = vi.spyOn(globalThis.URL, 'revokeObjectURL');
  const { container, unmount } = render(
    <SavedPictures db={db} bookmarkId="1">
      <Thumb thumb={thumb()} />
    </SavedPictures>,
  );
  fireEvent.error(image(container)!);
  fireEvent.error(image(container)!);
  await waitFor(() => expect(image(container)!.src).toMatch(/^blob:/));
  const copy = image(container)!.src;
  fireEvent.error(image(container)!);
  expect(image(container)).toBeNull();
  unmount();
  expect(drop).toHaveBeenCalledWith(copy);
});

it('says what the picture is', () => {
  const view = render(<Thumb thumb={thumb({ kind: 'video', name: 'Video' })} />);
  expect(view.container.querySelector('.thumb__play')).toBeTruthy();
  view.rerender(<Thumb thumb={thumb({ count: 3, name: '3 pictures' })} />);
  expect(view.container.querySelector('.thumb__badge')!.textContent).toBe('3');
  view.rerender(<Thumb thumb={thumb({ kind: 'article', name: 'Article' })} />);
  expect(view.container.querySelector('.thumb__badge')!.textContent).toBe('Article');
  view.rerender(<Thumb thumb={thumb({ kind: 'gif', name: 'GIF' })} />);
  expect(view.container.querySelector('.thumb__badge')!.textContent).toBe('GIF');
  view.rerender(<Thumb thumb={thumb()} />);
  expect(view.container.querySelector('.thumb__badge')).toBeNull();
});

it('an avatar that does not load becomes the initials', () => {
  const author = { id: '1', name: 'Maya Lindqvist', handle: 'maya', avatarUrl: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' };
  const { container, rerender } = render(<Avatar author={author} />);
  expect(image(container)!.src).toContain('_bigger.jpg');
  fireEvent.error(image(container)!);
  fireEvent.error(image(container)!);
  expect(container.textContent).toBe('ML');
  rerender(<Avatar author={{ ...author, avatarUrl: '' }} />);
  expect(container.textContent).toBe('ML');
});
