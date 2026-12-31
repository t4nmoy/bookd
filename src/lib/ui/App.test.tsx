import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import type { MeaningHit, OrganizeAnswer } from '@/lib/indexer/messages';
import { proposalsPage, saveProposals } from '@/lib/db/proposals';
import { savePage, startFullSync } from '@/lib/db/save-page';
import { addAutoTags, addTag, deleteTag, ensureTag } from '@/lib/db/tags';
import type { ToBackground } from '@/lib/sync/messages';
import { IDLE_STATUS, accountItem, syncStatusItem } from '@/lib/sync/status';
import { makeBookmark, makeEntry, makeMedia, makeParsedPage } from '@/lib/testing/make-post';
import { readSavedPost } from '@/lib/x/parse';
import { makeXPost } from '@/lib/x/testing/make-x-page';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import { App } from './App';
import { carry } from './drag';
import type { IndexClient } from './index-client';
import { SAVE_PROBLEM } from './organize-text';
import { type SearchIn, searchInItem, sidebarItem, widthsItem } from './settings';
import { fakeTransfer, giveTheListRoom, pickMergeTag } from './testing';

beforeEach(() => fakeBrowser.reset());

function sent(): ToBackground[] {
  const messages: ToBackground[] = [];
  fakeBrowser.runtime.onMessage.addListener((message: ToBackground) => {
    messages.push(message);
  });
  return messages;
}

it('asks for one automatic sync and shows the sync line alone before an account is known', async () => {
  const messages = sent();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  expect((await screen.findByRole('status')).textContent).toBe('Bookd has not loaded your bookmarks yet.');
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(messages).toEqual([{ type: 'sync/request', kind: 'auto' }]);
});

it('asks for a check when the user comes back to the page, and not when they leave it', async () => {
  const messages = sent();
  const { unmount } = render(<App />);
  await screen.findByRole('status');
  messages.length = 0;
  const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  expect(messages).toEqual([]);
  seen.mockReturnValue('visible');
  fireEvent(document, new Event('visibilitychange'));
  expect(messages).toEqual([{ type: 'sync/check', from: 'dashboard' }]);
  unmount();
  fireEvent(document, new Event('visibilitychange'));
  expect(messages).toHaveLength(1);
  seen.mockRestore();
});

it('shows the lists and the handle of the account', async () => {
  sent();
  await accountItem.setValue({ userId: '700', handle: 'owner' });
  await openLibrary('700').bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { onX: 0 })]);
  render(<App />);
  expect(await screen.findByText('@owner')).toBeTruthy();
  expect(await screen.findByText('No longer on X')).toBeTruthy();
  expect(nav().getByText('All bookmarks').closest('button')!.querySelector('.sidebar__count')!.textContent).toBe('2');
});

it('says that not all bookmarks are loaded while a full sync is unfinished', async () => {
  sent();
  await accountItem.setValue({ userId: '701', handle: 'owner' });
  const db = openLibrary('701');
  await startFullSync(db, 1);
  await savePage(db, makeParsedPage([1, 2], 'c1'), { mode: 'full', cursorAfter: 'c1', now: 2 });
  render(<App />);
  expect(await screen.findByText('2 bookmarks loaded so far. Press Sync to load the rest.')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('Sync not finished');
});

// A search by meaning with no offscreen document: the model is ready, and every search gets these hits.
// pictures: the hits by what a picture shows.
function index(hits: MeaningHit[] | null, pictures: MeaningHit[] | null = null) {
  const client: IndexClient = {
    search: async () => ({ hits, pictures }),
    see: () => {},
    watch: (onState) => {
      onState({ model: 'ready', download: null, full: false, revision: 1 });
      return () => {};
    },
    forget: () => {},
    propose: async () => null,
    tagUntagged: async () => null,
    split: async () => null,
    close: () => {},
  };
  return () => client;
}

it('lists a bookmark that is close in meaning and has none of the words', async () => {
  sent();
  await accountItem.setValue({ userId: '702', handle: 'owner' });
  await savePage(openLibrary('702'), makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now: 1 });
  const view = render(<App connect={index([{ bookmarkId: '2', score: 0.7 }])} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'long hikes');
  // The test page has no layout, so the list draws no row. Its height is the room for one row: the one hit.
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  expect(screen.queryByText('No bookmark has these words.')).toBeNull();
  expect(screen.getByText('Search by meaning: reading your bookmarks, 2 left.')).toBeTruthy();
});

it('says that no bookmark matches when words and meaning find none', async () => {
  sent();
  await accountItem.setValue({ userId: '703', handle: 'owner' });
  await savePage(openLibrary('703'), makeParsedPage([1]), { mode: 'quick', cursorAfter: null, now: 1 });
  render(<App connect={index([])} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'long hikes');
  expect(await screen.findByText('No bookmark matches this search.')).toBeTruthy();
});

it('hides the results of a way of search that the user turns off, and brings them back', async () => {
  sent();
  await accountItem.setValue({ userId: '9910', handle: 'owner' });
  const db = openLibrary('9910');
  await savePage(db, makeParsedPage([1, 2, 3]), { mode: 'quick', cursorAfter: null, now: 1 });
  await db.texts.put({ bookmarkId: '1', source: 'ocr:0', text: 'Raise your prices', rev: 1 });
  // By words: the picture of bookmark 1. By meaning: bookmark 2, and the text in a picture of bookmark 3.
  const hits = [
    { bookmarkId: '2', score: 0.7 },
    { bookmarkId: '3', score: 0.69, picture: 0 },
  ];
  const view = render(<App connect={index(hits)} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'prices');
  await vi.waitFor(() => expect(rowsShown(view)).toBe(3));
  await userEvent.click(screen.getByRole('button', { name: 'Search in' }));
  const box = (name: string) => screen.findByRole('menuitemcheckbox', { name });
  await userEvent.click(await box('Text in pictures'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(await box('Similar meaning'));
  await screen.findByText('No bookmark has these words.');
  expect(await searchInItem.getValue()).toEqual({ postWords: true, pictureText: false, meaning: false, pictureMeaning: false });
  await userEvent.click(await box('Text in pictures'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(await box('Similar meaning'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(3));
});

it('searches without the words of the posts when the user turns them off', async () => {
  sent();
  // A value from before "Words in the post" had a checkbox.
  await searchInItem.setValue({ pictureText: true, meaning: false } as SearchIn);
  await accountItem.setValue({ userId: '9911', handle: 'owner' });
  const db = openLibrary('9911');
  await savePage(db, makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now: 1 });
  await db.texts.put({ bookmarkId: '2', source: 'ocr:0', text: 'A postgres poster', rev: 1 });
  const view = render(<App connect={index(null)} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'postgres');
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  await userEvent.click(screen.getByRole('button', { name: 'Search in (some are off)' }));
  const box = (name: string) => screen.findByRole('menuitemcheckbox', { name });
  await userEvent.click(await box('Words in the post'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(await box('Similar meaning'));
  await userEvent.click(await box('Text in pictures'));
  await screen.findByText('Search by meaning has no answer yet.');
});

it('a search with no result turns on the ways that are off, and starts no download', async () => {
  sent();
  await searchInItem.setValue({ postWords: true, pictureText: false, meaning: false, pictureMeaning: false });
  await accountItem.setValue({ userId: '9913', handle: 'owner' });
  await savePage(openLibrary('9913'), makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now: 1 });
  const view = render(<App connect={index([{ bookmarkId: '2', score: 0.7 }])} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'long hikes');
  await screen.findByText('"Text in pictures" and "Similar meaning" are off.');
  await userEvent.click(screen.getByRole('button', { name: 'Turn them on' }));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  expect(await searchInItem.getValue()).toEqual(searchInItem.fallback);
});

it('shows what a picture finds only after the user turns that on', async () => {
  sent();
  await accountItem.setValue({ userId: '9912', handle: 'owner' });
  await savePage(openLibrary('9912'), makeParsedPage([1, 2, 3]), { mode: 'quick', cursorAfter: null, now: 1 });
  const view = render(<App connect={index([{ bookmarkId: '2', score: 0.7 }], [{ bookmarkId: '3', score: 0.3, picture: 0 }])} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'long hikes');
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(screen.getByRole('button', { name: 'Search in' }));
  await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'What pictures show' }));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Similar meaning' }));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
});

it('counts the band of search by meaning inside the open list', async () => {
  sent();
  await accountItem.setValue({ userId: '704', handle: 'owner' });
  await openLibrary('704').bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { onX: 0 }), makeBookmark(3, { onX: 0 })]);
  const hits = [
    { bookmarkId: '1', score: 0.9 },
    { bookmarkId: '2', score: 0.75 },
    { bookmarkId: '3', score: 0.66 },
  ];
  const view = render(<App connect={index(hits)} />);
  await userEvent.type(await screen.findByRole('searchbox'), 'long hikes');
  // Bookmarks 2 and 3 are more than the band under bookmark 1.
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(screen.getByText('No longer on X'));
  // In their own list, bookmark 2 is the best one and bookmark 3 is inside its band.
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
});

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;
// The test page has no layout, so the list draws no row. Its height is the room for its rows, and a little over the first one.
const rowsShown = (view: { container: HTMLElement }) =>
  Math.floor(Number.parseInt(view.container.querySelector<HTMLElement>('.list__space')?.style.height ?? '0', 10) / 104);
