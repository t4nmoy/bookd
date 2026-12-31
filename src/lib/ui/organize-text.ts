import { type ListView, isTagView, tagOfView, tagsOfView } from '@/lib/db/list';
import { sameName } from '@/lib/db/tags';
import type { OrganizeAnswer, SplitAnswer } from '@/lib/indexer/messages';
import type { Tag } from '@/lib/model';
import { TAG_LIMITS } from '@/lib/tags/limits';
import { counted } from './format';
import type { SearchIn } from './settings';

export const NAME_TAKEN = 'Another tag has this name. To join the two tags, use "Merge into another tag".';
export const TAG_EXISTS = 'You have a tag with this name.';
export const SAVE_PROBLEM = 'Bookd could not save this change.';

const number = (count: number) => count.toLocaleString('en');

export function countText(count: number, searching: boolean): string {
  const word = searching ? 'result' : 'bookmark';
  return counted(count, word, `${word}s`);
}

// A tag that is gone has no list of its own: the page shows all bookmarks then.
function listNames(view: ListView, tags: Tag[]): string[] {
  if (view === 'untagged') return ['Untagged'];
  if (view === 'notes') return ['With notes'];
  if (view === 'gone') return ['No longer on X'];
  const shown = tagsOfView(view, tags);
  return shown.length === 0 ? ['All bookmarks'] : shown.map(({ name }) => name);
}

export const listTitle = (view: ListView, tags: Tag[]) => listNames(view, tags).join(', ');

export const inWords = new Intl.ListFormat('en');

// For a sentence: "Bread" and "Pasta".
const quoted = (names: string[]) => inWords.format(names.map((name) => `"${name}"`));

export const listsInWords = (view: ListView, tags: Tag[]) => quoted(listNames(view, tags));

// For a list with no search.
export function emptyListText(view: ListView): string {
  if (view === 'untagged') return 'Every bookmark has a tag.';
  if (view === 'notes') return 'No bookmark has a note yet. Open a bookmark and write in "Your note".';
  if (tagOfView(view) !== null) return 'No bookmark has this tag yet. Open a bookmark and choose "Tag", or drag a bookmark onto the tag.';
  if (isTagView(view)) return 'No bookmark has any of these tags yet.';
  return 'No bookmarks yet. Bookmark a post on X and it shows up here.';
}

// byMeaning: a search by meaning gave an answer, that of the texts or that of the pictures.
export function emptySearchText({ postWords, pictureText, meaning }: SearchIn, byMeaning: boolean): string {
  if (byMeaning) return 'No bookmark matches this search.';
  if (postWords) return 'No bookmark has these words.';
  if (pictureText) return 'No picture has these words.';
  return `${meaning ? 'Search by meaning' : '"What pictures show"'} has no answer yet.`;
}

// The ways of search that are off, by name.
export const offText = (names: string[]) => `${quoted(names)} ${names.length === 1 ? 'is' : 'are'} off.`;

export function deleteTagLines(count: number): string[] {
  if (count === 0) return ['No bookmark has this tag.'];
  if (count === 1) return ['1 bookmark has this tag. It stays in your library.'];
  return [`${number(count)} bookmarks have this tag. They stay in your library.`];
}

export function removeTitle(total: number): string {
  return total === 1 ? 'Remove this bookmark from your library?' : `Remove ${number(total)} bookmarks from your library?`;
}

// gone: how many of the bookmarks are no longer on X. A sync cannot bring those back.
export function removeLines({ total, gone }: { total: number; gone: number }): string[] {
  if (total === 1) {
    return [
      'Bookd deletes its copy, with the tags and your note. Nothing changes on X.',
      gone === 1
        ? 'This post is no longer on X. Bookd cannot load it again.'
        : 'While the post is bookmarked on X, a later sync brings it back as a new bookmark.',
    ];
  }
  const lines = ['Bookd deletes its copies, with their tags and your notes. Nothing changes on X.'];
  if (gone < total) lines.push('A post that is still bookmarked on X comes back at a later sync, as a new bookmark.');
  if (gone === total) lines.push('They are no longer on X. Bookd cannot load them again.');
  else if (gone === 1) lines.push('1 of them is no longer on X. Bookd cannot load it again.');
  else if (gone > 1) lines.push(`${number(gone)} of them are no longer on X. Bookd cannot load those again.`);
  return lines;
}

export function proposalsText(count: number): string {
  return count === 1 ? '1 suggestion' : `${number(count)} suggestions`;
}

// outside: the untagged bookmarks that are in no proposal.
export function outsideText(outside: number): string {
  if (outside === 0) return 'Every untagged bookmark is in one of these groups.';
  if (outside === 1) return '1 untagged bookmark is in none of these groups.';
  return `${number(outside)} untagged bookmarks are in none of these groups.`;
}

