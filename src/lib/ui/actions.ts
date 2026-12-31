import { setNote } from '@/lib/db/edits';
import type { LibraryDb } from '@/lib/db/library';
import {
  acceptProposal,
  dropProposal,
  dropProposalTag,
  leaveProposal,
  renameProposal,
  restoreProposal,
  takeOffProposalTag,
} from '@/lib/db/proposals';
import { savedCopy } from '@/lib/db/saved-copy';
import { type TagsBefore, restoreTags, tagsBefore } from '@/lib/db/tag-undo';
import { addTag, ensureTag, moveToTag, removeTag, renameTag } from '@/lib/db/tags';
import { askX } from '@/lib/images/fetch-picture';
import { type DownloadDeps, downloadFiles } from '@/lib/media/download';
import { filesOf } from '@/lib/media/media-files';
import { type PostMedia, withVideoFiles } from '@/lib/media/media-of';
import type { Proposal, Tag } from '@/lib/model';
import { DOWNLOAD_PROBLEM, NOTHING_LEFT } from './media-text';
import { NAME_TAKEN, SAVE_PROBLEM, UNDO_PROPOSAL_TEXT, UNDO_TEXT } from './organize-text';
import type { MediaKind } from './use-list-media';

// A question that the page asks the user before a change.
export type DialogAsk =
  | { kind: 'merge'; tag: Tag }
  | { kind: 'delete-tag'; tag: Tag }
  // Short tags in the place of this tag.
  | { kind: 'split'; tag: Tag }
  | { kind: 'remove'; bookmarkIds: string[] }
  // count: how many proposals are open.
  | { kind: 'accept-all'; count: number }
  // from: names the list that has them. shown: what the grid shows.
  | { kind: 'download'; media: PostMedia[]; from: string; shown: MediaKind }
  | { kind: 'export' }
  | { kind: 'import' };

// Does the write of a dialog, and says `problem` when it fails. The write closes the dialog itself; a write that fails closes it here.
export type Run = (write: () => Promise<void>, problem?: string) => void;

// The last change of tags or of a proposal, for the line with "Undo".
export interface Undo {
  text: string;
  // Puts back what was there before the change.
  restore(): Promise<void>;
}

export interface LibraryActions {
  // onTag gets the tag that has the name, also when the tag was there before.
  newTag(name: string, onTag?: (tagId: string) => void): void;
  renameTag(id: string, name: string): void;
  addTag(bookmarkIds: string[], tagId: string): void;
  removeTag(bookmarkIds: string[], tagId: string): void;
  // Out of one tag and into another. With no fromTagId: out of the tag of the open list. With no tag open, it then only adds the tag.
  moveTo(bookmarkIds: string[], tagId: string, fromTagId?: string): void;
  setNote(bookmarkId: string, note: string): void;
  // word: the further tag of the proposal that gets the name. With no word, its main tag gets it.
  renameProposal(id: string, name: string, word?: string): void;
  // Makes the tags of the proposal and puts them on its bookmarks.
  acceptProposal(id: string): void;
  // Bookd does not propose this group again.
  dropProposal(id: string): void;
  // The proposal makes no tag of this word.
  dropProposalTag(id: string, word: string): void;
  // The further tag of this word does not go on this bookmark.
  takeOffProposalTag(id: string, word: string, bookmarkId: string): void;
  // The bookmark gets no tag of the proposal.
  leaveProposal(id: string, bookmarkId: string): void;
  // Saves the files in the Downloads folder. It ends when Chrome has them, and never fails: the page tells about a problem.
  download(media: PostMedia[]): Promise<void>;
  ask(dialog: DialogAsk): void;
}

export interface ActionDeps {
  db: LibraryDb;
  // The tag whose list is open, if one is.
  openTagId: string | null;
  ask(dialog: DialogAsk): void;
  // null takes the message away.
  onProblem(text: string | null): void;
  // null: a new change began, so the last one has no undo any more.
  onUndo(undo: Undo | null): void;
  // Chrome's own downloads.
  startDownload: DownloadDeps['start'];
}

// How many bookmarks have other tags than before.
function changedCount(before: TagsBefore, after: TagsBefore): number {
  const keyOf = (row: { bookmarkId: string; tagId: string }) => `${row.bookmarkId}|${row.tagId}`;
  const old = new Map(before.tags.map((row) => [keyOf(row), row.auto]));
  const now = new Map(after.tags.map((row) => [keyOf(row), row.auto]));
  const changed = before.keys.filter(([bookmarkId, tagId]) => {
    const key = `${bookmarkId}|${tagId}`;
    return old.has(key) !== now.has(key) || old.get(key) !== now.get(key);
  });
  return new Set(changed.map(([bookmarkId]) => bookmarkId)).size;
}