const nav = () => within(screen.getByRole('navigation'));
// The first look at the sidebar: it is on the page when the library is read.
const inNav = async (text: string) => within(await screen.findByRole('navigation')).findByText(text);
const title = () => screen.getByRole('heading', { level: 1 }).textContent;

it('makes a tag with "New tag" and shows it in the sidebar', async () => {
  sent();
  await accountItem.setValue({ userId: '710', handle: 'owner' });
  await openLibrary('710').bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'New tag' }));
  await userEvent.keyboard('Bread{Enter}');
  const bread = await inNav('Bread');
  expect(bread.closest('button')!.querySelector('.sidebar__count')!.textContent).toBe('0');
  expect(title()).toBe('All bookmarks');
});

it('lists the bookmarks of the open tag alone, and searches inside it', async () => {
  sent();
  await accountItem.setValue({ userId: '711', handle: 'owner' });
  const db = openLibrary('711');
  await savePage(db, makeParsedPage([1, 2, 3]), quick);
  await addTag(db, ['2'], (await ensureTag(db, 'Bread'))!.id);
  const hits = [
    { bookmarkId: '1', score: 0.9 },
    { bookmarkId: '2', score: 0.85 },
  ];
  const view = render(<App connect={index(hits)} />);
  await vi.waitFor(() => expect(rowsShown(view)).toBe(3));
  expect(screen.getByText('3 bookmarks')).toBeTruthy();
  await userEvent.click(await inNav('Bread'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  expect(title()).toBe('Bread');
  expect(screen.getByText('1 bookmark')).toBeTruthy();
  await userEvent.click(nav().getByText('Untagged'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  await userEvent.type(screen.getByRole('searchbox'), 'long hikes');
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  expect(screen.getByText('1 result')).toBeTruthy();
  await userEvent.click(nav().getByText('All bookmarks'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
});

it('says that a tag has no bookmark yet', async () => {
  sent();
  await accountItem.setValue({ userId: '712', handle: 'owner' });
  const db = openLibrary('712');
  await db.bookmarks.put(makeBookmark(1));
  await ensureTag(db, 'Bread');
  render(<App />);
  await userEvent.click(await inNav('Bread'));
  expect(await screen.findByText('No bookmark has this tag yet.', { exact: false })).toBeTruthy();
});

it('goes back to all bookmarks when the open tag is deleted', async () => {
  sent();
  await accountItem.setValue({ userId: '713', handle: 'owner' });
  const db = openLibrary('713');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addTag(db, ['1'], bread);
  const view = render(<App />);
  await userEvent.click(await inNav('Bread'));
  await vi.waitFor(() => expect(title()).toBe('Bread'));
  await deleteTag(db, bread);
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
});

it('follows the open tag into the tag that takes it', async () => {
  sent();
  await accountItem.setValue({ userId: '714', handle: 'owner' });
  const db = openLibrary('714');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2), makeBookmark(3)]);
  await addTag(db, ['1'], (await ensureTag(db, 'Bread'))!.id);
  await addTag(db, ['2'], (await ensureTag(db, 'Pasta'))!.id);
  const view = render(<App />);
  await userEvent.click(await inNav('Bread'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(1));
  await userEvent.click(screen.getByRole('button', { name: 'Manage the tag Bread' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Merge into another tag' }));
  await pickMergeTag('Pasta');
  await userEvent.click(await screen.findByRole('button', { name: 'Merge' }));
  await vi.waitFor(() => expect(title()).toBe('Pasta'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  expect(nav().queryByText('Bread')).toBeNull();
});

it('splits a tag into short tags after the question, and the open list goes to the main tag', async () => {
  sent();
  await accountItem.setValue({ userId: '716', handle: 'owner' });
  const db = openLibrary('716');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2), makeBookmark(3)]);
  await addTag(db, ['1', '2'], (await ensureTag(db, 'linux infosec cron'))!.id);
  const asked: string[] = [];
  const client: IndexClient = {
    ...index(null)(),
    split: async (tagId) => {
      asked.push(tagId);
      return { main: { name: 'linux', word: 'linux' }, count: 2, extras: [{ name: 'infosec', word: 'infosec', bookmarkIds: ['2'] }] };
    },
  };
  const view = render(<App connect={() => client} />);
  await userEvent.click(await inNav('linux infosec cron'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  await userEvent.click(screen.getByRole('button', { name: 'Manage the tag linux infosec cron' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Split into short tags' }));
  const dialog = await screen.findByRole('alertdialog');
  await vi.waitFor(() => expect(dialog.textContent).toContain('"infosec" goes only on the 1 bookmark that says it.'));
  expect(asked).toHaveLength(1);
  // Nothing is written before "Split".
  expect((await db.tags.toArray()).map((tag) => tag.name)).toEqual(['linux infosec cron']);
  await userEvent.click(screen.getByRole('button', { name: 'Split' }));
  await vi.waitFor(() => expect(title()).toBe('linux'));
  await vi.waitFor(() => expect(rowsShown(view)).toBe(2));
  expect(nav().queryByText('linux infosec cron')).toBeNull();
  expect((await inNav('infosec')).closest('button')!.querySelector('.sidebar__count')!.textContent).toBe('1');
});

it('says when a change was not saved', async () => {
  sent();
  await accountItem.setValue({ userId: '715', handle: 'owner' });
  const db = openLibrary('715');
  await db.bookmarks.put(makeBookmark(1));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(db.tags, 'add').mockRejectedValue(new Error('The disk is full.'));
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'New tag' }));
  await userEvent.keyboard('Bread{Enter}');
  expect((await screen.findByRole('alert')).textContent).toBe(SAVE_PROBLEM);
});

it('a tag that is added on a row shows on the row and in the sidebar', async () => {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId: '720', handle: 'owner' });
  const db = openLibrary('720');
  await savePage(db, makeParsedPage([1, 2]), quick);
  await ensureTag(db, 'Bread');
  const view = render(<App />);
  const row = (await screen.findByText('Post 2 about fjord walks')).closest<HTMLElement>('.row')!;
  await userEvent.click(within(row).getByRole('button', { name: 'Tag this bookmark' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(row.querySelector('.tag')?.textContent).toBe('Bread'));
  // While the tag menu is open, the rest of the page is hidden from queries by role.
  await userEvent.keyboard('{Escape}');
  const count = (await inNav('Bread')).closest('button')!.querySelector('.sidebar__count')!;
  // The count comes from another read than the row.
  await vi.waitFor(() => expect(count.textContent).toBe('1'));
  expect(view.container.querySelectorAll('.tag')).toHaveLength(1);
});

it('the panel shows the tags and the note of the open bookmark, and removes it after the question', async () => {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId: '721', handle: 'owner' });
  const db = openLibrary('721');
  await savePage(db, makeParsedPage([1, 2]), quick);
  await addTag(db, ['2'], (await ensureTag(db, 'Bread'))!.id);
  await db.bookmarks.update('2', { note: 'Read this again.' });
  render(<App />);
  await userEvent.click(await screen.findByText('Post 2 about fjord walks'));
  const panel = within(await screen.findByRole('complementary', { name: 'Bookmark' }));
  expect(await panel.findByRole('button', { name: 'Remove the tag Bread' })).toBeTruthy();
  expect(panel.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your note' }).value).toBe('Read this again.');
  await userEvent.click(panel.getByRole('button', { name: 'Remove from library' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(screen.queryByRole('complementary', { name: 'Bookmark' })).toBeNull());
  expect(await db.bookmarks.toCollection().primaryKeys()).toEqual(['1']);
  expect(await screen.findByText('1 bookmark')).toBeTruthy();
});

// Three bookmarks with rows on the page, and the tag Bread.
async function selecting(userId: string, gone: number[] = []) {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId, handle: 'owner' });
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage([1, 2, 3]), quick);
  for (const n of gone) await db.bookmarks.update(String(n), { onX: 0 });
  const bread = (await ensureTag(db, 'Bread'))!.id;
  const user = userEvent.setup();
  render(<App />);
  const text = (n: number) => screen.findByText(`Post ${n} about`, { exact: false });
  const check = async (n: number) => user.click(within((await text(n)).closest<HTMLElement>('.row')!).getByRole('checkbox'));
  await text(1);
  return { db, bread, user, text, check };
}

const selectionBar = () => screen.queryByRole('group', { name: 'The selected bookmarks' });

it('tags the selected bookmarks', async () => {
  const t = await selecting('730');
  expect(selectionBar()).toBeNull();
  await t.check(1);
  await t.check(3);
  expect(screen.getByText('2 selected')).toBeTruthy();
  expect(screen.queryByRole('complementary', { name: 'Bookmark' })).toBeNull();
  await t.user.click(screen.getByRole('button', { name: 'Add tag' }));
  await t.user.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(async () => expect((await t.db.bookmarkTags.toArray()).map((row) => row.bookmarkId).sort()).toEqual(['1', '3']));
  expect(screen.getByText('2 selected')).toBeTruthy();
  await t.user.click(screen.getByRole('button', { name: 'Clear the selection' }));
  expect(selectionBar()).toBeNull();
});

it('selects a run of rows with Shift, and all rows with "Select all"', async () => {
  const t = await selecting('731');
  await t.check(1);
  await t.user.keyboard('{Shift>}');
  await t.user.click(await t.text(3));
  await t.user.keyboard('{/Shift}');
  expect(screen.getByText('3 selected')).toBeTruthy();
  await t.check(2);
  expect(screen.getByText('2 selected')).toBeTruthy();
  await t.user.click(screen.getByRole('button', { name: 'Select all' }));
  expect(screen.getByText('3 selected')).toBeTruthy();
});

it('a click opens a post and keeps the selection, and "x" selects the open post', async () => {
  const t = await selecting('744');
  await t.user.keyboard('x');
  expect(selectionBar()).toBeNull();
  await t.check(1);
  await t.user.click(await t.text(2));
  expect(await screen.findByRole('complementary', { name: 'Bookmark' })).toBeTruthy();
  expect(screen.getByText('1 selected')).toBeTruthy();
  await t.user.keyboard('x');
  expect(screen.getByText('2 selected')).toBeTruthy();
  await t.user.keyboard('x');
  expect(screen.getByText('1 selected')).toBeTruthy();
});

it('Escape clears the selection first, then closes the post, and then clears the search', async () => {
  const t = await selecting('745');
  const post = () => screen.queryByRole('complementary', { name: 'Bookmark' });
  await t.user.click(await t.text(2));
  await vi.waitFor(() => expect(post()).not.toBeNull());
  await t.user.type(screen.getByRole('searchbox'), 'about');
  await t.user.click(await screen.findByRole('checkbox', { name: 'Select the bookmark of @author1' }));
  await t.user.keyboard('{Escape}');
  expect(selectionBar()).toBeNull();
  expect(post()).not.toBeNull();
  await t.user.keyboard('{Escape}');
  expect(post()).toBeNull();
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('about');
  await t.user.keyboard('{Escape}');
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('');
});

it('removes the selected bookmarks after the question', async () => {
  const t = await selecting('732');
  await t.check(1);
  await t.check(2);
  await t.user.click(screen.getByRole('button', { name: 'Remove from library' }));
  expect((await screen.findByRole('alertdialog')).textContent).toContain('Remove 2 bookmarks from your library?');
  await t.user.click(screen.getByRole('button', { name: 'Remove' }));
  expect(await screen.findByText('1 bookmark')).toBeTruthy();
  expect(selectionBar()).toBeNull();
  expect(await t.db.bookmarks.toCollection().primaryKeys()).toEqual(['3']);
});

it('clears the selection when another list opens', async () => {
  const t = await selecting('733');
  await t.check(1);
  expect(screen.getByText('1 selected')).toBeTruthy();
  await t.user.click(nav().getByText('Untagged'));
  await vi.waitFor(() => expect(title()).toBe('Untagged'));
  await t.text(1);
  expect(selectionBar()).toBeNull();
});

it('removes every bookmark that is no longer on X', async () => {
  const t = await selecting('734', [2, 3]);
  expect(screen.queryByRole('button', { name: 'Remove all' })).toBeNull();
  await t.user.click(nav().getByText('No longer on X'));
  // With a selection, the bar has the button that removes.
  await screen.findByRole('button', { name: 'Remove all' });
  await t.check(2);
  expect(screen.queryByRole('button', { name: 'Remove all' })).toBeNull();
  await t.check(2);
  await t.user.click(await screen.findByRole('button', { name: 'Remove all' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Remove 2 bookmarks from your library?');
  expect(dialog.textContent).toContain('They are no longer on X. Bookd cannot load them again.');
  await t.user.click(screen.getByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  expect(nav().queryByText('No longer on X')).toBeNull();
  expect(await t.db.bookmarks.toCollection().primaryKeys()).toEqual(['1']);
});

// A write that takes long, as a tag on thousands of bookmarks. The reads of the page wait until it ends.
function longWrite(db: LibraryDb) {
  let over = false;
  const done = db.transaction('rw', [db.bookmarks, db.bookmarkTags], async () => {
    while (!over) await db.bookmarks.count();
  });
  return async () => {
    over = true;
    await done;
  };
}

it('has no "Remove all" before the list of "No longer on X" is read', async () => {
  const t = await selecting('735', [2, 3]);
  await inNav('No longer on X');
  const end = longWrite(t.db);
  await t.user.click(nav().getByText('No longer on X'));
  expect(title()).toBe('No longer on X');
  expect(screen.queryByRole('button', { name: 'Remove all' })).toBeNull();
  expect(document.querySelectorAll('.row')).toHaveLength(0);
  await end();
  await t.user.click(await screen.findByRole('button', { name: 'Remove all' }));
  expect((await screen.findByRole('alertdialog')).textContent).toContain('Remove 2 bookmarks from your library?');
});

it('stays in all bookmarks when a later sync finds a bookmark no longer on X', async () => {
  const t = await selecting('737', [2, 3]);
  await t.user.click(nav().getByText('No longer on X'));
  await t.user.click(await screen.findByRole('button', { name: 'Remove all' }));
  await t.user.click(await screen.findByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await t.db.bookmarks.update('1', { onX: 0 });
  await inNav('No longer on X');
  expect(title()).toBe('All bookmarks');
});

it('a removed bookmark that a sync brings back is not selected', async () => {
  const t = await selecting('738');
  await t.check(1);
  await t.check(2);
  await t.user.click(screen.getByRole('button', { name: 'Remove from library' }));
  await t.user.click(await screen.findByRole('button', { name: 'Remove' }));
  expect(await screen.findByText('1 bookmark')).toBeTruthy();
  await savePage(t.db, makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now: 2 });
  expect(await screen.findByText('3 bookmarks')).toBeTruthy();
  expect(selectionBar()).toBeNull();
});

// "Untagged" with three rows, and the tag menu of bookmark 2 open by the keyboard.
async function taggingInUntagged(userId: string) {
  const t = await selecting(userId);
  await t.user.click(nav().getByText('Untagged'));
  await vi.waitFor(() => expect(title()).toBe('Untagged'));
  const row = (await t.text(2)).closest<HTMLElement>('.row')!;
  const rows = [...document.querySelectorAll<HTMLElement>('.row')];
  within(row).getByRole('button', { name: 'Tag this bookmark' }).focus();
  await t.user.keyboard('{Enter}');
  const toggle = async (name: string) => t.user.click(await screen.findByRole('option', { name }));
  // The head counts the bookmarks that are untagged now.
  const untagged = (count: string) => vi.waitFor(() => expect(document.querySelector('.listhead__count')?.textContent).toBe(count));
  return { ...t, row, next: rows[rows.indexOf(row) + 1]!, toggle, untagged };
}

it('keeps a row in its list while its tag menu is open', async () => {
  const t = await taggingInUntagged('750');
  const pasta = (await ensureTag(t.db, 'Pasta'))!.id;
  await t.toggle('Bread');
  await t.untagged('2');
  expect(t.row.isConnected).toBe(true);
  await t.toggle('Pasta');
  await vi.waitFor(async () => expect((await tagIdsOf(t.db, '2')).sort()).toEqual([t.bread, pasta].sort()));
  await t.user.keyboard('{Escape}');
  await vi.waitFor(() => expect(t.row.isConnected).toBe(false));
  expect(document.querySelectorAll('.row')).toHaveLength(2);
});

it('gives the focus to the next row when a row leaves the list with its tag menu', async () => {
  const t = await taggingInUntagged('751');
  await t.toggle('Bread');
  await t.untagged('2');
  await t.user.keyboard('{Escape}');
  await vi.waitFor(() => expect(t.row.isConnected).toBe(false));
  await vi.waitFor(() => expect(document.activeElement).toBe(t.next.querySelector('.row__open')));
});

it('gives the focus back to the tag button when the row stays in the list', async () => {
  const t = await selecting('752');
  const row = (await t.text(2)).closest<HTMLElement>('.row')!;
  const button = within(row).getByRole('button', { name: 'Tag this bookmark' });
  button.focus();
  await t.user.keyboard('{Enter}');
  await t.user.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(row.querySelector('.tag')?.textContent).toBe('Bread'));
  await t.user.keyboard('{Escape}');
  await vi.waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(button));
});

it('makes a tag in the tag menu of a row, and the menu stays open', async () => {
  const t = await taggingInUntagged('753');
  await screen.findByRole('combobox');
  await t.user.keyboard('Rice{Enter}');
  await t.untagged('2');
  await vi.waitFor(() => expect(screen.getByRole('option', { name: 'Rice' }).getAttribute('aria-selected')).toBe('true'));
  expect(t.row.isConnected).toBe(true);
  expect(t.row.querySelector('.tag')?.textContent).toBe('Rice');
  await t.user.keyboard('{Escape}');
  await vi.waitFor(() => expect(t.row.isConnected).toBe(false));
});

// Drags the row of a bookmark onto a tag of the sidebar.
async function dragOnto(row: HTMLElement, tagName: string) {
  const dataTransfer = fakeTransfer();
  fireEvent.pointerDown(row);
  fireEvent.dragStart(row.closest('.row')!, { dataTransfer });
  const tag = (await inNav(tagName)).closest('.sidebar__tag')!;
  fireEvent.dragEnter(tag, { dataTransfer });
  fireEvent.drop(tag, { dataTransfer });
  fireEvent.dragEnd(row.closest('.row')!);
}

it('a drop on a tag adds the tag, and in the list of a tag it moves the bookmark', async () => {
  const t = await selecting('740');
  const pasta = (await ensureTag(t.db, 'Pasta'))!.id;
  await dragOnto(await t.text(1), 'Bread');
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '1')).toEqual([t.bread]));
  await dragOnto(await t.text(1), 'Pasta');
  await vi.waitFor(async () => expect((await tagIdsOf(t.db, '1')).sort()).toEqual([t.bread, pasta].sort()));
  await t.user.click(await inNav('Bread'));
  await vi.waitFor(() => expect(title()).toBe('Bread'));
  await addTag(t.db, ['2'], t.bread);
  await dragOnto(await t.text(2), 'Pasta');
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '2')).toEqual([pasta]));
  // A drop on the tag of the open list changes nothing. A write of that drop would come before this read.
  await dragOnto(await t.text(1), 'Bread');
  const after = await t.db.transaction('rw', t.db.bookmarkTags, () => tagIdsOf(t.db, '1'));
  expect(after.sort()).toEqual([t.bread, pasta].sort());
});

it('a drag of a selected row carries every selected row', async () => {
  const t = await selecting('741');
  await t.check(1);
  await t.check(3);
  await dragOnto(await t.text(3), 'Bread');
  await vi.waitFor(async () => expect((await t.db.bookmarkTags.toArray()).map((row) => row.bookmarkId).sort()).toEqual(['1', '3']));
  // A row that is not selected goes alone.
  const pasta = (await ensureTag(t.db, 'Pasta'))!.id;
  await dragOnto(await t.text(2), 'Pasta');
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '2')).toEqual([pasta]));
  expect(await tagIdsOf(t.db, '1')).toEqual([t.bread]);
});

