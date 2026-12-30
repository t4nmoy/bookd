import { afterEach, expect, it, vi } from 'vitest';
import { withTimeout } from './timeout';

afterEach(() => vi.useRealTimers());

it('gives the answer that arrives in time', async () => {
  expect(await withTimeout(Promise.resolve('answer'), 1000, 'late')).toBe('answer');
});

it('gives the fallback when the answer is late, or when asking fails', async () => {
  vi.useFakeTimers();
  const late = withTimeout(new Promise<string>(() => {}), 1000, 'late');
  await vi.advanceTimersByTimeAsync(1000);
  expect(await late).toBe('late');
  expect(await withTimeout(Promise.reject(new Error('no receiver')), 1000, 'late')).toBe('late');
});
