// A field marked with ? came after the first version: a bookmark that an older version saved does not have it.

export type MediaType = 'photo' | 'video' | 'animated_gif';

// For a video or GIF, url is the thumbnail and videoUrl is the mp4 file.
export interface VideoFile {
  url: string;
  // 0: X does not say how long the video is.
  bytes: number;
}

export interface Media {
  type: MediaType;
  url: string;
  videoUrl?: string;
  // The file with the most detail, for a download and the large view. A bookmark that an older version saved has it only in its raw answer.
  bestVideo?: VideoFile;
  alt: string;
  width: number;
  height: number;
}

export interface Link {
  url: string;
  expandedUrl: string;
  displayUrl: string;
  cardTitle: string;
  cardDescription: string;
  cardImageUrl?: string;
  // true for the small square picture of a 'summary' card.
  cardImageSquare?: boolean;
}

export interface Author {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
}

// An X Article. X's answer holds its title and the first 200 characters, not the full text.
export interface Article {
  id: string;
  title: string;
  previewText: string;
  coverUrl?: string;
}

export interface QuotedPost {
  id: string;
  author: Author;
  text: string;
  createdAt: number;
  media: Media[];
  links: Link[];
  article: Article | null;
}

export interface Post {
  id: string;
  author: Author;
  text: string;
  createdAt: number;
  lang: string;
  quoted: QuotedPost | null;
  links: Link[];
  media: Media[];
  article: Article | null;
  communityNote?: string;
}

export interface ParsedEntry {
  post: Post;
  raw: unknown;
  sortIndex: string;
}

export interface ParsedPage {
  entries: ParsedEntry[];
  // Posts that X lists and does not show, plus the posts in unread.
  unavailable: number;
  // IDs of posts that X lists and the reader could not read. Their saved copies are still on X.
  unread: string[];
  // true when X's answer came with errors: posts can be missing from it.
  uncertain: boolean;
  bottomCursor: string | null;
}

export interface Account {
  userId: string;
  handle: string;
}

export interface Bookmark extends Post {
  // 20 digits; a larger value is a newer bookmark.
  sortIndex: string;
  firstSeenAt: number;
  lastSeenAt: number;
  // 0 means "No longer on X". A number and not true or false, because the list of these bookmarks needs an index on it.
  onX: 0 | 1;
  note: string;
  foldedUnder: string | null;
}

export interface Tag {
  id: string;
  name: string;
  // The word that Bookd made the tag from. Bookd adds such a tag by itself only to a bookmark that says the word.
  word?: string;
  // The number of its ribbon color: 0 to TAG_COLORS - 1.
  color?: number;
}

export interface BookmarkTag {
  bookmarkId: string;
  tagId: string;
  // Bookd added the tag by itself. A row that the user wrote has no such field.
  auto?: true;
}

// A tag that the user took off a bookmark. Bookd never adds it there again by itself.
export interface TagRejection {
  bookmarkId: string;
  tagId: string;
}

// A further tag of a proposal, for the bookmarks of the proposal that say its word.
export interface ProposedExtra {
  // It stays when the user gives the tag another name.
  word: string;
  name: string;
  // In the order of the proposal.
  bookmarkIds: string[];
  // The bookmarks that the user took this tag off.
  off?: string[];
}

// A group of untagged bookmarks that Bookd proposes tags for.
export interface Proposal {
  id: string;
  // The name of the tag for every bookmark of the proposal.
  name: string;
  // 'words': a typical word of the group. 'model': Chrome's built-in model wrote it. 'user': the user wrote it.
  nameFrom: 'words' | 'model' | 'user';
  // The bookmark nearest to the center of the group first.
  bookmarkIds: string[];
  // The word of that tag, when nearly every bookmark of the proposal says it.
  word?: string;
  extras?: ProposedExtra[];
  // The bookmarks that the user took out of the proposal.
  out?: string[];
  // The user changed a further tag or the bookmarks. Such a proposal, and one with a name from the user, stays when Bookd proposes again.
  edited?: true;
  // 'dropped': the user said no. The row stays, so that Bookd does not propose the same group again.
  state: 'open' | 'dropped';
}

export interface RawRow {
  id: string;
  raw: unknown;
}

export interface TextRow {
  bookmarkId: string;
  // 'main', or 'ocr:<n>' for the words in a picture.
  source: string;
  text: string;
  rev: number;
}

// The small copy of a picture, for the day when X no longer has it.
export interface PictureRow {
  bookmarkId: string;
  // Its place among the pictures of the bookmark, as in the source 'ocr:<n>' of its text.
  n: number;
  // The saved address of the picture on X.
  url: string;
  type: string;
  data: ArrayBuffer;
  width: number;
  height: number;
}

export interface VectorRow {
  bookmarkId: string;
  // The source of the text, as in TextRow.
  source: string;
  model: string;
  index: 'text' | 'image';
  // The rev of the text that these vectors are made of. 0 for a picture.
  textRev: number;
  dims: number;
  // One vector of `dims` numbers for each chunk of the text, one after the other. Of a picture: one, or none when the model cannot take it.
  data: Float32Array;
}

export type JobType = 'text' | 'image' | 'link' | 'duplicates';
export type JobState = 'pending' | 'running' | 'done' | 'failed';

export interface Job {
  id: string;
  bookmarkId: string;
  type: JobType;
  state: JobState;
  attempts: number;
  lastError: string | null;
  order: string;
  // The bookmark is not new: an older model read this text before, or an import brought the bookmark. Gone when the job is done.
  again?: true;
}

export interface SyncRow {
  id: 'state';
  // The newest bookmarks when the last finished sync began. The library has every bookmark below them.
  head: string[];
  // The same for the running full sync. It becomes the head when that sync finishes.
  fullHead: string[];
  fullCursor: string | null;
  fullStartedAt: number | null;
  fullSeen: number;
  // true when a page of the running full sync was uncertain. Such a sync marks nothing "No longer on X".
  fullUncertain: boolean;
  lastFullFailAt: number | null;
  lastQuickAt: number | null;
  lastFullAt: number | null;
}

export interface MetaRow {
  key: string;
  value: number;
}