it('shows an automatic tag as such on the row and in the panel, and its ✕ takes it off for good', async () => {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId: '760', handle: 'owner' });
  const db = openLibrary('760');
  await savePage(db, makeParsedPage([1]), quick);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }]);
  const view = render(<App />);
  const row = (await screen.findByText('Post 1 about postgres indexes')).closest<HTMLElement>('.row')!;
  await vi.waitFor(() => expect(row.querySelector('.tag--auto')?.textContent).toContain('Bread'));
  await userEvent.click(row.querySelector<HTMLElement>('.row__open')!);
  const panel = await screen.findByRole('complementary', { name: 'Bookmark' });
  await vi.waitFor(() => expect(panel.querySelector('.tag--auto')).not.toBeNull());
  await userEvent.click(within(row).getByRole('button', { name: 'Remove the tag Bread' }));
  await vi.waitFor(() => expect(view.container.querySelector('.tag')).toBeNull());
  // Bookd remembers it: the tag does not come back by itself.
  expect(await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }])).toBe(0);
});

// Bookmarks 1 to 6, and two proposals: "Rice" for 1, 2 and 3, "Soup" for 4 and 5.
async function withProposals(userId: string) {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId, handle: 'owner' });
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage([1, 2, 3, 4, 5, 6]), quick);
  await saveProposals(
    db,
    [
      { name: 'Rice', bookmarkIds: ['1', '2', '3'] },
      { name: 'Soup', bookmarkIds: ['4', '5'] },
    ],
    15,
    1,
  );
  const view = render(<App />);
  await userEvent.click(await inNav('Suggested tags'));
  await vi.waitFor(() => expect(title()).toBe('Suggested tags'));
  return { db, view };
}

