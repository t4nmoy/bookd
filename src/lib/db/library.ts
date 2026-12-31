import Dexie, { type EntityTable, type Table } from 'dexie';
import { imageJob } from '@/lib/images/image-job';
import { picturesOf } from '@/lib/images/pictures-of';
import type {
  Bookmark,
  BookmarkTag,
  Job,
  MetaRow,
  PictureRow,
  Proposal,
  RawRow,
  SyncRow,
  Tag,
  TagRejection,
  TextRow,
  VectorRow,
} from '@/lib/model';

export class LibraryDb extends Dexie {
  bookmarks!: EntityTable<Bookmark, 'id'>;
  raw!: EntityTable<RawRow, 'id'>;
  texts!: Table<TextRow, [string, string]>;
  jobs!: EntityTable<Job, 'id'>;
  vectors!: Table<VectorRow, [string, string, string]>;
  sync!: EntityTable<SyncRow, 'id'>;
  meta!: EntityTable<MetaRow, 'key'>;
  tags!: EntityTable<Tag, 'id'>;
  bookmarkTags!: Table<BookmarkTag, [string, string]>;
  tagRejections!: Table<TagRejection, [string, string]>;
  proposals!: EntityTable<Proposal, 'id'>;
  pictures!: Table<PictureRow, [string, number]>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex]',
      raw: 'id',
      texts: '[bookmarkId+source], bookmarkId, rev',
      jobs: 'id, bookmarkId, [state+type]',
      sync: 'id',
      meta: 'key',
    });
    // The jobs are read newest bookmark first, so their index also holds the order.
    this.version(2).stores({
      vectors: '[bookmarkId+source+model]',
      jobs: 'id, bookmarkId, [state+type+order]',
    });
    this.version(3).stores({
      tags: 'id',
      bookmarkTags: '[bookmarkId+tagId], bookmarkId, tagId',
      tagRejections: '[bookmarkId+tagId], bookmarkId, tagId',
    });
    this.version(4).stores({ proposals: 'id' });
    this.version(5)
      .stores({ pictures: '[bookmarkId+n]' })
      .upgrade(async (change) => {
        const bookmarks = await change.table<Bookmark>('bookmarks').toArray();
        await change
          .table('jobs')
          .bulkPut(bookmarks.flatMap((bookmark) => (picturesOf(bookmark).length > 0 ? [imageJob(bookmark.id, bookmark.sortIndex)] : [])));
      });
    this.version(6).stores({ bookmarks: 'id, sortIndex, lastSeenAt, [onX+sortIndex], note' });
  }
}

const connections = new Map<string, LibraryDb>();

export function libraryName(userId: string): string {
  return `bookd-${userId}`;
}

export function openLibrary(userId: string): LibraryDb {
  if (!/^\d+$/.test(userId)) throw new Error(`Not an X user ID: "${userId}"`);
  let db = connections.get(userId);
  if (!db) {
    db = new LibraryDb(libraryName(userId));
    connections.set(userId, db);
  }
  return db;
}
