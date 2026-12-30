import { type Ask, NoAnswer } from '@/lib/images/fetch-picture';
import { type CopyOf, type MediaFile, contentOf, copyName } from './media-files';

export const AT_ONCE = 4;
// After this many files in a row with no answer, X or the network is away.
const MOST_FAILS = 3;

export interface Folder {
  name: string;
  has(name: string): Promise<boolean>;
  // Leaves no half file. Throws a DOMException when the folder cannot take the file.
  write(name: string, content: Blob | ReadableStream<Uint8Array>, stop: AbortSignal): Promise<void>;
}

export interface SaveCounts {
  total: number;
  saved: number;
  // The folder had them before.
  there: number;
  // Those of the saved files that are small copies.
  copies: number;
  // X no longer has them, and Bookd has no copy.
  gone: number;
  // X did not give them.
  failed: number;
}

export type SaveEnd = 'done' | 'stopped' | 'no-answer' | 'folder';

export interface SaveDeps {
  ask: Ask;
  copyOf: CopyOf;
}

export const filesDone = ({ saved, there, gone, failed }: SaveCounts): number => saved + there + gone + failed;

export async function saveFiles(
  files: MediaFile[],
  folder: Folder,
  { ask, copyOf }: SaveDeps,
  stop: AbortSignal,
  onProgress: (counts: SaveCounts) => void,
): Promise<{ end: SaveEnd; counts: SaveCounts }> {
  let counts: SaveCounts = { total: files.length, saved: 0, there: 0, copies: 0, gone: 0, failed: 0 };
  let end: SaveEnd = 'done';
  let next = 0;
  let fails = 0;
  // Ends the files that are on their way too.
  const halt = new AbortController();
  const signal = AbortSignal.any([stop, halt.signal]);
  const finish = (why: SaveEnd) => {
    if (end !== 'done') return;
    end = why;
    halt.abort();
  };
  const count = (...kinds: (keyof SaveCounts)[]) => {
    counts = { ...counts };
    for (const kind of kinds) counts[kind] += 1;
    onProgress(counts);
  };

  const saveOne = async (file: MediaFile) => {
    if ((await folder.has(file.name)) || (await folder.has(copyName(file)))) return count('there');
    const content = await contentOf(file, ask, copyOf, signal);
    signal.throwIfAborted();
    fails = 0;
    if (content === null) return count('gone');
    if (content.from === 'copy') {
      await folder.write(content.name, content.copy, signal);
      return count('saved', 'copies');
    }
    await folder.write(content.name, content.answer.body ?? (await content.answer.blob()), signal);
    return count('saved');
  };

  const work = async () => {
    while (!signal.aborted && next < files.length) {
      const file = files[next++]!;
      try {
        await saveOne(file);
      } catch (error) {
        if (signal.aborted) break;
        if (error instanceof DOMException) {
          console.error('Bookd could not write into the folder.', error);
          finish('folder');
          break;
        }
        count('failed');
        fails = error instanceof NoAnswer && error.refused ? 0 : fails + 1;
        if (fails >= MOST_FAILS) finish('no-answer');
      }
    }
    if (stop.aborted) finish('stopped');
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { end, counts };
}
