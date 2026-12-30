import type { Folder } from './save-files';

type PickFolder = (options: { id: string; mode: 'readwrite'; startIn: 'downloads' }) => Promise<FileSystemDirectoryHandle>;

const isNotFound = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError';

export function folderOf(handle: FileSystemDirectoryHandle): Folder {
  return {
    name: handle.name,
    async has(name) {
      try {
        // A browser that closed during a write leaves an empty file.
        return (await (await handle.getFileHandle(name)).getFile()).size > 0;
      } catch (error) {
        if (isNotFound(error)) return false;
        throw error;
      }
    },
    async write(name, content, stop) {
      const file = await handle.getFileHandle(name, { create: true });
      try {
        const body = content instanceof Blob ? content.stream() : content;
        await body.pipeTo(await file.createWritable(), { signal: stop });
      } catch (error) {
        await handle.removeEntry(name).catch(() => {});
        throw error;
      }
    },
  };
}

// null: the user chose none. Chrome opens its window only for a click.
export async function pickFolder(): Promise<Folder | null> {
  const { showDirectoryPicker } = window as unknown as { showDirectoryPicker: PickFolder };
  try {
    return folderOf(await showDirectoryPicker({ id: 'bookd-media', mode: 'readwrite', startIn: 'downloads' }));
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}
