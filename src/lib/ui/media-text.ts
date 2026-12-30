import { type SaveCounts, type SaveEnd, filesDone } from '@/lib/media/save-files';
import type { MediaKind } from './use-list-media';

const number = (count: number) => count.toLocaleString('en');

export const NO_MEDIA_TEXT: Record<MediaKind, string> = {
  all: 'No bookmark here has a picture or a video.',
  pictures: 'No bookmark here has a picture.',
  videos: 'No bookmark here has a video.',
};

export const DOWNLOAD_PROBLEM = 'X did not give the file. Try again later.';
export const NOTHING_LEFT = 'X no longer has this file, and Bookd has no copy of it.';
export const FOLDER_PROBLEM = 'Chrome could not open this folder. Choose another one.';

export function countFiles(count: number, one: string, several: string): string {
  return `${number(count)} ${count === 1 ? one : several}`;
}

// Bookd knows a size only from the pixels of a picture, or from the length of a video.
export function sizeText(bytes: number): string {
  if (bytes < 1e6) return 'less than 1 MB';
  const [amount, unit] = bytes < 1e9 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB'];
  return `about ${number(Number(amount.toPrecision(2)))} ${unit}`;
}

// end: null while the files come.
export function saveText(folder: string, counts: SaveCounts, end: SaveEnd | null): string {
  const { total, saved, there, copies, gone, failed } = counts;
  if (end === null) return `Downloading into "${folder}": ${number(filesDone(counts))} of ${number(total)}. Keep this page open.`;
  const have = saved + there;
  const more = [
    copies > 0 && `X no longer has ${number(copies)} of them: those are small copies.`,
    gone > 0 && `${countFiles(gone, 'file is', 'files are')} no longer on X, and Bookd has no copy.`,
    failed > 0 && `X did not give ${countFiles(failed, 'file', 'files')}.`,
  ];
  const again = 'Download into the same folder again to get the rest.';
  const first: Record<SaveEnd, string> = {
    done: have === total ? `${countFiles(have, 'file is', 'files are')} in "${folder}".` : `${number(have)} of ${number(total)} files are in "${folder}".`,
    stopped: `Stopped: ${number(have)} of ${number(total)} files are in "${folder}". ${again}`,
    'no-answer': `X gives no files at the moment: ${number(have)} of ${number(total)} are in "${folder}". ${again}`,
    folder: `Bookd could not write into "${folder}": the folder is gone, or the disk is full. ${number(have)} of ${number(total)} files are in it.`,
  };
  return [first[end], ...more].filter(Boolean).join(' ');
}