it('opens the proposals from the sidebar, and "Accept" makes the tag', async () => {
  const t = await withProposals('770');
  expect(screen.getByText('2 suggestions')).toBeTruthy();
  // Bookmark 6 is in no proposal.
  expect(screen.getByText('1 untagged bookmark is in none of these groups.')).toBeTruthy();
  expect((await inNav('Suggested tags')).closest('[aria-current="page"]')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag Rice' }));
  await vi.waitFor(() => expect(screen.getByText('1 suggestion')).toBeTruthy());
  const count = (await inNav('Rice')).closest('button')!.querySelector('.sidebar__count')!;
  await vi.waitFor(() => expect(count.textContent).toBe('3'));
  expect(await tagIdsOf(t.db, '1')).toHaveLength(1);
  expect(title()).toBe('Suggested tags');
});

it('goes back to the list when the last proposal is gone, and stays there', async () => {
  const t = await withProposals('771');
  await userEvent.click(screen.getByRole('button', { name: 'Drop the suggested tag Rice' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Drop the suggested tag Soup' }));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  expect(nav().queryByText('Suggested tags')).toBeNull();
  // New proposals do not open their page by themselves.
  await saveProposals(t.db, [{ name: 'Stew', bookmarkIds: ['6'] }], 15, 1);
  await inNav('Suggested tags');
  expect(title()).toBe('All bookmarks');
});

it('a list in the sidebar and a key in the search box leave the proposals', async () => {
  await withProposals('772');
  await userEvent.click(await inNav('Untagged'));
  await vi.waitFor(() => expect(title()).toBe('Untagged'));
  expect((await inNav('Suggested tags')).closest('[aria-current="page"]')).toBeNull();
  await userEvent.click(await inNav('Suggested tags'));
  await vi.waitFor(() => expect(title()).toBe('Suggested tags'));
  await userEvent.type(screen.getByRole('searchbox'), 'p');
  await vi.waitFor(() => expect(title()).toBe('Untagged'));
});

it('opens a bookmark of a proposal in the panel, and renames a proposal', async () => {
  const t = await withProposals('773');
  // A proposal shows its first bookmark and its last one.
  const sample = await screen.findByRole('button', { name: /Post 3 about rate limits/ });
  expect(sample.hasAttribute('aria-current')).toBe(false);
  await userEvent.click(sample);
  expect(await screen.findByRole('complementary', { name: 'Bookmark' })).toBeTruthy();
  expect(sample.getAttribute('aria-current')).toBe('true');
  await userEvent.click(screen.getByRole('button', { name: 'Rename the suggested tag Soup' }));
  await userEvent.keyboard('Broth{Enter}');
  await screen.findByRole('button', { name: 'Rename the suggested tag Broth' });
  expect((await proposalsPage(t.db)).proposals.map((row) => row.name)).toEqual(['Rice', 'Broth']);
});

const openText = () => screen.queryByRole('complementary', { name: 'Bookmark' })?.textContent ?? '';

it('"Suggested tags" and the lists do not take over the open post of each other', async () => {
  await withProposals('774');
  const openSample = async () => {
    await userEvent.click(await screen.findByRole('button', { name: /Post 3 about rate limits/ }));
    await vi.waitFor(() => expect(openText()).toContain('Post 3'));
  };
  await openSample();
  await userEvent.click(await inNav('All bookmarks'));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await vi.waitFor(() => expect(openText()).toBe(''));

  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(openText()).toContain('Post 1'));
  await userEvent.click(await inNav('Suggested tags'));
  await vi.waitFor(() => expect(openText()).toBe(''));

  await openSample();
  await userEvent.click(await inNav('Media'));
  await userEvent.click(await inNav('All bookmarks'));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  expect(openText()).toBe('');

  await userEvent.click(await inNav('Suggested tags'));
  await openSample();
  await userEvent.type(screen.getByRole('searchbox'), 'p');
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await vi.waitFor(() => expect(openText()).toBe(''));
});

it('the keys move through the open proposal, and Escape closes the post and then the proposal', async () => {
  await withProposals('776');
  // No list is on the page of the cards.
  await userEvent.keyboard('j');
  expect(openText()).toBe('');
  await userEvent.click(screen.getByRole('button', { name: 'Show all 3' }));
  expect(title()).toBe('Rice');
  await userEvent.keyboard('j');
  await vi.waitFor(() => expect(openText()).toContain('Post 1 about'));
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(openText()).toContain('Post 2 about'));
  await vi.waitFor(() => expect(document.querySelector('.row--open')?.textContent).toContain('Post 2 about'));
  // The bookmark in the place of one that is taken out is the next one.
  await userEvent.click(within(document.querySelector<HTMLElement>('.row--open')!).getByRole('button', { name: 'Take out of the group' }));
  await vi.waitFor(() => expect(document.querySelectorAll('.row')).toHaveLength(2));
  await userEvent.keyboard('j');
  await vi.waitFor(() => expect(openText()).toContain('Post 3 about'));
  await userEvent.keyboard('{Escape}');
  expect(openText()).toBe('');
  expect(title()).toBe('Rice');
  await userEvent.keyboard('{Escape}');
  expect(title()).toBe('Suggested tags');
});

it('"Undo" puts a bookmark back into the proposal, also the last one', async () => {
  const t = await withProposals('777');
  const names = async () => (await proposalsPage(t.db)).proposals.map((row) => `${row.name}: ${row.bookmarkIds.join(',')}`);
  await userEvent.click(screen.getByRole('button', { name: 'Open the group' }));
  const takeOut = async (left: number) => {
    await vi.waitFor(() => expect(document.querySelectorAll('.row')).toHaveLength(left + 1));
    await userEvent.click(screen.getAllByRole('button', { name: 'Take out of the group' })[0]!);
    await vi.waitFor(async () =>
      expect((await proposalsPage(t.db)).proposals.find((row) => row.name === 'Soup')?.bookmarkIds.length ?? 0).toBe(left),
    );
  };
  await takeOut(1);
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await vi.waitFor(async () => expect(await names()).toEqual(['Rice: 1,2,3', 'Soup: 4,5']));
  await takeOut(1);
  await takeOut(0);
  await vi.waitFor(() => expect(title()).toBe('Suggested tags'));
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await vi.waitFor(() => expect(title()).toBe('Soup'));
  expect(await names()).toEqual(['Rice: 1,2,3', 'Soup: 5']);
});

it('"Suggested tags" in the sidebar leaves the open proposal', async () => {
  await withProposals('778');
  await userEvent.click(screen.getByRole('button', { name: 'Show all 3' }));
  expect(title()).toBe('Rice');
  await userEvent.click(await inNav('Suggested tags'));
  expect(title()).toBe('Suggested tags');
});

it('accepts all proposals after the question', async () => {
  const t = await withProposals('774');
  await userEvent.click(screen.getByRole('button', { name: 'Accept all' }));
  const dialog = await screen.findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Accept all' }));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await inNav('Rice');
  await inNav('Soup');
  expect((await proposalsPage(t.db)).proposals).toEqual([]);
});

// An offscreen document that does the work on tags when the test says so.
function tagWork() {
  const asked: string[] = [];
  let end: (answer: OrganizeAnswer | null) => void = () => {};
  const run = (kind: string) =>
    new Promise<OrganizeAnswer | null>((resolve) => {
      asked.push(kind);
      end = resolve;
    });
  const client: IndexClient = {
    search: async () => null,
    see: () => {},
    watch: (onState) => {
      onState({ model: 'ready', download: null, full: false, revision: 1 });
      return () => {};
    },
    forget: () => {},
    propose: () => run('propose'),
    tagUntagged: () => run('tag'),
    split: async () => null,
    close: () => {},
  };
  const connect = () => client;
  return { connect, asked, answer: (value: OrganizeAnswer | null) => act(async () => end(value)) };
}

// Bookmarks 1 to 6 with no tag, and the list "Untagged" open.
async function inUntagged(userId: string) {
  sent();
  giveTheListRoom(104);
  await accountItem.setValue({ userId, handle: 'owner' });
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage([1, 2, 3, 4, 5, 6]), quick);
  const work = tagWork();
  const view = render(<App connect={work.connect} />);
  await userEvent.click(await inNav('Untagged'));
  await vi.waitFor(() => expect(title()).toBe('Untagged'));
  const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
  const notice = () => view.container.querySelector('.notice')?.textContent ?? '';
  return { db, work, view, button, notice };
}

it('the head of "Untagged" has "Suggest tags", and its proposals open', async () => {
  const t = await inUntagged('780');
  await vi.waitFor(() => expect(t.button('Suggest tags')).not.toBeNull());
  // No tag has three bookmarks, so nothing can be learned.
  expect(t.button('Tag the untagged')).toBeNull();
  await userEvent.click(t.button('Suggest tags')!);
  expect(t.work.asked).toEqual(['propose']);
  expect(t.notice()).toBe('Bookd looks for groups in your untagged bookmarks…');
  expect(t.button('Suggest tags')!.disabled).toBe(true);
  // What the offscreen document does: it saves the proposals and then answers.
  await saveProposals(t.db, [{ name: 'Rice', bookmarkIds: ['1', '2', '3'] }], 15, 1);
  await t.work.answer({ count: 1, few: false });
  await vi.waitFor(() => expect(title()).toBe('Suggested tags'));
});

it('says when a run of proposals found nothing, is not possible, or failed', async () => {
  const t = await inUntagged('781');
  await vi.waitFor(() => expect(t.button('Suggest tags')).not.toBeNull());
  const answers: [OrganizeAnswer | null, string][] = [
    [{ count: 0, few: false }, 'Bookd found no new group of bookmarks that belong together.'],
    [{ count: 0, few: 'library' }, 'Bookd needs 50 bookmarks or more for this.'],
    [{ count: 0, few: 'unread' }, 'Bookd has not read enough of your bookmarks yet. Try again when it has read them.'],
    [null, 'Bookd could not do this now. Try again in a moment.'],
  ];
  for (const [answer, text] of answers) {
    await userEvent.click(t.button('Suggest tags')!);
    await t.work.answer(answer);
    await vi.waitFor(() => expect(t.notice()).toBe(text));
    expect(t.button('Suggest tags')!.disabled).toBe(false);
    expect(title()).toBe('Untagged');
  }
  expect(t.work.asked).toEqual(['propose', 'propose', 'propose', 'propose']);
});

it('"Tag the untagged" shows when a tag has three bookmarks, and says how many bookmarks got a tag', async () => {
  const t = await inUntagged('782');
  const bread = (await ensureTag(t.db, 'Bread'))!.id;
  await addTag(t.db, ['1', '2'], bread);
  await vi.waitFor(() => expect(t.button('Suggest tags')).not.toBeNull());
  expect(t.button('Tag the untagged')).toBeNull();
  await addTag(t.db, ['3'], bread);
  await vi.waitFor(() => expect(t.button('Tag the untagged')).not.toBeNull());
  await userEvent.click(t.button('Tag the untagged')!);
  expect(t.work.asked).toEqual(['tag']);
  expect(t.notice()).toBe('Bookd looks for bookmarks that fit your tags…');
  // While Bookd works, neither of the two can start.
  expect(t.button('Tag the untagged')!.disabled).toBe(true);
  expect(t.button('Suggest tags')!.disabled).toBe(true);
  await t.work.answer({ count: 2, few: false });
  await vi.waitFor(() => expect(t.notice()).toBe('2 bookmarks got a tag.'));
  expect(t.button('Tag the untagged')!.disabled).toBe(false);
});

it('has the two buttons only in "Untagged" and with no search', async () => {
  const t = await inUntagged('783');
  const bread = (await ensureTag(t.db, 'Bread'))!.id;
  await addTag(t.db, ['1', '2', '3'], bread);
  await vi.waitFor(() => expect(t.button('Tag the untagged')).not.toBeNull());
  await userEvent.type(screen.getByRole('searchbox'), 'post');
  await vi.waitFor(() => expect(t.button('Suggest tags')).toBeNull());
  await userEvent.clear(screen.getByRole('searchbox'));
  await vi.waitFor(() => expect(t.button('Suggest tags')).not.toBeNull());
  await userEvent.click(await inNav('All bookmarks'));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  expect(t.button('Suggest tags')).toBeNull();
  expect(t.button('Tag the untagged')).toBeNull();
});

it('takes the line about the last run away when another list opens', async () => {
  const t = await inUntagged('784');
  await vi.waitFor(() => expect(t.button('Suggest tags')).not.toBeNull());
  await userEvent.click(t.button('Suggest tags')!);
  await t.work.answer({ count: 0, few: false });
  await vi.waitFor(() => expect(t.notice()).not.toBe(''));
  await userEvent.click(await inNav('All bookmarks'));
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  expect(t.notice()).toBe('');
});

it("gives a proposal the name from Chrome's built-in model, when that model is ready", async () => {
  // The model reads the bookmarks of the group: bookmark 4 is in the second proposal.
  const prompt = vi.fn(async (input: string) => (input.includes('Post 4 about') ? '{"name":"Soups"}' : '{"name":"Rice dishes"}'));
  vi.stubGlobal('LanguageModel', { availability: async () => 'available', create: async () => ({ prompt, destroy: () => {} }) });
  try {
    await withProposals('775');
    await screen.findByRole('button', { name: 'Rename the suggested tag Rice dishes' });
    await screen.findByRole('button', { name: 'Rename the suggested tag Soups' });
    expect(prompt).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

// Bookmarks 1 to n in the list, with rows on the page.
async function withRows(userId: string, n: number) {
  sent();
  await accountItem.setValue({ userId, handle: 'owner' });
  await syncStatusItem.setValue({ ...IDLE_STATUS, finishedAt: Date.now() });
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage(Array.from({ length: n }, (_, i) => i + 1)), quick);
  giveTheListRoom(104);
  const view = render(<App />);
  await screen.findByText('Post 1 about postgres indexes');
  const openPost = () => view.container.querySelector('.panel__text')?.textContent ?? null;
  const row = (n: number) => view.container.querySelector<HTMLElement>(`[data-bookmark="${n}"] .row`)!;
  const shape = () => view.container.querySelector<HTMLElement>('.side')!.dataset.shape;
  return { db, view, openPost, row, shape };
}

it('a library that waits to be read is no first run when it is there already', async () => {
  sent();
  await accountItem.setValue({ userId: '800', handle: 'owner' });
  await savePage(openLibrary('800'), makeParsedPage([1, 2]), quick);
  render(<App connect={index(null)} />);
  expect(await screen.findByText('Search by meaning: reading your bookmarks, 2 left.')).toBeTruthy();
  expect(screen.queryByText('Getting your library ready')).toBeNull();
});

it('collapses the sidebar with its button and with a key, and keeps the choice', async () => {
  const t = await withRows('801', 2);
  expect(t.shape()).toBe('full');
  await userEvent.click(screen.getByRole('button', { name: 'Collapse the sidebar' }));
  await vi.waitFor(() => expect(t.shape()).toBe('strip'));
  expect(await sidebarItem.getValue()).toBe('strip');
  await userEvent.keyboard('[[');
  await vi.waitFor(() => expect(t.shape()).toBe('full'));
});

it('starts with the saved widths, and keeps a new one', async () => {
  await widthsItem.setValue({ sidebar: 300, list: 0.5 });
  await withRows('820', 2);
  const style = () => document.querySelector<HTMLElement>('.app')!.style;
  expect([style().getPropertyValue('--sidebar'), style().getPropertyValue('--share')]).toEqual(['300px', '0.5']);
  fireEvent.doubleClick(screen.getByRole('separator', { name: 'Width of the list' }));
  await vi.waitFor(async () => expect(await widthsItem.getValue()).toEqual({ sidebar: 300, list: null }));
  expect(style().getPropertyValue('--share')).toBe('');
  expect(style().getPropertyValue('--sidebar')).toBe('300px');
});

it('a collapsed sidebar has no width to change', async () => {
  await sidebarItem.setValue('strip');
  await withRows('821', 2);
  expect(screen.queryByRole('separator', { name: 'Width of the sidebar' })).toBeNull();
  expect(screen.getByRole('separator', { name: 'Width of the list' })).toBeTruthy();
});

it('a drag of a bookmark opens a collapsed sidebar, and its end closes it', async () => {
  await sidebarItem.setValue('strip');
  const t = await withRows('802', 2);
  const bread = (await ensureTag(t.db, 'Bread'))!;
  expect(t.shape()).toBe('strip');
  // The event of the test page shows the data that is there when the event is made.
  const dataTransfer = fakeTransfer();
  carry(dataTransfer, ['1']);
  fireEvent.dragStart(t.row(1), { dataTransfer });
  await vi.waitFor(() => expect(t.shape()).toBe('over'));
  fireEvent.drop(await inNav('Bread'), { dataTransfer });
  await vi.waitFor(() => expect(t.shape()).toBe('strip'));
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '1')).toEqual([bread.id]));
  fireEvent.dragStart(t.row(2), { dataTransfer });
  await vi.waitFor(() => expect(t.shape()).toBe('over'));
  fireEvent.dragEnd(t.row(2));
  await vi.waitFor(() => expect(t.shape()).toBe('strip'));
});

