import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import type { Media } from '@/lib/model';
import { makeMedia } from '@/lib/testing/make-post';
import { Gallery } from './Gallery';
import { SavedPictures } from './SavedPictures';

const address = (n: number) => `https://pbs.twimg.com/media/made-up-${n}.jpg`;
const picture = (n: number, over: Partial<Media> = {}): Media => ({ ...makeMedia('photo', `picture ${n}`), url: address(n), ...over });
const three = [picture(1), picture(2), picture(3)];
const button = (name: string) => screen.getByRole('button', { name });
const large = () => screen.getByRole('dialog', { name: 'Pictures' });
const inLarge = (name: string) => within(large()).getByRole('button', { name });
const openByKey = async () => {
  button('Open the large view').focus();
  await userEvent.keyboard('{Enter}');
};
// The library keeps the pictures beside the shown one in the page, where the user cannot reach them.
const shown = (scope: HTMLElement) =>
  [...scope.querySelectorAll('[role="group"]')].find((slide) => !slide.hasAttribute('inert'))!.querySelector('img')!;
// The strip also has empty places, which the styles of the library hide.
const strip = (scope: HTMLElement) =>
  [...within(scope).getByRole('navigation').querySelectorAll('button')].filter((thumb) => thumb.querySelector('img'));

it('shows one picture without the controls for several', () => {
  const view = render(<Gallery pictures={[picture(1)]} />).container;
  expect(shown(view).getAttribute('src')).toBe(address(1));
  expect(shown(view).alt).toBe('picture 1');
  expect(screen.getAllByRole('button').map((control) => control.getAttribute('aria-label'))).toEqual(['Open the large view']);
  expect(screen.queryByRole('navigation')).toBeNull();
});

it('shows the first of several pictures, with a strip of all of them and a count', () => {
  const view = render(<Gallery pictures={[...three, picture(4)]} />).container;
  expect(shown(view).alt).toBe('picture 1');
  expect(screen.getByText('1 of 4')).toBeTruthy();
  expect(strip(view).map((thumb) => thumb.querySelector('img')!.getAttribute('src'))).toEqual([1, 2, 3, 4].map(address));
  expect(strip(view).map((thumb) => thumb.getAttribute('aria-current'))).toEqual(['true', null, null, null]);
});

it('goes to the next and to the previous picture, and stops at the ends', async () => {
  const view = render(<Gallery pictures={three} />).container;
  expect(button('Previous picture')).toHaveProperty('disabled', true);
  await userEvent.click(button('Next picture'));
  expect(shown(view).alt).toBe('picture 2');
  await userEvent.click(button('Next picture'));
  expect(shown(view).alt).toBe('picture 3');
  expect(screen.getByText('3 of 3')).toBeTruthy();
  expect(button('Next picture')).toHaveProperty('disabled', true);
  await userEvent.click(button('Previous picture'));
  expect(shown(view).alt).toBe('picture 2');
});

it('goes to the picture of a thumbnail', async () => {
  const view = render(<Gallery pictures={three} />).container;
  await userEvent.click(strip(view)[2]!);
  expect(shown(view).alt).toBe('picture 3');
  expect(strip(view).map((thumb) => thumb.getAttribute('aria-current'))).toEqual([null, null, 'true']);
});

it('moves with the arrow keys', async () => {
  const view = render(<Gallery pictures={three} />).container;
  button('Next picture').focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(shown(view).alt).toBe('picture 2');
});

it('shows the description of the picture that is shown, under the gallery', async () => {
  const view = render(<Gallery pictures={[picture(1), picture(2, { alt: '' })]} />).container;
  expect(view.querySelector('figcaption')!.textContent).toBe('picture 1');
  await userEvent.click(button('Next picture'));
  expect(view.querySelector('figcaption')).toBeNull();
});

it('keeps one shape for all the pictures, between the widest and the tallest, so that the panel does not jump', () => {
  const shape = (pictures: Media[]) =>
    render(<Gallery pictures={pictures} />)
      .container.querySelector<HTMLElement>('.gallery')!
      .style.getPropertyValue('--ratio');
  expect(shape([picture(1, { width: 1600, height: 400 }), picture(2, { width: 900, height: 900 })])).toBe('2');
  expect(shape([picture(1), picture(2)])).toBe('1.5');
});

