import type { ImportCounts } from '@/lib/backup/import-library';
import type { FileProblem, LibraryFile } from '@/lib/backup/library-file';
import type { Account } from '@/lib/model';
import { counted } from './format';
import { inWords } from './organize-text';

export const EXPORT_PROBLEM = 'Chrome did not save the file. Choose "Export library" to try again.';
export const IMPORT_PROBLEM = 'Bookd could not import the file. Nothing in your library changed.';

export const CHOOSE_LINES = ['Choose a file that "Export library" made. Bookd shows you what is new in it before anything changes.'];

export const FILE_PROBLEMS: Record<FileProblem, string> = {
  unreadable: 'This file is not from Bookd, or it is damaged. Nothing changed.',
  newer: 'A newer version of Bookd made this file. Update Bookd, and then import the file.',
};

const longDate = (time: number) => new Date(time).toLocaleDateString('en', { dateStyle: 'long' });

type Amounts = Pick<ImportCounts, 'bookmarks' | 'tags' | 'notes'>;

const amountTexts = ({ bookmarks, tags, notes }: Amounts): [number, string][] => [
  [bookmarks, counted(bookmarks, 'bookmark', 'bookmarks')],
  [tags, counted(tags, 'tag', 'tags')],
  [notes, counted(notes, 'note', 'notes')],
];

// null: nothing of it.
function newInWords(amounts: Amounts): string | null {
  const texts = amountTexts(amounts).flatMap(([count, text]) => (count > 0 ? [text] : []));
  return texts.length > 0 ? inWords.format(texts) : null;
}

// last: when the last export was. null: never.
export function exportLines(amounts: Amounts, last: number | null): string[] {
  return [
    `${inWords.format(amountTexts(amounts).map(([, text]) => text))}.`,
    `Last export: ${last === null ? 'never' : longDate(last)}.`,
    'The file is not encrypted. Anyone who opens it can read your bookmarks and notes.',
  ];
}

export function importLines({ account, savedAt }: Pick<LibraryFile, 'account' | 'savedAt'>, counts: ImportCounts, own: Account): string[] {
  const fresh = newInWords(counts);
  const lines = [`From @${account.handle}, ${longDate(savedAt)}.`];
  if (account.userId !== own.userId) {
    lines.push(
      `This library is for @${own.handle}. X does not list the bookmarks of @${account.handle} there, so the next "Sync everything" moves them to "No longer on X".`,
    );
  }
  if (fresh === null && counts.retagged === 0) return [...lines, 'Your library has everything that is in this file.'];
  if (fresh !== null) lines.push(`New here: ${fresh}.`);
  if (counts.retagged > 0) lines.push(`${counted(counts.retagged, 'of your bookmarks gets', 'of your bookmarks get')} tags from the file.`);
  return [...lines, 'Nothing in your library is deleted.'];
}

export function doneLines(counts: ImportCounts): string[] {
  const fresh = newInWords(counts);
  return [
    ...(fresh === null ? [] : [`Added ${fresh}.`]),
    ...(counts.retagged > 0 ? [`${counted(counts.retagged, 'of your bookmarks', 'of your bookmarks')} got tags from the file.`] : []),
    ...(counts.bookmarks > 0
      ? ['You can search the new bookmarks by their words now. Search by meaning finds them after Bookd has read them.']
      : []),
  ];
}
