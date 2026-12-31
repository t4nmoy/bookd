import { expect, it } from 'vitest';
import { makeBookmark, makeLink, makeMedia, makePost } from '@/lib/testing/make-post';
import { type LibraryFile, fileName, readLibraryFile } from './library-file';

const quoted = { ...makePost(9), article: { id: 'a1', title: 'Long read', previewText: 'It starts' } };
const FILE: LibraryFile = {
  app: 'bookd',
  version: 1,
  savedAt: 5000,
  account: { userId: '42', handle: 'sara' },
  bookmarks: [
    makeBookmark(1),
    makeBookmark(2, { quoted, links: [makeLink()], media: [makeMedia(), makeMedia('video')], onX: 0, note: 'mine' }),
  ],
  tags: [{ id: 't1', name: 'Bread', color: 3, word: 'bread' }],
  bookmarkTags: [
    { bookmarkId: '1', tagId: 't1' },
    { bookmarkId: '2', tagId: 't1', auto: true },
  ],
  tagRejections: [{ bookmarkId: '1', tagId: 't2' }],
  proposals: [{ id: 'p1', name: 'Rye', nameFrom: 'words', bookmarkIds: ['1', '2'], state: 'dropped' }],
  raw: [{ id: '2', raw: { madeUp: 2 } }],
  pictures: [
    { bookmarkId: '2', n: 0, url: 'https://pbs.twimg.com/media/made-up.jpg', type: 'image/webp', width: 4, height: 3, data: 'AAEC' },
  ],
  pictureTexts: [{ bookmarkId: '2', source: 'ocr:0', text: 'Rye' }],
};
const changed = (change: (file: any) => void) => {
  const file = structuredClone(FILE);
  change(file);
  return readLibraryFile(JSON.stringify(file));
};

it('reads what an export wrote', () => {
  expect(readLibraryFile(JSON.stringify(FILE))).toEqual(FILE);
});

it('refuses a file that is not from Bookd, or that is damaged', () => {
  for (const text of ['', 'hello', 'null', '[]', '{}', '{"app":"other","version":1}', JSON.stringify(FILE).slice(0, -20)])
    expect(readLibraryFile(text)).toBe('unreadable');
});

it('refuses a file with a part that the page could not show', () => {
  expect(changed((file) => delete file.tags)).toBe('unreadable');
  expect(changed((file) => (file.account.userId = '../42'))).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[0].id = '1/../2'))).toBe('unreadable');
  expect(changed((file) => delete file.bookmarks[0].author.name)).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[0].author.handle = '../sara'))).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[1].quoted.id = 'nine'))).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[1].quoted.links = [{}]))).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[1].media[0].type = 'song'))).toBe('unreadable');
  expect(changed((file) => (file.bookmarks[1].onX = 2))).toBe('unreadable');
  expect(changed((file) => (file.pictures[0].data = '%'))).toBe('unreadable');
});

it('tells a file of a newer Bookd from a damaged one', () => {
  expect(readLibraryFile('{"app":"bookd","version":2,"shelves":[]}')).toBe('newer');
});

it('names the file after the account and the day', () => {
  expect(fileName('sara', new Date(2026, 11, 31, 23, 59).getTime())).toBe('bookd-sara-2026-12-31.json');
});
