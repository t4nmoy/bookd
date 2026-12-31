import { expect, it } from 'vitest';
import { tagView } from '@/lib/db/list';
import {
  WORKING_TEXT,
  acceptAllTitle,
  canSplit,
  countText,
  deleteTagLines,
  emptyListText,
  emptySearchText,
  listTitle,
  listsInWords,
  offText,
  organizeNotice,
  outsideText,
  proposalsText,
  removeLines,
  removeTitle,
  saidByText,
  splitLines,
} from './organize-text';

it('counts a list and a search', () => {
  expect(countText(1, false)).toBe('1 bookmark');
  expect(countText(2001, false)).toBe('2,001 bookmarks');
  expect(countText(0, false)).toBe('0 bookmarks');
  expect(countText(1, true)).toBe('1 result');
  expect(countText(12, true)).toBe('12 results');
});

it('names each list', () => {
  const tags = [{ id: 't1', name: 'Bread' }];
  expect(listTitle('all', tags)).toBe('All bookmarks');
  expect(listTitle('untagged', tags)).toBe('Untagged');
  expect(listTitle('notes', tags)).toBe('With notes');
  expect(listTitle('gone', tags)).toBe('No longer on X');
  expect(listTitle(tagView('t1'), tags)).toBe('Bread');
  expect(listTitle(tagView('no-such-tag'), tags)).toBe('All bookmarks');
});

it('names the tags of a list in a sentence', () => {
  const tags = [
    { id: 't1', name: 'Bread' },
    { id: 't2', name: 'Pasta' },
    { id: 't3', name: 'Rice' },
  ];
  expect(listsInWords('all', tags)).toBe('"All bookmarks"');
  expect(listsInWords(tagView('t2'), tags)).toBe('"Pasta"');
  expect(listsInWords(tagView('t2', 't1'), tags)).toBe('"Pasta" and "Bread"');
  expect(listsInWords(tagView('t1', 't2', 't3'), tags)).toBe('"Bread", "Pasta", and "Rice"');
});

it('says why a list is empty', () => {
  expect(emptyListText('all')).toBe('No bookmarks yet. Bookmark a post on X and it shows up here.');
  expect(emptyListText('untagged')).toBe('Every bookmark has a tag.');
  expect(emptyListText('notes')).toBe('No bookmark has a note yet. Open a bookmark and write in "Your note".');
  expect(emptyListText(tagView('t1'))).toBe(
    'No bookmark has this tag yet. Open a bookmark and choose "Tag", or drag a bookmark onto the tag.',
  );
  expect(emptyListText(tagView('t1', 't2'))).toBe('No bookmark has any of these tags yet.');
});

it('names the ways of search that are off', () => {
  expect(offText(['Text in pictures'])).toBe('"Text in pictures" is off.');
  expect(offText(['Text in pictures', 'Similar meaning'])).toBe('"Text in pictures" and "Similar meaning" are off.');
});

it('says what a search with no result looked at', () => {
  const only = (way: string) => ({
    postWords: way === 'post',
    pictureText: way === 'picture',
    meaning: way !== 'sight',
    pictureMeaning: way === 'sight',
  });
  expect(emptySearchText(only('post'), true)).toBe('No bookmark matches this search.');
  expect(emptySearchText(only('post'), false)).toBe('No bookmark has these words.');
  expect(emptySearchText(only('picture'), false)).toBe('No picture has these words.');
  expect(emptySearchText(only('meaning'), false)).toBe('Search by meaning has no answer yet.');
  expect(emptySearchText(only('sight'), false)).toBe('"What pictures show" has no answer yet.');
});

it('says how many bookmarks a deleted tag has', () => {
  expect(deleteTagLines(0)).toEqual(['No bookmark has this tag.']);
  expect(deleteTagLines(1)).toEqual(['1 bookmark has this tag. It stays in your library.']);
  expect(deleteTagLines(1200)).toEqual(['1,200 bookmarks have this tag. They stay in your library.']);
});

it('says what a removal does', () => {
  const one = 'Bookd deletes its copy, with the tags and your note. Nothing changes on X.';
  const several = 'Bookd deletes its copies, with their tags and your notes. Nothing changes on X.';
  const comesBack = 'A post that is still bookmarked on X comes back at a later sync, as a new bookmark.';
  expect(removeTitle(1)).toBe('Remove this bookmark from your library?');
  expect(removeTitle(1200)).toBe('Remove 1,200 bookmarks from your library?');
  expect(removeLines({ total: 1, gone: 0 })).toEqual([
    one,
    'While the post is bookmarked on X, a later sync brings it back as a new bookmark.',
  ]);
  expect(removeLines({ total: 1, gone: 1 })).toEqual([one, 'This post is no longer on X. Bookd cannot load it again.']);
  expect(removeLines({ total: 12, gone: 0 })).toEqual([several, comesBack]);
  expect(removeLines({ total: 12, gone: 3 })).toEqual([several, comesBack, '3 of them are no longer on X. Bookd cannot load those again.']);
  expect(removeLines({ total: 12, gone: 1 })).toEqual([several, comesBack, '1 of them is no longer on X. Bookd cannot load it again.']);
  expect(removeLines({ total: 12, gone: 12 })).toEqual([several, 'They are no longer on X. Bookd cannot load them again.']);
});

