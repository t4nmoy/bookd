import type { Ask } from '@/lib/images/fetch-picture';
import { type CopyOf, type MediaFile, contentOf } from './media-files';

// Chrome reads the file from this page some time after the call.
const KEEP_MS = 60_000;

// Chrome's own downloads. The name can have a folder in it.
export type StartDownload = (address: string, name: string) => Promise<unknown>;

export async function saveBlob(content: Blob, name: string, start: StartDownload): Promise<void> {
  const address = URL.createObjectURL(content);
  setTimeout(() => URL.revokeObjectURL(address), KEEP_MS);
  await start(address, name);
}

export interface DownloadDeps {
  ask: Ask;
  copyOf: CopyOf;
  start: StartDownload;
}

// Saves files in the folder "Bookd" of the user's downloads, and gives the number of files that nobody has any more.
export async function downloadFiles(files: MediaFile[], { ask, copyOf, start }: DownloadDeps): Promise<number> {
  let gone = 0;
  for (const file of files) {
    // Chrome loads a video by itself: it can be larger than the memory.
    if (file.kind === 'video/') {
      await start(file.addresses[0]!, `Bookd/${file.name}`);
      continue;
    }
    const content = await contentOf(file, ask, copyOf, new AbortController().signal);
    if (content === null) {
      gone += 1;
      continue;
    }
    await saveBlob(content.from === 'copy' ? content.copy : await content.answer.blob(), `Bookd/${content.name}`, start);
  }
  return gone;
}
