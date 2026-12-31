import type { Account, Bookmark, BookmarkTag, PictureRow, Proposal, RawRow, Tag, TagRejection, TextRow } from '@/lib/model';

// A Bookd that reads only lower numbers refuses the file. A new field that an older Bookd can leave out needs no higher number.
export const FILE_VERSION = 1;

export interface LibraryFile {
  app: 'bookd';
  version: number;
  savedAt: number;
  account: Account;
  bookmarks: Bookmark[];
  tags: Tag[];
  bookmarkTags: BookmarkTag[];
  tagRejections: TagRejection[];
  // The suggestions that the user dropped. Bookd makes the open ones again.
  proposals: Proposal[];
  // These three only for the bookmarks that are no longer on X. For the others, X gives them again.
  raw: RawRow[];
  // data: base64.
  pictures: (Omit<PictureRow, 'data'> & { data: string })[];
  pictureTexts: Pick<TextRow, 'bookmarkId' | 'source' | 'text'>[];
}

export type FileProblem = 'unreadable' | 'newer';

export function fileName(handle: string, savedAt: number): string {
  // Canada writes the day as 2026-12-31.
  return `bookd-${handle}-${new Date(savedAt).toLocaleDateString('en-CA')}.json`;
}

type Check = (value: unknown) => boolean;

const text: Check = (value) => typeof value === 'string';
const number: Check = (value) => typeof value === 'number';
const match =
  (pattern: RegExp): Check =>
  (value) =>
    typeof value === 'string' && pattern.test(value);
const oneOf =
  (...values: unknown[]): Check =>
  (value) =>
    values.includes(value);
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const list =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.entries(fields).every(([name, check]) => check((value as Record<string, unknown>)[name]));

const id = match(/^\d+$/);
// The handle and the ID go into the link to the post, and into the name of a downloaded file.
const author = shape({ id: text, name: text, handle: match(/^\w+$/), avatarUrl: text });
const article = shape({ id: text, title: text, previewText: text, coverUrl: optional(text) });
const link = shape({
  url: text,
  expandedUrl: text,
  displayUrl: text,
  cardTitle: text,
  cardDescription: text,
  cardImageUrl: optional(text),
});
const media = shape({
  type: oneOf('photo', 'video', 'animated_gif'),
  url: text,
  videoUrl: optional(text),
  bestVideo: optional(shape({ url: text, bytes: number })),
  alt: text,
  width: number,
  height: number,
});
const quotable = { id, author, text, createdAt: number, links: list(link), media: list(media), article: orNull(article) };
const bookmark = shape({
  ...quotable,
  lang: text,
  quoted: orNull(shape(quotable)),
  communityNote: optional(text),
  sortIndex: match(/^\d{20}$/),
  firstSeenAt: number,
  lastSeenAt: number,
  onX: oneOf(0, 1),
  note: text,
  foldedUnder: orNull(text),
});
const pair = { bookmarkId: text, tagId: text };

const libraryFile = shape({
  savedAt: number,
  account: shape({ userId: id, handle: text }),
  bookmarks: list(bookmark),
  tags: list(shape({ id: text, name: text, word: optional(text), color: optional(number) })),
  bookmarkTags: list(shape({ ...pair, auto: optional(oneOf(true)) })),
  tagRejections: list(shape(pair)),
  proposals: list(shape({ id: text, name: text, bookmarkIds: list(text), out: optional(list(text)), state: oneOf('dropped') })),
  raw: list(shape({ id: text })),
  pictures: list(
    shape({ bookmarkId: text, n: number, url: text, type: text, width: number, height: number, data: match(/^[\w+/]*={0,2}$/) }),
  ),
  pictureTexts: list(shape({ bookmarkId: text, source: text, text })),
});

function parsed(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    // Not JSON is not from Bookd.
    return null;
  }
}

// The file comes from outside, so a part that the page could not show refuses all of it.
export function readLibraryFile(content: string): LibraryFile | FileProblem {
  const file = parsed(content) as LibraryFile | null;
  if (file?.app !== 'bookd') return 'unreadable';
  if (file.version > FILE_VERSION) return 'newer';
  return libraryFile(file) ? file : 'unreadable';
}