it('in a small window the sidebar is a strip that opens over the list', async () => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList);
  const t = await withRows('803', 2);
  expect(t.shape()).toBe('strip');
  await userEvent.click(screen.getByRole('button', { name: 'Open the sidebar' }));
  expect(t.shape()).toBe('over');
  await userEvent.click(t.view.container.querySelector('.app__shade')!);
  expect(t.shape()).toBe('strip');
  await userEvent.keyboard('[[');
  expect(t.shape()).toBe('over');
  await userEvent.click(nav().getByText('Untagged'));
  expect(t.shape()).toBe('strip');
  expect(await sidebarItem.getValue()).toBe('open');
});

it('a sync problem shows its full text, also with a collapsed sidebar', async () => {
  await sidebarItem.setValue('strip');
  await withRows('804', 1);
  await act(() =>
    syncStatusItem.setValue({ ...IDLE_STATUS, finishedAt: 1, status: 'error', error: { kind: 'network', httpStatus: null } }),
  );
  expect(await screen.findByText('No connection to X. Search still works. Press Sync to try again.')).toBeTruthy();
});

it('the arrow keys open the next and the previous bookmark and stop at the ends', async () => {
  const t = await withRows('805', 3);
  const press = async (key: string, post: number) => {
    await userEvent.keyboard(key);
    await vi.waitFor(() => expect(t.openPost()).toContain(`Post ${post} `));
  };
  expect(t.openPost()).toBeNull();
  await press('{ArrowDown}', 1);
  await vi.waitFor(() => expect(document.activeElement?.closest('[data-bookmark]')?.getAttribute('data-bookmark')).toBe('1'));
  await press('j', 2);
  await press('{ArrowDown}', 3);
  await press('{ArrowDown}', 3);
  await press('k', 2);
});

