import { expect, it } from 'vitest';
import type { SaveCounts } from '@/lib/media/save-files';
import { saveText, sizeText } from './media-text';

const counts = (over: Partial<SaveCounts>): SaveCounts => ({ total: 1204, saved: 0, there: 0, copies: 0, gone: 0, failed: 0, ...over });

it('gives a size with two digits', () => {
  expect([400_000, 4_260_000, 382_000_000, 190_400_000_000].map(sizeText)).toEqual([
    'less than 1 MB',
    'about 4.3 MB',
    'about 380 MB',
    'about 190 GB',
  ]);
});

it('says how far a download is', () => {
  expect(saveText('Media', counts({ saved: 200, there: 10, gone: 3, failed: 1 }), null)).toBe(
    'Downloading into "Media": 214 of 1,204. Keep this page open.',
  );
});

it('says what the folder has at the end, and why a file is not there', () => {
  expect(saveText('Media', counts({ saved: 1000, there: 204 }), 'done')).toBe('1,204 files are in "Media".');
  expect(saveText('Media', counts({ total: 1, saved: 1 }), 'done')).toBe('1 file is in "Media".');
  expect(saveText('Media', counts({ saved: 1200, copies: 9, gone: 1, failed: 3 }), 'done')).toBe(
    '1,200 of 1,204 files are in "Media". X no longer has 9 of them: those are small copies. 1 file is no longer on X, and Bookd has no copy. X did not give 3 files.',
  );
});

it('says how to go on after a stop', () => {
  expect(saveText('Media', counts({ saved: 200 }), 'stopped')).toBe(
    'Stopped: 200 of 1,204 files are in "Media". Download into the same folder again to get the rest.',
  );
  expect(saveText('Media', counts({}), 'no-answer')).toMatch(/^X gives no files at the moment: 0 of 1,204/);
  expect(saveText('Media', counts({}), 'folder')).toMatch(/^Bookd could not write into "Media"/);
});