it('does not let a very tall picture make the panel very long', () => {
  const view = render(<Gallery pictures={[picture(1, { width: 600, height: 2400 })]} />).container;
  expect(view.querySelector<HTMLElement>('.gallery')!.style.getPropertyValue('--ratio')).toBe('0.75');
});

it('shows the last picture when a later sync leaves fewer of them', async () => {
  const view = render(<Gallery pictures={three} />);
  await userEvent.click(strip(view.container)[2]!);
  view.rerender(<Gallery pictures={[picture(1), picture(2)]} />);
  expect(shown(view.container).alt).toBe('picture 2');
  expect(screen.getByText('2 of 2')).toBeTruthy();
});

it('asks for the saved file of a picture in the panel, also when X keeps larger files of it', () => {
  const view = render(<Gallery pictures={[picture(1, { width: 3000, height: 2000 }), picture(2)]} />).container;
  expect(shown(view).getAttribute('src')).toBe(address(1));
  expect(view.querySelectorAll('img[srcset]')).toHaveLength(0);
});

it('opens the picture that is shown in a large view over the page, at a click on it', async () => {
  const view = render(<Gallery pictures={three} />).container;
  expect(screen.queryByRole('dialog')).toBeNull();
  await userEvent.click(button('Next picture'));
  await userEvent.click(shown(view));
  expect(shown(large()).alt).toBe('picture 2');
  expect(within(large()).getByText('2 of 3')).toBeTruthy();
});

it('puts no icon for the large view on the picture', () => {
  render(<Gallery pictures={[picture(1)]} />);
  expect(button('Open the large view').innerHTML).toBe('');
  expect(button('Open the large view').title).toBe('');
});

it('opens the large view with the Enter key', async () => {
  render(<Gallery pictures={[picture(1)]} />);
  await openByKey();
  expect(shown(large()).alt).toBe('picture 1');
});

it('gives the large view the zoom', async () => {
  const view = render(<Gallery pictures={[picture(1)]} />).container;
  await userEvent.click(shown(view));
  expect(inLarge('Zoom in')).toBeTruthy();
  expect(inLarge('Zoom out')).toBeTruthy();
});

it('tells the large view which larger files X keeps of a picture', async () => {
  const view = render(<Gallery pictures={[picture(1, { width: 3000, height: 2000 }), picture(2)]} />).container;
  await userEvent.click(shown(view));
  const files = large().querySelector('img[srcset]')!.getAttribute('srcset')!;
  expect(files).toContain('made-up-1?format=jpg&name=large 2048w');
  expect(files).toContain('made-up-1?format=jpg&name=4096x4096 3000w');
});

it('shows the saved file in the large view when X does not give a larger one', async () => {
  const view = render(<Gallery pictures={[picture(1, { width: 3000, height: 2000 }), picture(2)]} />).container;
  await userEvent.click(shown(view));
  fireEvent.error(shown(large()));
  expect(shown(large()).getAttribute('src')).toBe(address(1));
  expect(large().querySelector('[class*="slide_error"]')).toBeNull();
  expect(large().querySelector('img[srcset]')).toBeNull();
});

it('shows a sign in the place of a picture that X no longer has', async () => {
  const view = render(<Gallery pictures={[picture(1)]} />).container;
  await userEvent.click(shown(view));
  fireEvent.error(shown(large()));
  expect(large().querySelector('[class*="slide_error"]')).not.toBeNull();
});

