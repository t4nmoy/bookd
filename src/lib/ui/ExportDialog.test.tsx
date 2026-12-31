import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { lastExportAt } from '@/lib/backup/export-library';
import { openLibrary } from '@/lib/db/library';
import { countLists } from '@/lib/db/list';
import { makeBookmark } from '@/lib/testing/make-post';
import type { DialogAsk } from './actions';
import { EXPORT_PROBLEM } from './backup-text';
import { showLibraryDialog } from './testing';

const EXPORT: DialogAsk = { kind: 'export' };

async function library(userId: string) {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { note: 'mine' })]);
  return db;
}

it('says what goes into the file, saves it, and remembers the day', async () => {
  const db = await library('7101');
  const t = await showLibraryDialog(db, EXPORT);
  const dialog = await screen.findByRole('alertdialog', { name: 'Export library' });
  expect(dialog.textContent).toContain('2 bookmarks, 0 tags, and 1 note.');
  expect(dialog.textContent).toContain('Last export: never.');
  expect(dialog.textContent).toContain('not encrypted');
  await userEvent.click(screen.getByRole('button', { name: 'Save file' }));
  await vi.waitFor(() => expect(t.onClose).toHaveBeenCalledOnce());
  expect(t.startDownload).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^blob:/),
    expect.stringMatching(/^bookd-sara-\d{4}-\d\d-\d\d\.json$/),
  );
  expect(await lastExportAt(db)).toBeGreaterThan(0);
});

it('says when Chrome did not save the file, and does not count it as an export', async () => {
  const db = await library('7102');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const t = await showLibraryDialog(db, EXPORT);
  t.startDownload.mockRejectedValue(new Error('Download canceled by the user'));
  await userEvent.click(await screen.findByRole('button', { name: 'Save file' }));
  await vi.waitFor(() => expect(t.onProblem).toHaveBeenLastCalledWith(EXPORT_PROBLEM));
  expect(t.onClose).toHaveBeenCalled();
  expect(await lastExportAt(db)).toBeNull();
  expect((await countLists(db)).all).toBe(2);
});
