import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { filesOf } from '@/lib/media/media-files';
import { mediaOf } from '@/lib/media/media-of';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { DownloadLine } from './DownloadLine';

const files = filesOf(mediaOf(makeBookmark(1, { media: Array.from({ length: 10 }, () => makeMedia()) })));

function show(userId: string, ask: typeof fetch) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(ask);
  const folder = { name: 'Bookd media', has: async () => false, write: vi.fn(async () => {}) };
  const on = { onEnd: vi.fn(), onClose: vi.fn() };
  const job = { files, folder };
  render(
    <StrictMode>
      <DownloadLine db={openLibrary(userId)} job={job} {...on} />
    </StrictMode>,
  );
  return { ...on, folder };
}

it('saves the files and says how many are in the folder', async () => {
  const t = show('9850', async () => new Response('data', { headers: { 'content-type': 'image/jpeg' } }));
  expect((await screen.findByRole('status', { name: '' })).tagName).toBe('SPAN');
  await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('10 files are in "Bookd media".'));
  expect(t.onEnd).toHaveBeenCalledOnce();
  expect(t.folder.write).toHaveBeenCalledTimes(10);
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(t.onClose).toHaveBeenCalledOnce();
});

it('stops at the button', async () => {
  const t = show(
    '9851',
    (_url, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))),
  );
  expect(screen.getByRole('progressbar', { name: 'Download' }).getAttribute('aria-valuenow')).toBe('0');
  await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
  await vi.waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/^Stopped: 0 of 10/));
  expect(t.onEnd).toHaveBeenCalledOnce();
  expect(t.folder.write).not.toHaveBeenCalled();
});
