import { imageJob } from '@/lib/images/image-job';
import { picturesOf } from '@/lib/images/pictures-of';
import type { Bookmark, Job, ParsedPage, SyncRow, TextRow } from '@/lib/model';
import type { LibraryDb } from './library';
import { mainText } from './main-text';
import { nextTextsRev, saveTextsRev } from './texts-rev';

export interface SaveInfo {
  mode: 'quick' | 'full';
  cursorAfter: string | null;
  now: number;
}

export interface SaveResult {
  added: number;
  known: number;
}

const NO_FULL_SYNC = { fullHead: [], fullCursor: null, fullStartedAt: null, fullSeen: 0, fullUncertain: false };

const EMPTY_SYNC_ROW: SyncRow = {
  id: 'state',
  head: [],
  ...NO_FULL_SYNC,
  lastFullFailAt: null,
  lastQuickAt: null,
  lastFullAt: null,
};

// Makes the vectors of a bookmark.
export function textJob(bookmarkId: string, order: string): Job {
  return { id: `text:${bookmarkId}`, bookmarkId, type: 'text', state: 'pending', attempts: 0, lastError: null, order };
}

export async function loadSyncRow(db: LibraryDb): Promise<SyncRow> {
  return { ...EMPTY_SYNC_ROW, ...(await db.sync.get('state')) };
}

export function savePage(db: LibraryDb, page: ParsedPage, info: SaveInfo): Promise<SaveResult> {
  return db.transaction('rw', [db.bookmarks, db.raw, db.texts, db.jobs, db.sync, db.meta], async () => {
    const ids = page.entries.map((entry) => entry.post.id);
    const known = await db.bookmarks.bulkGet(ids);
    const knownTexts = await db.texts.bulkGet(ids.map((id): [string, string] => [id, 'main']));
    const rev = await nextTextsRev(db);

    const bookmarks: Bookmark[] = [];
    const texts: TextRow[] = [];
    const jobs: Job[] = [];
    let added = 0;
    page.entries.forEach(({ post, sortIndex }, i) => {
      const old = known[i];
      if (!old) added += 1;
      bookmarks.push({
        ...old,
        ...post,
        sortIndex,
        firstSeenAt: old?.firstSeenAt ?? info.now,
        lastSeenAt: info.now,
        onX: 1,
        note: old?.note ?? '',
        foldedUnder: old?.foldedUnder ?? null,
      });
      const picturesBefore = old ? picturesOf(old) : [];
      if (picturesBefore.join() !== picturesOf(post).join()) jobs.push(imageJob(post.id, sortIndex));
      const text = mainText(post);
      if (knownTexts[i]?.text === text) return;
      texts.push({ bookmarkId: post.id, source: 'main', text, rev });
      jobs.push(textJob(post.id, sortIndex));
    });

    await db.bookmarks.bulkPut(bookmarks);
    // X still lists these posts, so a full sync must not take their saved copies for gone.
    if (page.unread.length > 0) await db.bookmarks.where('id').anyOf(page.unread).modify({ lastSeenAt: info.now });
    await db.raw.bulkPut(page.entries.map((entry) => ({ id: entry.post.id, raw: entry.raw })));
    await db.jobs.bulkPut(jobs);
    if (texts.length > 0) {
      await db.texts.bulkPut(texts);
      await saveTextsRev(db, rev);
    }
    if (info.mode === 'full') {
      const sync = await loadSyncRow(db);
      await db.sync.put({
        ...sync,
        fullHead: sync.fullHead.length > 0 ? sync.fullHead : ids,
        fullCursor: info.cursorAfter,
        fullSeen: sync.fullSeen + page.entries.length,
        fullUncertain: sync.fullUncertain || page.uncertain,
      });
    }
    return { added, known: page.entries.length - added };
  });
}

export function startFullSync(db: LibraryDb, now: number): Promise<{ cursor: string | null; resumed: boolean }> {
  return db.transaction('rw', db.sync, async () => {
    const sync = await loadSyncRow(db);
    if (sync.fullCursor !== null) return { cursor: sync.fullCursor, resumed: true };
    await db.sync.put({ ...sync, ...NO_FULL_SYNC, fullStartedAt: now });
    return { cursor: null, resumed: false };
  });
}

export function restartFullSync(db: LibraryDb, now: number): Promise<void> {
  return db.transaction('rw', db.sync, async () => {
    await db.sync.put({ ...(await loadSyncRow(db)), ...NO_FULL_SYNC, fullStartedAt: now });
  });
}

export function finishFullSync(db: LibraryDb, now: number): Promise<{ markedGone: number }> {
  return db.transaction('rw', [db.bookmarks, db.sync], async () => {
    const sync = await loadSyncRow(db);
    let markedGone = 0;
    // A full sync that saw nothing, or that may have missed posts, proves nothing. So it marks nothing.
    if (sync.fullSeen > 0 && !sync.fullUncertain && sync.fullStartedAt !== null) {
      markedGone = await db.bookmarks
        .where('lastSeenAt')
        .below(sync.fullStartedAt)
        .and((bookmark) => bookmark.onX === 1)
        .modify({ onX: 0 });
    }
    await db.sync.put({ ...sync, ...NO_FULL_SYNC, head: sync.fullHead, lastFullAt: now, lastFullFailAt: null });
    return { markedGone };
  });
}

export function noteFullSyncFailed(db: LibraryDb, now: number): Promise<void> {
  return db.transaction('rw', db.sync, async () => {
    await db.sync.put({ ...(await loadSyncRow(db)), lastFullFailAt: now });
  });
}

// head: null when the sync cannot say that the library has every bookmark below its first page.
export function finishQuickSync(db: LibraryDb, now: number, head: string[] | null): Promise<void> {
  return db.transaction('rw', db.sync, async () => {
    const sync = await loadSyncRow(db);
    await db.sync.put({ ...sync, head: head ?? sync.head, lastQuickAt: now });
  });
}