export function acceptAllTitle(count: number): string {
  return count === 1 ? 'Accept the suggestion?' : `Accept all ${number(count)} suggestions?`;
}

export const ACCEPT_ALL_LINES = [
  'Bookd makes the tags of each group and puts them on its bookmarks.',
  'You can rename, merge or delete a tag later.',
];

// While Bookd works on a request for tags.
export const WORKING_TEXT = {
  propose: 'Bookd looks for groups in your untagged bookmarks…',
  tag: 'Bookd looks for bookmarks that fit your tags…',
};

// What a run did. null: nothing to say, because the proposals open.
export function organizeNotice(kind: 'propose' | 'tag', answer: OrganizeAnswer | null): string | null {
  if (answer === null) return 'Bookd could not do this now. Try again in a moment.';
  if (answer.few === 'library') return `Bookd needs ${number(TAG_LIMITS.minLibrary)} bookmarks or more for this.`;
  if (answer.few === 'unread') return 'Bookd has not read enough of your bookmarks yet. Try again when it has read them.';
  if (kind === 'propose') return answer.count > 0 ? null : 'Bookd found no new group of bookmarks that belong together.';
  if (answer.count === 0) return 'No untagged bookmark is close enough to one of your tags.';
  return answer.count === 1 ? '1 bookmark got a tag.' : `${number(answer.count)} bookmarks got a tag.`;
}

// What the line with "Undo" says.
export const UNDO_TEXT = {
  add: (name: string, count: number) => (count === 1 ? `"${name}" added` : `"${name}" added to ${number(count)} bookmarks`),
  remove: (name: string, count: number) => (count === 1 ? `"${name}" taken off` : `"${name}" taken off ${number(count)} bookmarks`),
  move: (name: string, count: number) => (count === 1 ? `Moved to "${name}"` : `${number(count)} bookmarks moved to "${name}"`),
};

// The same for a change of a suggested tag.
export const UNDO_PROPOSAL_TEXT = {
  takeOut: (name: string) => `Taken out of "${name}"`,
  takeOff: (name: string) => `"${name}" taken off`,
  leaveOut: (name: string) => `"${name}" left out`,
};

// The hint on the number of a further tag of a proposal.
export function saidByText(count: number, word: string): string {
  return `${countText(count, false)} of this group ${count === 1 ? 'says' : 'say'} "${word}"`;
}

// true when a split changes something: a main tag with another name, or a further tag.
export function canSplit(tagName: string, answer: SplitAnswer | null | undefined): answer is SplitAnswer {
  return !!answer && answer.main !== null && (answer.extras.length > 0 || !sameName(answer.main.name, tagName));
}

// What the dialog of a split says. answer: undefined while Bookd looks, null when it has no answer. existing: the names of the other tags.
export function splitLines(tagName: string, answer: SplitAnswer | null | undefined, existing: string[]): string[] {
  if (answer === undefined) return ['Bookd looks at the bookmarks of this tag…'];
  if (answer === null) return ['Bookd could not do this now. Try again in a moment.'];
  if (answer.main === null)
    return [answer.count === 0 ? 'No bookmark has this tag.' : 'Bookd found no word that the bookmarks of this tag share.'];
  if (!canSplit(tagName, answer)) return ['Bookd found no shorter tag for these bookmarks.'];
  const one = answer.count === 1;
  const keeps = sameName(answer.main.name, tagName);
  const all = one ? 'the bookmark' : `all ${number(answer.count)} bookmarks`;
  const lines = [keeps ? `"${tagName}" stays on ${all} of this tag.` : `"${answer.main.name}" goes on ${all} of this tag.`];
  for (const extra of answer.extras) {
    const some = extra.bookmarkIds.length;
    lines.push(`"${extra.name}" goes only on the ${number(some)} ${some === 1 ? 'bookmark that says' : 'bookmarks that say'} it.`);
  }
  const made = [...(keeps ? [] : [answer.main.name]), ...answer.extras.map((extra) => extra.name)];
  const joined = made.flatMap((name) => existing.filter((other) => sameName(other, name))).map((name) => `"${name}"`);
  const join = one ? 'the bookmark joins' : 'the bookmarks join';
  if (joined.length === 1) lines.push(`You have the tag ${joined[0]} already: ${join} it.`);
  if (joined.length > 1) lines.push(`You have the tags ${joined.slice(0, -1).join(', ')} and ${joined.at(-1)} already: ${join} them.`);
  if (!keeps) lines.push(`Then Bookd deletes "${tagName}".`);
  return lines;
}
