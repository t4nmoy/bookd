import Dexie from 'dexie';
import type { LibraryDb } from '@/lib/db/library';
import { nextTextsRev, saveTextsRev } from '@/lib/db/texts-rev';
import { PICTURE_MODEL, TEXT_MODEL } from '@/lib/embed/model';
import { pictureSource } from '@/lib/images/picture-text';
import { MAX_PICTURES, picturesOf } from '@/lib/images/pictures-of';
import type { SmallCopy } from '@/lib/images/small-copy';

export interface ImageJob {
  id: string;
  bookmarkId: string;
  urls: string[];
  // The words of the pictures that are saved already, by their place in urls.
  kept: Map<number, string>;
}

export interface ReadPicture {
  n: number;
  url: string;
  text: string;
  // null: the text has too few words for a search by meaning.
  vector: Float32Array | null;
  // null: the copy is saved already.
  copy: SmallCopy | null;
}

const pendingJobs = (db: LibraryDb) =>
  db.jobs.where('[state+type+order]').between(['pending', 'image', Dexie.minKey], ['pending', 'image', Dexie.maxKey]);

export function countImageJobs(db: LibraryDb): Promise<number> {
  return pendingJobs(db).count();
}

// The pending job of the newest bookmark, without the IDs in `skip`.
export function nextImageJob(db: LibraryDb, skip: ReadonlySet<string> = new Set()): Promise<ImageJob | null> {
  return db.transaction('rw', [db.jobs, db.bookmarks, db.pictures, db.texts], async () => {
    for (;;) {
      const job = await pendingJobs(db)
        .reverse()
        .filter(({ id }) => !skip.has(id))
        .first();
      if (!job) return null;
      const { id, bookmarkId } = job;
      const bookmark = await db.bookmarks.get(bookmarkId);
      if (!bookmark) {
        await db.jobs.delete(id);
        continue;
      }
      const urls = picturesOf(bookmark);
      const kept = new Map<number, string>();
      for (const [n, url] of urls.entries()) {
        if ((await db.pictures.get([bookmarkId, n]))?.url === url)
          kept.set(n, (await db.texts.get([bookmarkId, pictureSource(n)]))?.text ?? '');
      }
      return { id, bookmarkId, urls, kept };
    }
  });
}

// pictures: those that X still has. false: the bookmark was removed or has other pictures now, and nothing was saved.
export function finishImageJob(db: LibraryDb, job: ImageJob, pictures: ReadPicture[]): Promise<boolean> {
  const { id, bookmarkId } = job;
  return db.transaction('rw', [db.bookmarks, db.jobs, db.texts, db.vectors, db.pictures, db.meta], async () => {
    const bookmark = await db.bookmarks.get(bookmarkId);
    if (!bookmark || picturesOf(bookmark).join() !== job.urls.join()) return false;
    const rev = await nextTextsRev(db);
    let changed = false;
    for (let n = 0; n < MAX_PICTURES; n += 1) {
      const source = pictureSource(n);
      const picture = pictures.find((one) => one.n === n);
      const old = await db.texts.get([bookmarkId, source]);
      const text = picture?.text ?? '';
      // The search index of the page hears of a row that changed, not of one that is gone: a text that went away becomes empty.
      if ((old?.text ?? '') !== text) {
        await db.texts.put({ bookmarkId, source, text, rev });
        changed = true;
      }
      if (picture?.vector) {
        await db.vectors.put({
          bookmarkId,
          source,
          model: TEXT_MODEL.id,
          index: 'text',
          textRev: rev,
          dims: TEXT_MODEL.dims,
          data: picture.vector,
        });
      } else await db.vectors.delete([bookmarkId, source, TEXT_MODEL.id]);
      // What the model saw there was another picture.
      if (!job.kept.has(n)) await db.vectors.delete([bookmarkId, source, PICTURE_MODEL.id]);
      if (picture?.copy) await db.pictures.put({ bookmarkId, n, url: picture.url, ...picture.copy });
      else if (!picture) await db.pictures.delete([bookmarkId, n]);
    }
    if (changed) await saveTextsRev(db, rev);
    await db.jobs.update(id, { state: 'done', lastError: null });
    return true;
  });
}
