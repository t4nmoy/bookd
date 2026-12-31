import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { nextImageJob } from '@/lib/indexer/image-jobs';
import { countTextJobs } from '@/lib/indexer/jobs';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { libraryName, openLibrary } from './library';

it('keeps each account in its own database', async () => {
  await openLibrary('1').bookmarks.put(makeBookmark(1));
  expect(await openLibrary('2').bookmarks.count()).toBe(0);
  expect(libraryName('1')).toBe('bookd-1');
});

it('gives one connection for one account', () => {
  expect(openLibrary('3')).toBe(openLibrary('3'));
});

it('refuses a user ID that is not a number', () => {
  expect(() => openLibrary('../other')).toThrow();
  expect(() => openLibrary('')).toThrow();
});

it('keeps what the first version saved and adds the store for vectors', async () => {
  const old = new Dexie(libraryName('900'));
  old.version(1).stores({
    bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
    raw: 'id',
    texts: '[bookmarkId+source], bookmarkId, rev',
    jobs: 'id, bookmarkId, [state+type]',
    sync: 'id',
    meta: 'key',
  });
  await old.table('bookmarks').put(makeBookmark(1));
  await old
    .table('jobs')
    .put({ id: 'text:1', bookmarkId: '1', type: 'text', state: 'pending', attempts: 0, lastError: null, order: makeBookmark(1).sortIndex });
  old.close();
  const db = openLibrary('900');
  expect(await db.bookmarks.count()).toBe(1);
  expect(await db.vectors.count()).toBe(0);
  expect(await countTextJobs(db)).toEqual({ pending: 1, failed: 0 });
});

it('keeps what the second version saved and adds the stores of the tags', async () => {
  const old = new Dexie(libraryName('901'));
  old.version(1).stores({
    bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
    raw: 'id',
    texts: '[bookmarkId+source], bookmarkId, rev',
    jobs: 'id, bookmarkId, [state+type]',
    sync: 'id',
    meta: 'key',
  });
  old.version(2).stores({ vectors: '[bookmarkId+source+model]', jobs: 'id, bookmarkId, [state+type+order]' });
  await old.table('bookmarks').put(makeBookmark(1, { note: 'mine' }));
  await old
    .table('vectors')
    .put({ bookmarkId: '1', source: 'main', model: 'm', index: 'text', textRev: 1, dims: 1, data: new Float32Array([1]) });
  old.close();
  const db = openLibrary('901');
  expect((await db.bookmarks.get('1'))!.note).toBe('mine');
  expect(await db.vectors.count()).toBe(1);
  await db.tags.put({ id: 't1', name: 'Bread' });
  await db.bookmarkTags.put({ bookmarkId: '1', tagId: 't1' });
  await db.tagRejections.put({ bookmarkId: '1', tagId: 't2' });
  expect(await db.bookmarkTags.where('tagId').equals('t1').count()).toBe(1);
  expect(await db.tagRejections.where('bookmarkId').equals('1').count()).toBe(1);
});

it('keeps what the third version saved and adds the store of the proposals', async () => {
  const old = new Dexie(libraryName('902'));
  old.version(1).stores({
    bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
    raw: 'id',
    texts: '[bookmarkId+source], bookmarkId, rev',
    jobs: 'id, bookmarkId, [state+type]',
    sync: 'id',
    meta: 'key',
  });
  old.version(2).stores({ vectors: '[bookmarkId+source+model]', jobs: 'id, bookmarkId, [state+type+order]' });
  old.version(3).stores({
    tags: 'id',
    bookmarkTags: '[bookmarkId+tagId], bookmarkId, tagId',
    tagRejections: '[bookmarkId+tagId], bookmarkId, tagId',
  });
  await old.table('bookmarks').put(makeBookmark(1, { note: 'mine' }));
  await old.table('tags').put({ id: 't1', name: 'Bread' });
  await old.table('bookmarkTags').put({ bookmarkId: '1', tagId: 't1' });
  await old.table('tagRejections').put({ bookmarkId: '1', tagId: 't2' });
  old.close();
  const db = openLibrary('902');
  expect((await db.bookmarks.get('1'))!.note).toBe('mine');
  expect(await db.tags.toArray()).toEqual([{ id: 't1', name: 'Bread' }]);
  // A tag from before this version has no mark: it is the user's.
  expect(await db.bookmarkTags.toArray()).toEqual([{ bookmarkId: '1', tagId: 't1' }]);
  expect(await db.tagRejections.count()).toBe(1);
  await db.proposals.put({ id: 'p1', name: 'Bread', nameFrom: 'words', bookmarkIds: ['1'], state: 'open' });
  expect(await db.proposals.count()).toBe(1);
});

it('keeps what the fourth version saved and asks for the pictures of its bookmarks', async () => {
  const old = new Dexie(libraryName('903'));
  old.version(4).stores({
    bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
    raw: 'id',
    texts: '[bookmarkId+source], bookmarkId, rev',
    jobs: 'id, bookmarkId, [state+type+order]',
    sync: 'id',
    meta: 'key',
    vectors: '[bookmarkId+source+model]',
    tags: 'id',
    bookmarkTags: '[bookmarkId+tagId], bookmarkId, tagId',
    tagRejections: '[bookmarkId+tagId], bookmarkId, tagId',
    proposals: 'id',
  });
  await old.table('bookmarks').bulkPut([makeBookmark(1, { note: 'mine' }), makeBookmark(2, { media: [makeMedia()] })]);
  await old
    .table('jobs')
    .put({ id: 'text:2', bookmarkId: '2', type: 'text', state: 'done', attempts: 0, lastError: null, order: makeBookmark(2).sortIndex });
  old.close();
  const db = openLibrary('903');
  expect((await db.bookmarks.get('1'))!.note).toBe('mine');
  expect(await db.jobs.orderBy('id').primaryKeys()).toEqual(['image:2', 'text:2']);
  expect((await nextImageJob(db))!.urls).toEqual([makeMedia().url]);
  expect(await db.pictures.count()).toBe(0);
});

it('keeps what the fifth version saved and finds its notes', async () => {
  const old = new Dexie(libraryName('904'));
  old.version(5).stores({
    bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
    raw: 'id',
    texts: '[bookmarkId+source], bookmarkId, rev',
    jobs: 'id, bookmarkId, [state+type+order]',
    sync: 'id',
    meta: 'key',
    vectors: '[bookmarkId+source+model]',
    tags: 'id',
    bookmarkTags: '[bookmarkId+tagId], bookmarkId, tagId',
    tagRejections: '[bookmarkId+tagId], bookmarkId, tagId',
    proposals: 'id',
    pictures: '[bookmarkId+n]',
  });
  await old.table('bookmarks').bulkPut([makeBookmark(1, { note: 'mine' }), makeBookmark(2)]);
  old.close();
  const db = openLibrary('904');
  expect(await db.bookmarks.where('note').above('').primaryKeys()).toEqual(['1']);
  expect(await db.bookmarks.count()).toBe(2);
});
