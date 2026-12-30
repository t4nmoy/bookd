import { useLiveQuery } from 'dexie-react-hooks';
import type { LibraryDb } from '@/lib/db/library';
import { tagsOf } from '@/lib/db/tags';
import { picturesOf } from '@/lib/images/pictures-of';
import { pictureSource } from '@/lib/images/picture-text';
import type { Bookmark } from '@/lib/model';
import { readAgain } from '@/lib/x/parse';

export interface OpenBookmark {
  bookmark: Bookmark;
  tagIds: string[];
  // Those of the tags that Bookd added by itself.
  autoTagIds: string[];
  // What Bookd read in the pictures, by their address.
  pictureTexts: ReadonlyMap<string, string>;
}

export function useOpenBookmark(db: LibraryDb | null, id: string | null): OpenBookmark | undefined {
  return useLiveQuery(async () => {
    if (!db || !id) return undefined;
    // The tags come in the same answer, so the panel never shows the tags of the bookmark that was open before.
    const [bookmark, saved, tags] = await Promise.all([db.bookmarks.get(id), db.raw.get(id), tagsOf(db, id)]);
    if (!bookmark) return undefined;
    const pictures = picturesOf(bookmark);
    const texts = await db.texts.bulkGet(pictures.map((_, n): [string, string] => [id, pictureSource(n)]));
    return {
      bookmark: readAgain(bookmark, saved?.raw),
      tagIds: tags.map((row) => row.tagId),
      autoTagIds: tags.flatMap((row) => (row.auto ? [row.tagId] : [])),
      pictureTexts: new Map(pictures.map((url, n) => [url, texts[n]?.text ?? ''])),
    };
  }, [db, id]);
}
