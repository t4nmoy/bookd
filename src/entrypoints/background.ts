import { createAutoCheck } from '@/lib/background/auto-check';
import { chromeDeps } from '@/lib/background/chrome-deps';
import { authorizationOf, rememberEndpoint } from '@/lib/background/endpoint';
import { createNewBookmarkWatcher } from '@/lib/background/new-bookmark';
import { chromeOffscreenDeps, createIndexWaker } from '@/lib/background/offscreen';
import { openDashboard } from '@/lib/background/open-dashboard';
import { createSyncController, lastSyncAt } from '@/lib/background/sync-controller';
import { findXTab } from '@/lib/background/tabs';
import { ifAgreed } from '@/lib/consent';
import type { SyncRequest, ToBackground } from '@/lib/sync/messages';
import { ADD_BOOKMARK_PATTERNS, BOOKMARKS_PATTERN } from '@/lib/x/names';

export default defineBackground(() => {
  const wakeIndex = createIndexWaker(chromeOffscreenDeps());
  const syncDeps = chromeDeps((userId) => void wakeIndex(userId));
  const controller = createSyncController(syncDeps);
  const sync = (kind: SyncRequest) => void ifAgreed(() => void controller.request(kind));
  const check = createAutoCheck({
    lastSyncAt,
    hasXTab: async () => (await findXTab(syncDeps.tabs)) !== null,
    sync: (opensTab, tabId) => controller.request('quick', tabId, { opensTab }),
    sleep: syncDeps.sleep,
    now: syncDeps.now,
    random: syncDeps.random,
  });
  const watcher = createNewBookmarkWatcher({
    sync: (tabId) => controller.request('quick', tabId),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    keepAlive: syncDeps.keepAlive,
  });

  // 'extraHeaders' must stay out: it would add the cookie header to the list.
  browser.webRequest.onSendHeaders.addListener(
    (details) => void ifAgreed(() => void rememberEndpoint({ url: details.url, authorization: authorizationOf(details.requestHeaders) })),
    { urls: [BOOKMARKS_PATTERN] },
    ['requestHeaders'],
  );
  // This one does not ask for the headers: the address and the status are enough.
  browser.webRequest.onCompleted.addListener((details) => void ifAgreed(() => watcher.onAnswer(details)), { urls: ADD_BOOKMARK_PATTERNS });

  browser.runtime.onMessage.addListener((message: ToBackground, sender, sendResponse) => {
    // A sync takes minutes, so the handler does not wait for it.
    if (message?.type === 'sync/request') sync(message.kind);
    else if (message?.type === 'sync/check') void ifAgreed(() => void check(message.from, sender.tab?.id));
    else if (message?.type === 'sync/stop') controller.stop();
    else if (message?.type === 'index/ensure') {
      void wakeIndex(message.userId).then(sendResponse);
      // The answer comes later, when the offscreen document is open.
      return true;
    }
    return undefined;
  });

  browser.action.onClicked.addListener(() => void openDashboard());
  void controller.onWorkerStart();
});