it('keeps the place of the large view after it closes', async () => {
  const view = render(<Gallery pictures={three} />).container;
  await userEvent.click(shown(view));
  await userEvent.click(inLarge('Next picture'));
  await userEvent.click(inLarge('Close'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(shown(view).alt).toBe('picture 2');
});

it('opens the large view again while the one before still fades out', async () => {
  render(<Gallery pictures={[picture(1)]} />);
  await openByKey();
  await userEvent.click(inLarge('Close'));
  await openByKey();
  // The library takes a closed view out of the page 250 ms after its Close.
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(shown(large()).alt).toBe('picture 1');
});

it('shows the description in the large view when the user asks for it', async () => {
  const view = render(<Gallery pictures={[picture(1)]} />).container;
  await userEvent.click(shown(view));
  expect(within(large()).queryByText('picture 1')).toBeNull();
  await userEvent.click(inLarge('Show the description'));
  expect(within(large()).getByText('picture 1')).toBeTruthy();
});

it('has no button for the description when no picture has one', async () => {
  const view = render(<Gallery pictures={[picture(1, { alt: '' })]} />).container;
  await userEvent.click(shown(view));
  expect(within(large()).queryByRole('button', { name: /description/ })).toBeNull();
});

it('shows the small copy of a picture that X no longer has, also in the large view', async () => {
  const db = openLibrary('9901');
  await db.pictures.put({
    bookmarkId: '1',
    n: 0,
    url: address(1),
    type: 'image/webp',
    data: new Uint8Array([1]).buffer,
    width: 4,
    height: 3,
  });
  const view = render(
    <SavedPictures db={db} bookmarkId="1">
      <Gallery pictures={three} />
    </SavedPictures>,
  ).container;
  fireEvent.error(shown(view));
  await waitFor(() => expect(shown(view).getAttribute('src')).toMatch(/^blob:/));
  expect(shown(view).alt).toBe('picture 1');
  await openByKey();
  expect(shown(large()).getAttribute('src')).toMatch(/^blob:/);
  expect(shown(large()).getAttribute('srcset')).toBeNull();
});

it('keeps the small copy of one picture when a second one is gone too', async () => {
  const db = openLibrary('9902');
  await db.pictures.bulkPut(
    [1, 2].map((n) => ({
      bookmarkId: '1',
      n: n - 1,
      url: address(n),
      type: 'image/webp',
      data: new Uint8Array([n]).buffer,
      width: 4,
      height: 3,
    })),
  );
  const view = render(
    <SavedPictures db={db} bookmarkId="1">
      <Gallery pictures={three} />
    </SavedPictures>,
  ).container;
  fireEvent.error(shown(view));
  await waitFor(() => expect(shown(view).getAttribute('src')).toMatch(/^blob:/));
  await userEvent.click(button('Next picture'));
  expect(shown(view).getAttribute('src')).toBe(address(2));
  fireEvent.error(shown(view));
  await waitFor(() => expect(shown(view).getAttribute('src')).toMatch(/^blob:/));
  expect(strip(view).map((thumb) => thumb.querySelector('img')!.getAttribute('src')!.startsWith('blob:'))).toEqual([true, true, false]);
});

it('gives the buttons for the picture that shows', async () => {
  render(<Gallery pictures={three} tools={(item) => <p>{`For ${item.alt}`}</p>} />);
  expect(screen.getByText('For picture 1')).toBeTruthy();
  await userEvent.click(button('Next picture'));
  expect(screen.getByText('For picture 2')).toBeTruthy();
});

it('as a stage it offers the larger files at once, and leaves the description to the page', () => {
  const view = render(<Gallery pictures={[picture(1, { width: 3000, height: 2000 })]} stage />).container;
  expect(shown(view).srcset).toContain('name=large');
  expect(view.querySelector('figcaption')).toBeNull();
  fireEvent.error(shown(view));
  expect(shown(view).srcset).toBe('');
  expect(shown(view).getAttribute('src')).toBe(address(1));
});

it('as a stage it shows the small copy when X has neither a larger file nor the saved one', async () => {
  const db = openLibrary('9903');
  await db.pictures.put({
    bookmarkId: '1',
    n: 0,
    url: address(1),
    type: 'image/webp',
    data: new Uint8Array([1]).buffer,
    width: 4,
    height: 3,
  });
  const view = render(
    <SavedPictures db={db} bookmarkId="1">
      <Gallery pictures={[picture(1, { width: 3000, height: 2000 })]} stage />
    </SavedPictures>,
  ).container;
  fireEvent.error(shown(view));
  fireEvent.error(shown(view));
  await waitFor(() => expect(shown(view).getAttribute('src')).toMatch(/^blob:/));
});
