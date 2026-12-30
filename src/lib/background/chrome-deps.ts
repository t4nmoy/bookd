import { browser } from 'wxt/browser';
import type { ToXTab } from '@/lib/sync/messages';
import { type ControllerDeps, KEEP_ALIVE_MS } from './sync-controller';
import { withTimeout } from './timeout';

const PING_TIMEOUT_MS = 3_000;
const ANSWER_TIMEOUT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Every question to a tab has a time limit, because a tab can stop answering.
async function ask<T>(tabId: number, message: ToXTab, timeoutMs: number): Promise<T | null> {
  const answer = await withTimeout<T | null | undefined>(browser.tabs.sendMessage(tabId, message), timeoutMs, null);
  return answer ?? null;
}

export function chromeDeps(wakeIndex: ControllerDeps['wakeIndex']): ControllerDeps {
  return {
    wakeIndex,
    tabs: {
      query: async () => {
        const tabs = await browser.tabs.query({ url: 'https://x.com/*' });
        return tabs.flatMap((tab) => (tab.id === undefined ? [] : [{ id: tab.id, active: tab.active }]));
      },
      ping: async (tabId) => (await ask<{ ok?: boolean }>(tabId, { type: 'x/ping' }, PING_TIMEOUT_MS))?.ok === true,
      create: async (url) => {
        const tab = await browser.tabs.create({ url, active: false });
        if (tab.id === undefined) throw new Error('Chrome opened a tab with no ID.');
        return tab.id;
      },
      remove: (tabId) => browser.tabs.remove(tabId),
      sleep,
    },
    ask: (tabId, message) => ask(tabId, message, ANSWER_TIMEOUT_MS),
    sleep,
    now: () => Date.now(),
    random: () => Math.random(),
    keepAlive: () => {
      // Keeps the service worker running while a sync waits.
      const timer = setInterval(() => void browser.runtime.getPlatformInfo(), KEEP_ALIVE_MS);
      return () => clearInterval(timer);
    },
  };
}
