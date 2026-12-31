import { renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { addAutoTags, addTag, ensureTag } from '@/lib/db/tags';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { parseBookmarksPage } from '@/lib/x/parse';
import { makeXPage } from '@/lib/x/testing/make-x-page';
import { useOpenBookmark } from './use-open-bookmark';

it('fills the open bookmark from the saved answer of X, and keeps what Bookd knows about it', async () => {
  const db = openLibrary('810');
  const { post, raw } = parseBookmarksPage(makeXPage([{ n: 1, kind: 'video' }], null)).entries[0]!;
  await db.bookmarks.put({ ...makeBookmark(1), id: post.id, onX: 0, media: [] });
  await db.raw.put({ id: post.id, raw });
  const { result } = renderHook(() => useOpenBookmark(db, post.id));
  await waitFor(() => expect(result.current?.bookmark.media[0]?.videoUrl).toMatch(/\.mp4/));
  expect(result.current!.bookmark.onX).toBe(0);
});

it('gives the bookmark as saved when the answer of X is not there', async () => {
  const db = openLibrary('811');
  await db.bookmarks.put(makeBookmark(2, { text: 'Saved words' }));
  const { result } = renderHook(() => useOpenBookmark(db, '2'));
  await waitFor(() => expect(result.current?.bookmark.text).toBe('Saved words'));
});

it('gives the tags of the bookmark in the same answer, and follows a change of them', async () => {
  const db = openLibrary('812');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  const pasta = (await ensureTag(db, 'Pasta'))!.id;
  await addTag(db, ['1'], bread);
  await addTag(db, ['2'], pasta);
  const { result, rerender } = renderHook(({ id }) => useOpenBookmark(db, id), { initialProps: { id: '1' } });
  await waitFor(() => expect(result.current?.tagIds).toEqual([bread]));
  await addTag(db, ['1'], pasta);
  await waitFor(() => expect(result.current?.tagIds.sort()).toEqual([bread, pasta].sort()));
  rerender({ id: '2' });
  await waitFor(() => expect(result.current?.bookmark.id).toBe('2'));
  // The tags never belong to another bookmark than the one of the same answer.
  expect(result.current!.tagIds).toEqual([pasta]);
});

it('says which tags of the open bookmark are automatic', async () => {
  const db = openLibrary('813');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }]);
  await addTag(db, ['2'], bread);
  const { result, rerender } = renderHook(({ id }) => useOpenBookmark(db, id), { initialProps: { id: '1' } });
  await waitFor(() => expect(result.current?.tagIds).toEqual([bread]));
  expect(result.current!.autoTagIds).toEqual([bread]);
  rerender({ id: '2' });
  await waitFor(() => expect(result.current?.bookmark.id).toBe('2'));
  expect(result.current!.autoTagIds).toEqual([]);
});

it('gives the text that Bookd read in each picture', async () => {
  const db = openLibrary('9822');
  const media = ['A', 'B'].map((name) => ({ ...makeMedia(), url: `https://pbs.twimg.com/media/${name}.jpg` }));
  await db.bookmarks.put(makeBookmark(1, { media }));
  await db.texts.put({ bookmarkId: '1', source: 'ocr:1', text: 'Raise your prices', rev: 1 });
  const { result } = renderHook(() => useOpenBookmark(db, '1'));
  await waitFor(() =>
    expect([...(result.current?.pictureTexts ?? [])]).toEqual([
      [media[0]!.url, ''],
      [media[1]!.url, 'Raise your prices'],
    ]),
  );
});