it('counts the proposals and the bookmarks outside them', () => {
  expect(proposalsText(1)).toBe('1 suggestion');
  expect(proposalsText(14)).toBe('14 suggestions');
  expect(outsideText(0)).toBe('Every untagged bookmark is in one of these groups.');
  expect(outsideText(1)).toBe('1 untagged bookmark is in none of these groups.');
  expect(outsideText(1240)).toBe('1,240 untagged bookmarks are in none of these groups.');
  expect(acceptAllTitle(1)).toBe('Accept the suggestion?');
  expect(acceptAllTitle(14)).toBe('Accept all 14 suggestions?');
});

it('says what a run of proposals and of "Tag the untagged" did', () => {
  expect(WORKING_TEXT.propose).toBe('Bookd looks for groups in your untagged bookmarks…');
  expect(WORKING_TEXT.tag).toBe('Bookd looks for bookmarks that fit your tags…');
  // The proposals speak for themselves: their page opens.
  expect(organizeNotice('propose', { count: 3, few: false })).toBeNull();
  expect(organizeNotice('propose', { count: 0, few: false })).toBe('Bookd found no new group of bookmarks that belong together.');
  expect(organizeNotice('tag', { count: 0, few: false })).toBe('No untagged bookmark is close enough to one of your tags.');
  expect(organizeNotice('tag', { count: 1, few: false })).toBe('1 bookmark got a tag.');
  expect(organizeNotice('tag', { count: 1240, few: false })).toBe('1,240 bookmarks got a tag.');
  for (const kind of ['propose', 'tag'] as const) {
    expect(organizeNotice(kind, { count: 0, few: 'library' })).toBe('Bookd needs 50 bookmarks or more for this.');
    expect(organizeNotice(kind, { count: 0, few: 'unread' })).toBe(
      'Bookd has not read enough of your bookmarks yet. Try again when it has read them.',
    );
    expect(organizeNotice(kind, null)).toBe('Bookd could not do this now. Try again in a moment.');
  }
});

const SPLIT = { main: { name: 'infosec' }, count: 20, extras: [{ name: 'linux', word: 'linux', bookmarkIds: ['1', '2', '3', '4'] }] };

it('says what a split would do', () => {
  expect(splitLines('cybersecurity linux infosec', SPLIT, [])).toEqual([
    '"infosec" goes on all 20 bookmarks of this tag.',
    '"linux" goes only on the 4 bookmarks that say it.',
    'Then Bookd deletes "cybersecurity linux infosec".',
  ]);
  expect(canSplit('cybersecurity linux infosec', SPLIT)).toBe(true);
  // One bookmark, and tags of the user that have these names already.
  const small = { main: { name: 'infosec' }, count: 1, extras: [{ name: 'linux', word: 'linux', bookmarkIds: ['1'] }] };
  expect(splitLines('Infosec Linux', small, ['Linux', 'Bread', 'INFOSEC'])).toEqual([
    '"infosec" goes on the bookmark of this tag.',
    '"linux" goes only on the 1 bookmark that says it.',
    'You have the tags "INFOSEC" and "Linux" already: the bookmark joins them.',
    'Then Bookd deletes "Infosec Linux".',
  ]);
  expect(splitLines('a b', { ...small, extras: [] }, ['infosec'])).toEqual([
    '"infosec" goes on the bookmark of this tag.',
    'You have the tag "infosec" already: the bookmark joins it.',
    'Then Bookd deletes "a b".',
  ]);
});

it('says why a tag cannot be split', () => {
  expect(splitLines('a b', undefined, [])).toEqual(['Bookd looks at the bookmarks of this tag…']);
  expect(splitLines('a b', null, [])).toEqual(['Bookd could not do this now. Try again in a moment.']);
  expect(splitLines('a b', { main: null, count: 0, extras: [] }, [])).toEqual(['No bookmark has this tag.']);
  expect(splitLines('a b', { main: null, count: 3, extras: [] }, [])).toEqual([
    'Bookd found no word that the bookmarks of this tag share.',
  ]);
  // The one tag that Bookd found has the name of the tag itself.
  expect(splitLines('Linux', { main: { name: 'linux' }, count: 3, extras: [] }, [])).toEqual([
    'Bookd found no shorter tag for these bookmarks.',
  ]);
  for (const answer of [undefined, null, { main: null, count: 3, extras: [] }, { main: { name: 'linux' }, count: 3, extras: [] }]) {
    expect(canSplit('Linux', answer)).toBe(false);
  }
  // A further tag is a reason to split a tag that keeps its name.
  const further = { main: { name: 'linux' }, count: 3, extras: [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1', '2', '3'] }] };
  expect(canSplit('Linux', further)).toBe(true);
  expect(splitLines('Linux', further, [])).toEqual([
    '"Linux" stays on all 3 bookmarks of this tag.',
    '"infosec" goes only on the 3 bookmarks that say it.',
  ]);
});

it('says how many bookmarks of a group say the word of a further tag', () => {
  expect(saidByText(4, 'performance')).toBe('4 bookmarks of this group say "performance"');
  expect(saidByText(1, 'cron')).toBe('1 bookmark of this group says "cron"');
});
