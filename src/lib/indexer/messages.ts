export interface MeaningHit {
  bookmarkId: string;
  // The closeness of the query and the best vector of the bookmark: 1 is the same direction.
  score: number;
  // The picture that is close, by its text or by what it shows. undefined: the post is.
  picture?: number;
}

// "What pictures show", which has a model of its own. 'off': the user does not search in it.
export interface SightState {
  model: 'off' | 'loading' | 'ready' | 'error';
  download: number | null;
  // How many saved pictures the model has not seen yet.
  left: number;
}

export interface IndexState {
  // 'error': the model did not load, or it stopped working.
  model: 'off' | 'loading' | 'ready' | 'error';
  // 0 to 1 while the files of the model download, else null.
  download: number | null;
  // true when the disk is full: no more vectors can be saved.
  full: boolean;
  // true when X did not answer for the last pictures.
  noPictures?: boolean;
  // The document of a build before "What pictures show" says nothing.
  sight?: SightState;
  // Goes up when a search can give another answer.
  revision: number;
  // PROTOCOL of the offscreen document. The document of a build before 'split' says none.
  protocol?: number;
}

// Goes up with each new kind of request. A dashboard sends a new kind only to a document that says the number: the first build took 'split' for "Tag the untagged".
export const PROTOCOL = 3;
// The first PROTOCOL that has the kind.
export const KNOWN_SINCE = { split: 2, sight: 3 };

// The answer to a run of proposals (count: the proposals) and of "Tag the untagged" (count: the bookmarks that got a tag).
export interface OrganizeAnswer {
  count: number;
  // Why nothing was done: the library has too few bookmarks, or too few of them are read yet. false: the run was done.
  few: false | 'library' | 'unread';
}

// The short tags that the bookmarks of a tag would get.
export interface SplitAnswer {
  // The tag for every bookmark. `word`: the tag keeps this word. null: the bookmarks share no word, or none of them is read.
  main: { name: string; word?: string } | null;
  // How many bookmarks have the tag now.
  count: number;
  // Further tags, each for the bookmarks that say its word.
  extras: { name: string; word: string; bookmarkIds: string[] }[];
}

export const INDEX_PORT = 'bookd-index';

// The service worker to the offscreen document, with runtime.sendMessage. The answer is { ok: true }.
export type ToOffscreen = { to: 'offscreen'; type: 'library'; userId: string };

// On the port between a dashboard and the offscreen document.
// 'forget': the user removed these bookmarks from the library of this account.
// 'propose': group the untagged bookmarks of this account and save the groups as proposals. 'tag-untagged': "Tag the untagged".
// 'split': say which short tags the bookmarks of this tag would get.
// 'sight': the user searches in what pictures show, or no longer.
export type FromDashboard =
  | { type: 'hello'; userId: string }
  | { type: 'search'; id: number; query: string }
  | { type: 'forget'; userId: string; bookmarkIds: string[] }
  | { type: 'propose'; id: number; userId: string }
  | { type: 'tag-untagged'; id: number; userId: string }
  | { type: 'split'; id: number; userId: string; tagId: string }
  | { type: 'sight'; on: boolean };

// hits: every bookmark that the library keeps for the search, best first. A bookmark has two hits when its post and the text of a picture are close. The dashboard cuts them to the open list. null: search by meaning has no answer now.
// pictures: the same for what pictures show.
// organized: the answer to 'propose' or 'tag-untagged'. null: it could not be done. The same for the answer to 'split'.
export type ToDashboard =
  | { type: 'state'; state: IndexState }
  | { type: 'hits'; id: number; hits: MeaningHit[] | null; pictures?: MeaningHit[] | null }
  | { type: 'organized'; id: number; answer: OrganizeAnswer | null }
  | { type: 'split'; id: number; answer: SplitAnswer | null };