it('the arrow keys go on from the place of a bookmark that left the list', async () => {
  const t = await withRows('806', 4);
  const bread = (await ensureTag(t.db, 'Bread'))!;
  await userEvent.click(nav().getByText('Untagged'));
  await userEvent.click(await screen.findByText('Post 2 about fjord walks'));
  await vi.waitFor(() => expect(t.openPost()).toContain('Post 2 '));
  await act(() => addTag(t.db, ['2'], bread.id));
  await vi.waitFor(() => expect(t.row(2)).toBeNull());
  expect(t.openPost()).toContain('Post 2 ');
  await userEvent.keyboard('j');
  await vi.waitFor(() => expect(t.openPost()).toContain('Post 3 '));
});

it.each([
  ['✕', '830', () => userEvent.click(screen.getByRole('button', { name: 'Close the post' }))],
  ['Escape', '831', () => userEvent.keyboard('{Escape}')],
])('%s closes the open post, and the arrow keys go on from its row', async (_, userId, close) => {
  const t = await withRows(userId, 4);
  await userEvent.click(await screen.findByText('Post 2 about fjord walks'));
  await vi.waitFor(() => expect(t.openPost()).toContain('Post 2 '));
  await close();
  expect(await screen.findByText('Choose a bookmark to read it here.')).toBeTruthy();
  expect(t.openPost()).toBeNull();
  expect(document.activeElement?.closest('[data-bookmark]')?.getAttribute('data-bookmark')).toBe('2');
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(t.openPost()).toContain('Post 3 '));
});

