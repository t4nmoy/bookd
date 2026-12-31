import path from 'node:path';
import { type BrowserContext, type Page, test as base, chromium } from '@playwright/test';
import { makeCert, makeTmpDir, removeDir } from './fake-x/cert';
import { type FakeX, type RunningFakeX, startFakeX } from './fake-x/server';

declare const chrome: any;

// `npm run e2e` builds here, not in .output/: a Chrome that has loaded .output/chrome-mv3 keeps its files.
export const EXTENSION_DIR = path.resolve(import.meta.dirname, '../.cache/e2e-build/chrome-mv3');
export const LIBRARY_NAME = 'bookd-4242424242';
// BOOKD_REAL_MODEL_HOST=1 lets the browser load the model from the real Hugging Face: a check by hand, not for a normal run.
const REAL_MODEL_HOST =
  process.env.BOOKD_REAL_MODEL_HOST === '1' ? ', EXCLUDE huggingface.co, EXCLUDE *.huggingface.co, EXCLUDE *.hf.co' : '';

interface Fixtures {
  // false: Bookd starts with its welcome page, as for a new user.
  agreed: boolean;
  // true: Chrome works as with a screen reader, and warns when the page hides the part that has the focus.
  screenReader: boolean;
  fakeX: FakeX;
  context: BrowserContext;
  extensionId: string;
  // Opens the dashboard in the context's first page, or in a new page when that one is closed.
  openDashboard(): Promise<Page>;
  openFakeX(): Promise<Page>;
  // Everything the extension keeps: chrome.storage.local, chrome.storage.session and every store of the library, as JSON.
  dump(page: Page): Promise<{ local: string; session: string; library: string }>;
  // The IDs of the bookmarks that have vectors, read in the service worker, so no dashboard has to be open.
  vectorIds(): Promise<string[]>;
}

export const test = base.extend<Fixtures>({
  agreed: [true, { option: true }],
  screenReader: [false, { option: true }],

  fakeX: async ({}, use) => {
    const cert = makeCert();
    const fakeX = await startFakeX(cert.dir);
    await use(fakeX);
    await fakeX.close();
    cert.remove();
  },

  context: async ({ fakeX, agreed, screenReader }, use) => {
    const profile = makeTmpDir('profile-');
    const context = await chromium.launchPersistentContext(profile, {
      // The tests need Playwright's own Chromium (npm run e2e:browser), not the Chrome of this machine.
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        // Every host name goes to the stand-in. So a request for a host that the extension must not ask is seen there.
        `--host-resolver-rules=MAP * 127.0.0.1:${(fakeX as RunningFakeX).port}${REAL_MODEL_HOST}`,
        '--ignore-certificate-errors',
        ...(screenReader ? ['--force-renderer-accessibility'] : []),
      ],
    });
    if (context.serviceWorkers().length === 0) await context.waitForEvent('serviceworker', { timeout: 15_000 });
    // Without this wait the extension does not see the first requests of a test.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (agreed) await context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ agreed: true }));
    await use(context);
    await context.close();
    removeDir(profile);
  },

  extensionId: async ({ context }, use) => {
    await use(new URL(context.serviceWorkers()[0]!.url()).host);
  },

  openDashboard: async ({ context, extensionId }, use) => {
    const first = context.pages()[0]!;
    await use(async () => {
      const page = first.isClosed() ? await context.newPage() : first;
      await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
      return page;
    });
  },

  openFakeX: async ({ context }, use) => {
    await use(async () => {
      const page = await context.newPage();
      await page.goto('https://x.com/i/bookmarks');
      return page;
    });
  },

  vectorIds: async ({ context }, use) => {
    await use(() =>
      context.serviceWorkers()[0]!.evaluate(async (libraryName) => {
        // Opening a database that is not there would make an empty one, and the extension could not make its own after that.
        if (!(await indexedDB.databases()).some((database) => database.name === libraryName)) return [];
        const request = <T>(req: IDBRequest<T>) =>
          new Promise<T>((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
        const db = await request(indexedDB.open(libraryName));
        try {
          if (!db.objectStoreNames.contains('vectors')) return [];
          const keys = await request(db.transaction('vectors').objectStore('vectors').getAllKeys());
          return keys.map((key) => String((key as string[])[0]));
        } finally {
          db.close();
        }
      }, LIBRARY_NAME),
    );
  },

  dump: async ({}, use) => {
    await use((page) =>
      page.evaluate(async (libraryName) => {
        const request = <T>(req: IDBRequest<T>) =>
          new Promise<T>((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
        const db = await request(indexedDB.open(libraryName));
        const stores: Record<string, unknown[]> = {};
        for (const name of Array.from(db.objectStoreNames)) {
          stores[name] = await request(db.transaction(name).objectStore(name).getAll());
        }
        db.close();
        return {
          local: JSON.stringify(await chrome.storage.local.get(null)),
          session: JSON.stringify(await chrome.storage.session.get(null)),
          library: JSON.stringify(stores),
        };
      }, LIBRARY_NAME),
    );
  },
});

export { expect } from '@playwright/test';
