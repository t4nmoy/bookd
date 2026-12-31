// 'auto' is the dashboard that opens. 'resume' is the Sync button: it also continues a full sync that did not finish.
export type SyncRequest = 'auto' | 'resume' | 'quick' | 'full';

// 'x' is an X page that the user looks at. 'dashboard' is an open dashboard that the user comes back to.
export type CheckFrom = 'x' | 'dashboard';

// 'sync/ping' asks for nothing. It starts a service worker that was stopped, and the worker then clears a stale status.
// 'index/ensure' opens the offscreen document for this library. Its answer is true when the document is open.
export type ToBackground =
  | { type: 'sync/request'; kind: SyncRequest }
  | { type: 'sync/check'; from: CheckFrom }
  | { type: 'sync/stop' }
  | { type: 'sync/ping' }
  | { type: 'index/ensure'; userId: string };

// 'x/endpoint' reads the endpoint from the HTML of X's bookmarks page. Its answer is null when the page does not show one.
export type ToXTab =
  | { type: 'x/ping' }
  | { type: 'x/account' }
  | { type: 'x/endpoint' }
  | { type: 'x/fetch-page'; url: string; bearer: string };