it('a search after a step with the keyboard keeps the focus in the search box', async () => {
  await withRows('807', 3);
  await userEvent.keyboard('j');
  await vi.waitFor(() => expect(document.activeElement?.className).toBe('row__open'));
  await userEvent.keyboard('/');
  const box = screen.getByRole<HTMLInputElement>('searchbox');
  expect(document.activeElement).toBe(box);
  await userEvent.keyboard('post');
  await screen.findByText('3 results');
  expect(document.activeElement).toBe(box);
  expect(box.value).toBe('post');
});

it('the down arrow goes from the search box to the first result', async () => {
  const t = await withRows('808', 3);
  await userEvent.type(screen.getByRole('searchbox'), 'fjord');
  await screen.findByText('1 result');
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(t.openPost()).toContain('Post 2 '));
  await vi.waitFor(() => expect(document.activeElement?.className).toBe('row__open'));
});

it('Ctrl+Z and the button take the last change of tags back', async () => {
  const t = await withRows('809', 2);
  const bread = (await ensureTag(t.db, 'Bread'))!;
  await inNav('Bread');
  await userEvent.keyboard('jt');
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '1')).toEqual([bread.id]));
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByText('"Bread" added')).toBeTruthy();
  await userEvent.keyboard('{Control>}z{/Control}');
  await vi.waitFor(async () => expect(await tagIdsOf(t.db, '1')).toEqual([]));
  expect(screen.queryByText('"Bread" added')).toBeNull();
});

it('a search with no result in a tag offers to search all bookmarks', async () => {
  const t = await withRows('810', 2);
  await addTag(t.db, ['1'], (await ensureTag(t.db, 'Bread'))!.id);
  await userEvent.click(await inNav('Bread'));
  await screen.findByText('1 bookmark');
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(openText()).toContain('Post 1'));
  await userEvent.type(screen.getByRole('searchbox'), 'fjord');
  await userEvent.click(await screen.findByRole('button', { name: 'Search all bookmarks' }));
  expect(await screen.findByText('1 result')).toBeTruthy();
  expect(title()).toBe('All bookmarks');
  expect(openText()).toBe('');
});

it('the clear button empties the search and gives the focus back to the box', async () => {
  await withRows('811', 3);
  const box = screen.getByRole<HTMLInputElement>('searchbox');
  expect(screen.queryByRole('button', { name: 'Clear the search' })).toBeNull();
  await userEvent.type(box, 'fjord');
  await screen.findByText('1 result');
  await userEvent.click(screen.getByRole('button', { name: 'Clear the search' }));
  expect(await screen.findByText('3 bookmarks')).toBeTruthy();
  expect(box.value).toBe('');
  expect(document.activeElement).toBe(box);
});

