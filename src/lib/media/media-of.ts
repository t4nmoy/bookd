import type { LibraryDb } from '@/lib/db/library';
import { isXPicture } from '@/lib/images/pictures-of';
import type { Bookmark, Media, QuotedPost } from '@/lib/model';
import { readAgain } from '@/lib/x/parse';

export interface PostMedia {
  bookmarkId: string;
  // The post that has it: the bookmark, or the post that the bookmark quotes.
  post: Pick<QuotedPost, 'id' | 'author' | 'createdAt'>;
  // Its place in the post, from 0.
  n: number;
  item: Media;
}

export function mediaOfPost(bookmarkId: string, { id, author, createdAt, media }: QuotedPost): PostMedia[] {
  const post = { id, author, createdAt };
  return media.flatMap((item, n) => (isXPicture(item.url) ? [{ bookmarkId, post, n, item }] : []));
}

export const mediaOf = (bookmark: Bookmark): PostMedia[] =>
  [bookmark, bookmark.quoted].flatMap((post) => (post ? mediaOfPost(bookmark.id, post) : []));

// The media of the whole library, by bookmark. A bookmark with none is not in the map.
export async function libraryMedia(db: LibraryDb): Promise<Map<string, PostMedia[]>> {
  const all = new Map<string, PostMedia[]>();
  await db.bookmarks.each((bookmark) => {
    const media = mediaOf(bookmark);
    if (media.length > 0) all.set(bookmark.id, media);
  });
  return all;
}

const lacksFile = ({ item }: PostMedia) => item.type !== 'photo' && item.bestVideo === undefined;

// The same media, with the largest file of each video. An older version of Bookd left that file in the raw answer.
export async function withVideoFiles(db: LibraryDb, media: PostMedia[]): Promise<PostMedia[]> {
  const ids = [...new Set(media.filter(lacksFile).map(({ bookmarkId }) => bookmarkId))];
  const [bookmarks, saved] = await Promise.all([db.bookmarks.bulkGet(ids), db.raw.bulkGet(ids)]);
  const read = new Map(ids.map((id, i) => [id, bookmarks[i] ? mediaOf(readAgain(bookmarks[i], saved[i]?.raw)) : []]));
  return media.map((one) => {
    if (!lacksFile(one)) return one;
    const { url, videoUrl } = one.item;
    const again = read.get(one.bookmarkId)!.find(({ item }) => item.url === url)?.item.bestVideo;
    const bestVideo = again ?? (videoUrl ? { url: videoUrl, bytes: 0 } : undefined);
    return { ...one, item: { ...one.item, bestVideo } };
  });
}
