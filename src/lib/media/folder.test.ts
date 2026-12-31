import { expect, it, vi } from 'vitest';
import { folderOf } from './folder';

// A folder in memory: a file has its text, or '' before its first write ends.
function fakeHandle(files: Map<string, string>, close = () => {}) {
  const handle = {
    name: 'Media',
    getFileHandle: async (name: string, { create = false } = {}) => {
      if (!files.has(name) && !create) throw new DOMException('', 'NotFoundError');
      files.set(name, files.get(name) ?? '');
      return {
        getFile: async () => new Blob([files.get(name)!]),
        createWritable: async () => {
          let text = '';
          return new WritableStream<Uint8Array>({
            write: (piece) => void (text += new TextDecoder().decode(piece)),
            close: () => {
              close();
              files.set(name, text);
            },
          });
        },
      };
    },
    removeEntry: vi.fn(async (name: string) => void files.delete(name)),
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

const stop = new AbortController().signal;

it('writes a file and knows which files it has', async () => {
  const files = new Map([['empty.jpg', '']]);
  const folder = folderOf(fakeHandle(files));
  await folder.write('a.jpg', new Blob(['data']), stop);
  expect(files.get('a.jpg')).toBe('data');
  expect(await Promise.all(['a.jpg', 'b.jpg', 'empty.jpg'].map((name) => folder.has(name)))).toEqual([true, false, false]);
});

it('leaves no half file', async () => {
  const files = new Map<string, string>();
  const full = folderOf(
    fakeHandle(files, () => {
      throw new DOMException('', 'QuotaExceededError');
    }),
  );
  await expect(full.write('a.jpg', new Blob(['data']), stop)).rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(files.size).toBe(0);
  await expect(folderOf(fakeHandle(files)).write('b.jpg', new Blob(['data']), AbortSignal.abort())).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(files.size).toBe(0);
});
