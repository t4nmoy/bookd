import { type ReadWord, sureText } from './picture-text';

// The slowest of 300 real pictures took 4 seconds.
export const READ_LIMIT_MS = 60_000;

export interface OcrWorker {
  lines(picture: Blob): Promise<ReadWord[][]>;
  terminate(): void;
}

// The reader did not start, so the fault is not in a picture.
export class NoReader extends Error {}

export interface TextReader {
  // The words in the picture, one line for each line of the picture. '' for a picture with none.
  read(picture: Blob): Promise<string>;
  // Frees the memory. The next read starts a new worker.
  stop(): void;
}

export function createTextReader(start: () => Promise<OcrWorker>): TextReader {
  let worker: Promise<OcrWorker> | null = null;

  function stop(): void {
    const old = worker;
    worker = null;
    old?.then((one) => one.terminate()).catch(() => undefined);
  }

  return {
    async read(picture) {
      worker ??= start().catch((error: unknown) => {
        throw new NoReader(String(error));
      });
      let limit: ReturnType<typeof setTimeout> | undefined;
      try {
        const late = new Promise<never>((_, reject) => {
          limit = setTimeout(() => reject(new Error('The picture took too long to read.')), READ_LIMIT_MS);
        });
        return sureText(await Promise.race([worker.then((one) => one.lines(picture)), late]));
      } catch (error) {
        stop();
        throw error;
      } finally {
        clearTimeout(limit);
      }
    },
    stop,
  };
}
