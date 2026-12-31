import { expect, it } from 'vitest';
import type { CheckFrom } from '@/lib/sync/messages';
import { createAutoCheck } from './auto-check';

const MINUTE = 60_000;

// The syncs that one check starts, `minutes` after the last sync.
async function syncsOf(from: CheckFrom, minutes: number | null, xTabOpen = true) {
  const syncs: { opensTab: boolean; tabId: number | undefined; slept: number }[] = [];
  let slept = 0;
  const check = createAutoCheck({
    lastSyncAt: async () => (minutes === null ? null : 0),
    hasXTab: async () => xTabOpen,
    sync: async (opensTab, tabId) => {
      syncs.push({ opensTab, tabId, slept });
    },
    sleep: async (ms) => {
      slept += ms;
    },
    now: () => (minutes ?? 0) * MINUTE,
    random: () => 0,
  });
  await check(from, from === 'x' ? 5 : undefined);
  return syncs;
}

it('checks in the X page that opens, three hours after the last sync, and opens no other', async () => {
  expect(await syncsOf('x', 179)).toEqual([]);
  // X's page has just sent its own requests, so the check waits like between two pages.
  expect(await syncsOf('x', 180)).toEqual([{ opensTab: false, tabId: 5, slept: 600 }]);
});

it('checks ten minutes after the last sync when the user comes back to the dashboard', async () => {
  expect(await syncsOf('dashboard', 9)).toEqual([]);
  expect(await syncsOf('dashboard', 10)).toEqual([{ opensTab: true, tabId: undefined, slept: 0 }]);
});

it('waits an hour before the dashboard opens X for a check', async () => {
  expect(await syncsOf('dashboard', 59, false)).toEqual([]);
  expect(await syncsOf('dashboard', 60, false)).toEqual([{ opensTab: true, tabId: undefined, slept: 0 }]);
});

it('leaves the first load to the dashboard that opens', async () => {
  expect(await syncsOf('x', null)).toEqual([]);
  expect(await syncsOf('dashboard', null)).toEqual([]);
});
