import { expect, it } from 'vitest';
import { doneLines, exportLines, importLines } from './backup-text';

const savedAt = new Date(2026, 11, 31, 12).getTime();
const NOTHING = { bookmarks: 0, tags: 0, notes: 0, retagged: 0 };
const sara = { userId: '1', handle: 'sara' };

it('says what goes into the file and when the last one was made', () => {
  expect(exportLines({ bookmarks: 2001, tags: 12, notes: 1 }, null).slice(0, 2)).toEqual([
    '2,001 bookmarks, 12 tags, and 1 note.',
    'Last export: never.',
  ]);
  expect(exportLines({ bookmarks: 1, tags: 0, notes: 0 }, savedAt).slice(0, 2)).toEqual([
    '1 bookmark, 0 tags, and 0 notes.',
    'Last export: December 31, 2026.',
  ]);
});

it('names what is new, and leaves out what is not', () => {
  expect(importLines({ account: sara, savedAt }, { bookmarks: 40, tags: 2, notes: 3, retagged: 5 }, sara)).toEqual([
    'From @sara, December 31, 2026.',
    'New here: 40 bookmarks, 2 tags, and 3 notes.',
    '5 of your bookmarks get tags from the file.',
    'Nothing in your library is deleted.',
  ]);
  expect(importLines({ account: sara, savedAt }, { ...NOTHING, notes: 1 }, sara)[1]).toBe('New here: 1 note.');
  expect(importLines({ account: sara, savedAt }, { ...NOTHING, retagged: 1 }, sara)[1]).toBe(
    '1 of your bookmarks gets tags from the file.',
  );
  expect(importLines({ account: sara, savedAt }, NOTHING, sara)).toEqual([
    'From @sara, December 31, 2026.',
    'Your library has everything that is in this file.',
  ]);
});

it('names both accounts when the file is from another one', () => {
  const lines = importLines({ account: sara, savedAt }, { ...NOTHING, bookmarks: 1 }, { userId: '2', handle: 'lee' });
  expect(lines[1]).toContain('This library is for @lee.');
  expect(lines[1]).toContain('@sara');
});

it('says what the import added', () => {
  expect(doneLines({ bookmarks: 40, tags: 2, notes: 0, retagged: 0 })[0]).toBe('Added 40 bookmarks and 2 tags.');
  expect(doneLines({ ...NOTHING, retagged: 5 })).toEqual(['5 of your bookmarks got tags from the file.']);
});
