import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Without this, a component of one test is still on the page in the next test.
afterEach(() => cleanup());

// A browser marks the promise of a canceled animation as handled. happy-dom does not, and the test run counts it as an error.
const animate = Element.prototype.animate;
Element.prototype.animate = function (...args: Parameters<typeof animate>) {
  const animation = animate.apply(this, args);
  animation.finished.catch(() => {});
  return animation;
};

// happy-dom has no cache for files.
const cached = new Map<string, Response>();
const cache = {
  match: async (address: string) => cached.get(address),
  put: async (address: string, file: Response) => void cached.set(address, file),
};
globalThis.caches = { open: async () => cache } as unknown as CacheStorage;
afterEach(() => cached.clear());