export function libraryActions({ db, openTagId, ask, onProblem, onUndo, startDownload }: ActionDeps): LibraryActions {
  const save = (write: Promise<void>) => {
    onProblem(null);
    write.catch((error) => {
      console.error('Bookd could not save a change.', error);
      onProblem(SAVE_PROBLEM);
    });
  };
  // The first tag of `tagIds` is the one that the text names.
  const changeTags = (kind: keyof typeof UNDO_TEXT, bookmarkIds: string[], tagIds: string[], write: () => Promise<void>) => {
    onUndo(null);
    const change = db.transaction('rw', [db.tags, db.bookmarks, db.bookmarkTags, db.tagRejections], async () => {
      const tag = await db.tags.get(tagIds[0]!);
      const before = await tagsBefore(db, bookmarkIds, tagIds);
      await write();
      const count = changedCount(before, await tagsBefore(db, bookmarkIds, tagIds));
      return tag && count > 0 ? { text: UNDO_TEXT[kind](tag.name, count), restore: () => restoreTags(db, before) } : null;
    });
    save(
      change.then((undo) => {
        if (undo) onUndo(undo);
      }),
    );
  };
  const changeProposal = (write: Promise<Proposal | null>, text: (before: Proposal) => string) => {
    onUndo(null);
    save(
      write.then((before) => {
        if (before) onUndo({ text: text(before), restore: () => restoreProposal(db, before) });
      }),
    );
  };
  // An answer to a proposal ends the undo of a change in it.
  const answer = (write: Promise<unknown>) => {
    onUndo(null);
    save(write.then(() => undefined));
  };
  const download = async (media: PostMedia[]) => {
    onProblem(null);
    try {
      const files = filesOf(await withVideoFiles(db, media));
      const gone = await downloadFiles(files, { ask: askX, copyOf: (file) => savedCopy(db, file), start: startDownload });
      if (gone > 0) onProblem(NOTHING_LEFT);
    } catch (error) {
      console.error('Bookd could not download a file.', error);
      onProblem(DOWNLOAD_PROBLEM);
    }
  };
  const extraName = (proposal: Proposal, word: string) => proposal.extras?.find((extra) => extra.word === word)?.name ?? word;
  const add = (bookmarkIds: string[], tagId: string) => changeTags('add', bookmarkIds, [tagId], () => addTag(db, bookmarkIds, tagId));
  return {
    newTag: (name, onTag) =>
      save(
        ensureTag(db, name).then((tag) => {
          if (tag) onTag?.(tag.id);
        }),
      ),
    renameTag: (id, name) =>
      save(
        renameTag(db, id, name).then((result) => {
          if (result === 'taken') onProblem(NAME_TAKEN);
        }),
      ),
    addTag: add,
    removeTag: (bookmarkIds, tagId) => changeTags('remove', bookmarkIds, [tagId], () => removeTag(db, bookmarkIds, tagId)),
    moveTo: (bookmarkIds, tagId, fromTagId) => {
      const from = fromTagId ?? openTagId;
      if (from === null) add(bookmarkIds, tagId);
      else changeTags('move', bookmarkIds, [tagId, from], () => moveToTag(db, bookmarkIds, from, tagId));
    },
    setNote: (bookmarkId, note) => save(setNote(db, bookmarkId, note)),
    renameProposal: (id, name, word) => save(renameProposal(db, id, name, word).then(() => undefined)),
    acceptProposal: (id) => answer(acceptProposal(db, id)),
    dropProposal: (id) => answer(dropProposal(db, id)),
    dropProposalTag: (id, word) =>
      changeProposal(dropProposalTag(db, id, word), (before) => UNDO_PROPOSAL_TEXT.leaveOut(extraName(before, word))),
    takeOffProposalTag: (id, word, bookmarkId) =>
      changeProposal(takeOffProposalTag(db, id, word, bookmarkId), (before) => UNDO_PROPOSAL_TEXT.takeOff(extraName(before, word))),
    leaveProposal: (id, bookmarkId) =>
      changeProposal(leaveProposal(db, id, bookmarkId), (before) => UNDO_PROPOSAL_TEXT.takeOut(before.name)),
    download,
    ask,
  };
}
