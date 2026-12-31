import { vi } from 'vitest';
import type { TabDeps } from './tabs';

// Fake tabs for the tests of this folder: only the tabs in `answering` have a sync script that answers.
export function tabDeps(answering: number[], open: { id: number; active: boolean }[] = []) {
  const removed: number[] = [];
  let slept = 0;
  const deps: TabDeps = {
    query: async () => open,
    ping: async (id) => answering.includes(id),
    create: vi.fn(async () => 99),
    remove: async (id) => {
      removed.push(id);
    },
    sleep: async (ms) => {
      slept += ms;
    },
  };
  return { deps, removed, slept: () => slept };
}
