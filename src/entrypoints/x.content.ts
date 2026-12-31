import type { ToXTab } from '@/lib/sync/messages';
import { askForCheck } from '@/lib/sync/to-background';
import { readAccount } from '@/lib/x/account';
import { fetchBookmarksPage } from '@/lib/x/fetch-page';
import { fetchPageEndpoint } from '@/lib/x/page-endpoint';

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main(ctx) {
    browser.runtime.onMessage.addListener((message: ToXTab, _sender, sendResponse) => {
      if (message.type === 'x/ping') {
        sendResponse({ ok: true });
      } else if (message.type === 'x/account') {
        sendResponse(readAccount(document.cookie, document));
      } else if (message.type === 'x/endpoint') {
        void fetchPageEndpoint().then(sendResponse);
        return true;
      } else if (message.type === 'x/fetch-page') {
        void fetchBookmarksPage(message).then(sendResponse);
        // The answer comes later, when the request to X has ended.
        return true;
      }
      return undefined;
    });
    // After the listener above, because the check asks this script.
    askForCheck('x');
    ctx.addEventListener(document, 'visibilitychange', () => askForCheck('x'));
  },
});
