import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { mediaOf } from '@/lib/media/media-of';
import type { Media } from '@/lib/model';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { MediaViewer } from './MediaViewer';
import { fakeOrganise } from './testing';

const picture = (name: string, alt = ''): Media => ({ ...makeMedia('photo', alt), url: `https://pbs.twimg.com/media/${name}.jpg` });

function viewer(items: Media[], at: number, over: Partial<Parameters<typeof MediaViewer>[0]> = {}) {
  const all = mediaOf(makeBookmark(1, { media: items }));
  const { actions, wrap } = fakeOrganise();
  const steps = { onPrevious: vi.fn(), onNext: vi.fn() };
  const view = render(
    wrap(
      <MediaViewer media={all[at]!} all={all} {...steps} {...over}>
        <p>The post</p>
      </MediaViewer>,
    ),
  ).container;
  return { all, actions, view, ...steps };
}
const button = (name: string) => screen.getByRole('button', { name });

it('shows the open picture with its description, its place in the post and the post', () => {
  viewer([picture('a'), picture('b', 'A loaf of bread')], 1);
  expect(screen.getByRole('img', { name: 'A loaf of bread' }).getAttribute('src')).toBe('https://pbs.twimg.com/media/b.jpg');
  expect(screen.getByText('A loaf of bread').tagName).toBe('FIGCAPTION');
  expect(screen.getByText('2 of 2')).toBeTruthy();
  expect(screen.getByText('The post')).toBeTruthy();
});

it('gives the text and the files of the open picture', async () => {
  const t = viewer([picture('a'), picture('b')], 1, { text: 'Raise your prices' });
  expect(button('Copy text')).toBeTruthy();
  await userEvent.click(button('Download'));
  await userEvent.click(button('Download all 2'));
  expect(t.actions.download.mock.calls).toEqual([[[t.all[1]]], [t.all]]);
});

it('goes to the picture before and after it, and stops at the ends', async () => {
  const t = viewer([picture('a')], 0, { onPrevious: undefined });
  expect(button('Previous picture')).toHaveProperty('disabled', true);
  await userEvent.click(button('Next picture'));
  expect(t.onNext).toHaveBeenCalledOnce();
  expect(screen.queryByText('1 of 1')).toBeNull();
});

it('plays the best file of a video, and goes on with the smaller one when that does not load', () => {
  const best = 'https://video.twimg.com/amplify_video/1/vid/large.mp4';
  const { view } = viewer([makeMedia('video')], 0, { bestVideo: best });
  const video = view.querySelector('video')!;
  expect([video.controls, video.src, video.autoplay]).toEqual([true, best, false]);
  fireEvent.error(video);
  expect([video.src, video.autoplay]).toEqual([makeMedia('video').videoUrl, true]);
  fireEvent.error(video);
  expect(video.src).toBe(makeMedia('video').videoUrl);
});

it('plays the file that it knows when no better one is known', () => {
  const { view } = viewer([makeMedia('video')], 0);
  expect(view.querySelector('video')!.src).toBe(makeMedia('video').videoUrl);
});

it('takes the focus when it opens', () => {
  const { view } = viewer([picture('a')], 0);
  expect(view.querySelector('.viewer')!.contains(document.activeElement)).toBe(true);
});
