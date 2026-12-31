import { type Ask, askForFile } from '@/lib/images/fetch-picture';
import { filesAtSize, formatOf, isXMediaAddress } from '@/lib/images/pictures-of';
import type { PostMedia } from './media-of';

export interface MediaFile {
  name: string;
  kind: 'image/' | 'video/';
  // The addresses to try, the best first.
  addresses: string[];
  // An estimate. 0: not known.
  bytes: number;
  bookmarkId: string;
  // The saved address of the picture: the small copy has it too.
  url: string;
}

// Measured on 222 pictures of the owner's library.
const BYTES_PER_PIXEL = 0.14;
const PICTURE_LIMIT_MS = 120_000;

// A video that X gives only as a stream has no file.
export function fileOf({ bookmarkId, post, n, item }: PostMedia): MediaFile | null {
  const name = `${post.author.handle}_${post.id}_${n + 1}`;
  const { url, bestVideo } = item;
  if (item.type === 'photo') {
    const bytes = Math.round(item.width * item.height * BYTES_PER_PIXEL);
    return { name: `${name}.${formatOf(url)}`, kind: 'image/', addresses: filesAtSize(url, 'orig'), bytes, bookmarkId, url };
  }
  return bestVideo && isXMediaAddress(bestVideo.url)
    ? { name: `${name}.mp4`, kind: 'video/', addresses: [bestVideo.url], bytes: bestVideo.bytes, bookmarkId, url }
    : null;
}

// Two bookmarks can quote the same post.
export function filesOf(media: PostMedia[]): MediaFile[] {
  const files = media.map(fileOf).filter((file) => file !== null);
  return [...new Map(files.map((file) => [file.name, file])).values()];
}

// The name for the small copy that Bookd has, in the place of a picture that X no longer has.
export const copyName = (file: MediaFile): string => file.name.replace(/\.\w+$/, '_small.webp');

// null: Bookd has no copy.
export type CopyOf = (file: MediaFile) => Promise<Blob | null>;

export type FileContent = { from: 'x'; name: string; answer: Response } | { from: 'copy'; name: string; copy: Blob };

// null: X no longer has the file, and Bookd has no copy of it.
export async function contentOf(file: MediaFile, ask: Ask, copyOf: CopyOf, stop: AbortSignal): Promise<FileContent | null> {
  const limited = () => AbortSignal.any([stop, AbortSignal.timeout(PICTURE_LIMIT_MS)]);
  const answer = await askForFile(file.addresses, file.kind, ask, file.kind === 'image/' ? limited : () => stop);
  if (answer) return { from: 'x', name: file.name, answer };
  const copy = file.kind === 'image/' ? await copyOf(file) : null;
  return copy && { from: 'copy', name: copyName(file), copy };
}