// Bookmark 1 has two pictures, bookmark 2 has none, and bookmark 3 has a video.
async function mediaLibrary(userId: string) {
  sent();
  giveTheListRoom(100);
  await accountItem.setValue({ userId, handle: 'owner' });
  const db = openLibrary(userId);
  const picture = (name: string) => ({ ...makeMedia(), url: `https://pbs.twimg.com/media/${name}.jpg` });
  await savePage(
    db,
    {
      ...makeParsedPage([]),
      entries: [makeEntry(1, { media: [picture('A'), picture('B')] }), makeEntry(2), makeEntry(3, { media: [makeMedia('video')] })],
    },
    { mode: 'quick', cursorAfter: null, now: 1 },
  );
  await addTag(db, ['3'], (await ensureTag(db, 'Bread'))!.id);
  const view = render(<App connect={index(null)} />);
  const tiles = () => [...view.container.querySelectorAll<HTMLElement>('.tile')];
  const rows = () => [...view.container.querySelectorAll<HTMLElement>('.row')];
  const marked = () => tiles().findIndex((tile) => tile.hasAttribute('aria-current'));
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
  return { db, view, tiles, rows, marked };
}
async function openMediaPage(tiles: () => HTMLElement[]) {
  await userEvent.click(nav().getByRole('button', { name: 'Media 3' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(3));
}

const viewer = () => document.querySelector<HTMLElement>('.viewer');

it('a click on a picture of "Media" opens it over the grid with its post, and closing gives the grid back', async () => {
  const { view, tiles, marked } = await mediaLibrary('9860');
  await openMediaPage(tiles);
  await userEvent.click(tiles()[1]!);
  expect(await screen.findByText('2 of 2')).toBeTruthy();
  expect(within(viewer()!).getByText(/^Post 1/)).toBeTruthy();
  expect(marked()).toBe(1);
  expect(view.container.querySelector('.main')!.hasAttribute('inert')).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Next picture' }));
  await vi.waitFor(() => expect(within(viewer()!).getByText(/^Post 3/)).toBeTruthy());
  await userEvent.click(screen.getByRole('button', { name: 'Close the post' }));
  await vi.waitFor(() => expect(viewer()).toBeNull());
  expect(view.container.querySelector('.main')!.hasAttribute('inert')).toBe(false);
  expect(document.activeElement).toBe(tiles()[2]);
});

it('"Media" plays the best file of a video, also of one that an older version saved, and a list plays a smaller one', async () => {
  const { db, view, tiles } = await mediaLibrary('9871');
  const raw = makeXPost(4, 'video');
  const post = readSavedPost(raw)!;
  const { bestVideo, ...older } = post.media[0]!;
  await savePage(
    db,
    { ...makeParsedPage([]), entries: [{ ...makeEntry(0), post: { ...post, media: [older] }, raw }] },
    { mode: 'quick', cursorAfter: null, now: 2 },
  );
  const player = () => view.container.querySelector('video')?.getAttribute('src');
  await userEvent.click(await inNav('Media'));
  await vi.waitFor(() => expect(tiles()).toHaveLength(4));
  await userEvent.click(tiles()[0]!);
  await vi.waitFor(() => expect(player()).toBe(bestVideo!.url));
  expect(older.videoUrl).not.toBe(bestVideo!.url);
  await userEvent.click(nav().getByRole('button', { name: /^All bookmarks/ }));
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(player()).toBe(older.videoUrl));
});

it('a picture that loses the tag of "Media" stays open, with the way to undo', async () => {
  const { tiles } = await mediaLibrary('9867');
  await openMediaPage(tiles);
  await userEvent.click(screen.getByRole('button', { name: 'All tags' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  await userEvent.keyboard('{Escape}');
  await userEvent.click(tiles()[0]!);
  await userEvent.click(await screen.findByRole('button', { name: 'Remove the tag Bread' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(0));
  expect(viewer()!.querySelector('video')).not.toBeNull();
  await userEvent.click(within(viewer()!).getByRole('button', { name: 'Undo' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  expect(viewer()).not.toBeNull();
});

it('the key "/" closes the open picture and goes to the search', async () => {
  const { tiles } = await mediaLibrary('9868');
  await openMediaPage(tiles);
  await userEvent.click(tiles()[0]!);
  await vi.waitFor(() => expect(viewer()).not.toBeNull());
  await userEvent.keyboard('/');
  expect(viewer()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('searchbox'));
});

it('a list has its own open post again after a visit to "Media"', async () => {
  const { view, tiles, rows } = await mediaLibrary('9865');
  const openPost = () => view.container.querySelector('.panel')?.textContent?.match(/Post \d/)?.[0];
  await userEvent.click(rows()[1]!);
  await vi.waitFor(() => expect(openPost()).toBe('Post 2'));
  await openMediaPage(tiles);
  expect(view.container.querySelector('.panel')).toBeNull();
  await userEvent.click(tiles()[2]!);
  await vi.waitFor(() => expect(openPost()).toBe('Post 3'));
  await userEvent.click(nav().getByRole('button', { name: /^All bookmarks/ }));
  await vi.waitFor(() => expect(openPost()).toBe('Post 2'));
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
});

it('another list starts with no open post, and the keys start at its first row', async () => {
  const { view, tiles, rows } = await mediaLibrary('9872');
  const openRows = () => view.container.querySelectorAll('.row--open');
  await userEvent.click(rows()[1]!);
  await vi.waitFor(() => expect(openText()).toContain('Post 2'));
  await userEvent.click(await inNav('Untagged'));
  await vi.waitFor(() => expect(rows()).toHaveLength(2));
  await vi.waitFor(() => expect(openText()).toBe(''));
  expect(openRows()).toHaveLength(0);
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => expect(openText()).toContain('Post 1'));
  // By way of "Media" too.
  await userEvent.click(rows()[1]!);
  await vi.waitFor(() => expect(openText()).toContain('Post 2'));
  await openMediaPage(tiles);
  await userEvent.click(await inNav('All bookmarks'));
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
  expect(openText()).toBe('');
  expect(openRows()).toHaveLength(0);
});

it('the open post stays when its tag is deleted', async () => {
  const { db, rows } = await mediaLibrary('9873');
  await userEvent.click(await inNav('Bread'));
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  await userEvent.click(rows()[0]!);
  await vi.waitFor(() => expect(openText()).toContain('Post 3'));
  await deleteTag(db, (await tagIdsOf(db, '3'))[0]!);
  await vi.waitFor(() => expect(title()).toBe('All bookmarks'));
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
  expect(openText()).toContain('Post 3');
});

it('"Media" can show one tag, and a tag of the sidebar opens its bookmarks', async () => {
  const { tiles, rows } = await mediaLibrary('9863');
  await openMediaPage(tiles);
  await userEvent.click(screen.getByRole('button', { name: 'All tags' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('group', { name: 'Show' }).textContent).toBe('All1Pictures0Videos1');
  await userEvent.click(screen.getByRole('button', { name: 'Show all tags' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(3));
  await userEvent.click(nav().getByRole('button', { name: /^Bread/ }));
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(tiles()).toEqual([]);
});

it('"Media" shows what any of the chosen tags has, and lets go of a tag that is deleted', async () => {
  const { db, tiles } = await mediaLibrary('9869');
  const pasta = (await ensureTag(db, 'Pasta'))!.id;
  await addTag(db, ['1', '3'], pasta);
  await openMediaPage(tiles);
  await userEvent.click(screen.getByRole('button', { name: 'All tags' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  await userEvent.click(screen.getByRole('option', { name: 'Pasta' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(3));
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: 'Download all' }));
  expect(await screen.findByText(/^From "Bread" and "Pasta"\./)).toBeTruthy();
  await userEvent.keyboard('{Escape}');
  await deleteTag(db, pasta);
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  expect(screen.getByRole('button', { name: 'Bread' })).toBeTruthy();
});

it('"Media" keeps its pictures until those of the next tag are read', async () => {
  const { view, tiles } = await mediaLibrary('9870');
  await openMediaPage(tiles);
  const counts = new Set<number>();
  const watch = new MutationObserver(() => counts.add(tiles().length));
  watch.observe(view.container, { childList: true, subtree: true });
  await userEvent.click(screen.getByRole('button', { name: 'All tags' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  watch.disconnect();
  expect([...counts]).not.toContain(0);
});

it('a post removed on "Media" does not open again when a sync brings it back', async () => {
  const { db, view, tiles } = await mediaLibrary('9866');
  await openMediaPage(tiles);
  await userEvent.click(tiles()[2]!);
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from library' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(tiles()).toHaveLength(2));
  await savePage(
    db,
    { ...makeParsedPage([]), entries: [makeEntry(3, { media: [makeMedia('video')] })] },
    { mode: 'quick', cursorAfter: null, now: 2 },
  );
  await vi.waitFor(() => expect(tiles()).toHaveLength(3));
  expect(view.container.querySelector('.panel')).toBeNull();
});

it('"Media" says when a search finds nothing', async () => {
  const { tiles, rows } = await mediaLibrary('9864');
  await openMediaPage(tiles);
  await userEvent.type(screen.getByRole('searchbox'), 'nothing-has-this');
  expect(await screen.findByText('No bookmark has these words.')).toBeTruthy();
  expect(tiles()).toEqual([]);
  expect(rows()).toEqual([]);
  await userEvent.clear(screen.getByRole('searchbox'));
  await vi.waitFor(() => expect(tiles()).toHaveLength(3));
});

it('the arrow keys go through the pictures one by one, and Escape closes the post', async () => {
  const { view, tiles, marked } = await mediaLibrary('9861');
  await openMediaPage(tiles);
  for (const [key, place] of [
    ['ArrowRight', 0],
    ['ArrowRight', 1],
    ['ArrowDown', 2],
    ['ArrowRight', 2],
    ['ArrowLeft', 1],
  ] as const) {
    await userEvent.keyboard(`{${key}}`);
    await vi.waitFor(() => expect(marked()).toBe(place));
  }
  await userEvent.keyboard('x');
  expect(screen.queryByText('1 selected')).toBeNull();
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(view.container.querySelector('.panel')).toBeNull());
});

it('the media follow the search, and "Download all" asks about them', async () => {
  const { db, tiles } = await mediaLibrary('9862');
  await openMediaPage(tiles);
  await userEvent.type(screen.getByRole('searchbox'), (await db.bookmarks.get('3'))!.text);
  await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  await userEvent.click(screen.getByRole('button', { name: 'Download all' }));
  const dialog = await screen.findByRole('dialog', { name: 'Download media' });
  expect(within(dialog).getByText(/^From the results of your search in "All bookmarks"\./)).toBeTruthy();
  expect(within(dialog).getByText('0 pictures')).toBeTruthy();
  expect(within(dialog).getByText('1 video or GIF')).toBeTruthy();
});
