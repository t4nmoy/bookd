import { browser } from 'wxt/browser';
import type { ToOffscreen } from '@/lib/indexer/messages';

export const OFFSCREEN_PATH = '/offscreen.html';
export const TELL_TRIES = 5;
const TELL_WAIT_MS = 200;

export interface OffscreenDeps {
  exists(): Promise<boolean>;
  create(): Promise<void>;
  // The answer of the offscreen document, or undefined when nothing answered.
  tell(message: ToOffscreen): Promise<unknown>;
  sleep(ms: number): Promise<void>;
}

// The function that it returns opens the offscreen document when it is not open, and tells it the library.
// It gives false when the document did not answer. It never throws.
export function createIndexWaker(deps: OffscreenDeps): (userId: string) => Promise<boolean> {
  async function wake(userId: string): Promise<boolean> {
    try {
      if (!(await deps.exists())) await deps.create();
    } catch (error) {
      // Chrome allows one offscreen document. This message means that it is open.
      if (!String(error).includes('single offscreen document')) console.error('Bookd could not open its offscreen document.', error);
    }
    for (let tries = 0; tries < TELL_TRIES; tries += 1) {
      if (tries > 0) await deps.sleep(TELL_WAIT_MS);
      const answer = await deps.tell({ to: 'offscreen', type: 'library', userId }).catch(() => undefined);
      if ((answer as { ok?: boolean } | undefined)?.ok === true) return true;
    }
    return false;
  }

  // One call at a time: two calls at once would both find no document.
  let last: Promise<boolean> = Promise.resolve(false);
  return (userId) => {
    last = last.then(() => wake(userId));
    return last;
  };
}

export function chromeOffscreenDeps(): OffscreenDeps {
  return {
    exists: async () => (await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0,
    create: () =>
      browser.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons: ['WORKERS'],
        justification: 'Runs the text model that makes bookmarks searchable by meaning.',
      }),
    tell: (message) => browser.runtime.sendMessage(message),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
