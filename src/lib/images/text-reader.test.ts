import { expect, it, vi } from 'vitest';
import { NoReader, READ_LIMIT_MS, type OcrWorker, createTextReader } from './text-reader';

const blob = new Blob(['x']);
const lines = [[{ text: 'Hello', confidence: 99 }]];
const worker = (over: Partial<OcrWorker> = {}): OcrWorker => ({ lines: vi.fn(async () => lines), terminate: vi.fn(), ...over });

it('starts one worker for many pictures, and a new one after stop', async () => {
  const start = vi.fn(async () => worker());
  const reader = createTextReader(start);
  expect(await reader.read(blob)).toBe('Hello');
  await reader.read(blob);
  expect(start).toHaveBeenCalledTimes(1);
  reader.stop();
  await reader.read(blob);
  expect(start).toHaveBeenCalledTimes(2);
});

it('starts a new worker after one that failed', async () => {
  const broken = worker({ lines: vi.fn(() => Promise.reject(new Error('out of memory'))) });
  const start = vi.fn<() => Promise<OcrWorker>>().mockResolvedValueOnce(broken).mockResolvedValueOnce(worker());
  const reader = createTextReader(start);
  await expect(reader.read(blob)).rejects.toThrow('out of memory');
  expect(broken.terminate).toHaveBeenCalled();
  expect(await reader.read(blob)).toBe('Hello');
});

it('gives up a picture that takes too long', async () => {
  vi.useFakeTimers();
  try {
    const stuck = worker({ lines: () => new Promise(() => {}) });
    const reading = createTextReader(async () => stuck).read(blob);
    const failed = expect(reading).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);
    await failed;
    expect(stuck.terminate).toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it('starts again after a start that failed', async () => {
  const start = vi.fn<() => Promise<OcrWorker>>().mockRejectedValueOnce(new Error('no file')).mockResolvedValueOnce(worker());
  const reader = createTextReader(start);
  await expect(reader.read(blob)).rejects.toBeInstanceOf(NoReader);
  expect(await reader.read(blob)).toBe('Hello');
});
