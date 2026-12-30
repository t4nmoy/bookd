import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { mediaOf } from '@/lib/media/media-of';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { DownloadDialog } from './DownloadDialog';
import { FOLDER_PROBLEM } from './media-text';
import type { MediaKind } from './use-list-media';

afterEach(() => vi.unstubAllGlobals());

const bestVideo = { url: 'https://video.twimg.com/1.mp4', bytes: 2_500_000_000 };
const media = mediaOf(makeBookmark(1, { media: [makeMedia(), makeMedia(), { ...makeMedia('video'), bestVideo }] }));
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const choose = () => screen.getByRole('button', { name: 'Choose a folder' });

async function show(userId: string, kind: MediaKind = 'all', list = media) {
  const on = { onStart: vi.fn(), onProblem: vi.fn(), onClose: vi.fn() };
  render(<DownloadDialog db={openLibrary(userId)} media={list} from='From "Bread".' kind={kind} {...on} />);
  await screen.findByRole('dialog', { name: 'Download media' });
  return on;
}

it('starts with the pictures and without the videos, and says how large they are', async () => {
  vi.stubGlobal('showDirectoryPicker', async () => ({ name: 'Bookd media' }));
  const on = await show('9840');
  expect(box(/^2 pictures/).checked).toBe(true);
  expect(box(/^1 video or GIF.*about 2.5 GB/).checked).toBe(false);
  await userEvent.click(choose());
  expect(on.onStart.mock.calls[0]![0].files.map(({ kind }: { kind: string }) => kind)).toEqual(['image/', 'image/']);
  expect(on.onStart.mock.calls[0]![0].folder.name).toBe('Bookd media');
});

it('starts with the videos when the grid shows only videos', async () => {
  await show('9841', 'videos');
  expect(box(/pictures/).checked).toBe(false);
  expect(box(/video/).checked).toBe(true);
  await userEvent.click(box(/video/));
  expect(choose()).toHaveProperty('disabled', true);
});

it('stays open when the user chooses no folder', async () => {
  vi.stubGlobal('showDirectoryPicker', () => Promise.reject(new DOMException('', 'AbortError')));
  const on = await show('9842');
  await userEvent.click(choose());
  expect(on.onStart).not.toHaveBeenCalled();
  expect(on.onClose).not.toHaveBeenCalled();
});

it('says when Chrome does not open the folder', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('showDirectoryPicker', () => Promise.reject(new DOMException('', 'SecurityError')));
  const on = await show('9843');
  await userEvent.click(choose());
  expect(on.onProblem).toHaveBeenCalledWith(FOLDER_PROBLEM);
  expect(on.onClose).toHaveBeenCalledOnce();
});
