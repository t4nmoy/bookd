import { chromeDeps } from '@/lib/background/chrome-deps';
import { authorizationOf, rememberEndpoint } from '@/lib/background/endpoint';
import { createNewBookmarkWatcher } from '@/lib/background/new-bookmark';
import { chromeOffscreenDeps, createIndexWaker } from '@/lib/background/offscreen';
import { openDashboard } from '@/lib/background/open-dashboard';
import { createSyncController } from '@/lib/background/sync-controller';
import { ifAgreed } from '@/lib/consent';
import type { SyncRequest, ToBackground } from '@/lib/sync/messages';
import { ADD_BOOKMARK_PATTERNS, GRAPHQL_PATTERN } from '@/lib/x/names';

export default defineBackground(() => {
  const wakeIndex = createIndexWaker(chromeOffscreenDeps());
  const controller = createSyncController(chromeDeps((userId) => void wakeIndex(userId)));
  const sync = (kind: SyncRequest, tabId?: number) => void ifAgreed(() => void controller.request(kind, tabId));
  const watcher = createNewBookmarkWatcher({
    onBurst: (tabId) => sync('quick', tabId),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });

  // 'extraHeaders' must stay out: it would add the cookie header to the list.
  browser.webRequest.onSendHeaders.addListener(
    (details) => void ifAgreed(() => void rememberEndpoint({ url: details.url, authorization: authorizationOf(details.requestHeaders) })),
    { urls: [GRAPHQL_PATTERN] },
    ['requestHeaders'],
  );
  // This one does not ask for the headers: the address is enough.
  browser.webRequest.onSendHeaders.addListener(({ url, method, tabId }) => watcher.onRequest({ url, method, tabId }), { urls: ADD_BOOKMARK_PATTERNS });

  browser.runtime.onMessage.addListener((message: ToBackground, _sender, sendResponse) => {
    // A sync takes minutes, so the handler does not wait for it.
    if (message?.type === 'sync/request') sync(message.kind);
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
