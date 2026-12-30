import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import type { Media } from '@/lib/model';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { makeXPost } from '@/lib/x/testing/make-x-page';
import { readSavedPost } from '@/lib/x/parse';
import { libraryMedia, mediaOf, withVideoFiles } from './media-of';

const picture = (name: string): Media => ({ ...makeMedia(), url: `https://pbs.twimg.com/media/${name}.jpg` });

it('names the media of the post and of the post that it quotes, and no file of another host', () => {
  const quoted = { ...makeBookmark(2), media: [picture('Quoted')] };
  const bookmark = makeBookmark(1, { media: [picture('A'), { ...picture('X'), url: 'https://example.com/x.jpg' }, picture('B')], quoted });
  expect(mediaOf(bookmark).map(({ bookmarkId, post, n, item }) => [bookmarkId, post.id, n, item.url.slice(28)])).toEqual([
    [bookmark.id, bookmark.id, 0, 'A.jpg'],
    [bookmark.id, bookmark.id, 2, 'B.jpg'],
    [bookmark.id, quoted.id, 0, 'Quoted.jpg'],
  ]);
});

it('reads the media of the library by bookmark', async () => {
  const db = openLibrary('9811');
  await db.bookmarks.bulkPut([makeBookmark(1, { media: [picture('A')] }), makeBookmark(2)]);
  expect([...(await libraryMedia(db)).keys()]).toEqual([makeBookmark(1).id]);
});

it('finds the largest file of a video in the raw answer of an older bookmark', async () => {
  const db = openLibrary('9812');
  const raw = makeXPost(1, 'video');
  const post = readSavedPost(raw)!;
  const { bestVideo, ...older } = post.media[0]!;
  const bookmark = { ...makeBookmark(1), ...post, media: [older] };
  await db.bookmarks.put(bookmark);
  const read = async () => (await withVideoFiles(db, mediaOf(bookmark)))[0]!.item.bestVideo;
  // With no raw answer, the file that the page plays is the best one that Bookd knows.
  expect(await read()).toEqual({ url: older.videoUrl, bytes: 0 });
  await db.raw.put({ id: post.id, raw });
  expect(await read()).toEqual(bestVideo);
});
