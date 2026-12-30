import { browser } from 'wxt/browser';
import { openLibrary } from '@/lib/db/library';
import { createEmbedder } from '@/lib/embed/embedder';
import { threadsFor } from '@/lib/embed/model';
import { createPictureEmbedder } from '@/lib/embed/picture-embedder';
import { workerClient } from '@/lib/embed/rpc';
import { fetchPicture } from '@/lib/images/fetch-picture';
import { startOcrWorker } from '@/lib/images/ocr-worker';
import { smallCopy } from '@/lib/images/small-copy';
import { createTextReader } from '@/lib/images/text-reader';
import { createIndexer } from '@/lib/indexer/indexer';
import { type FromDashboard, INDEX_PORT, type ToOffscreen } from '@/lib/indexer/messages';

const startWorker = () =>
  workerClient(new Worker(new URL('../../lib/embed/model-worker.ts', import.meta.url), { type: 'module', name: 'bookd-model' }));

const startPictureWorker = () =>
  workerClient(new Worker(new URL('../../lib/embed/picture-worker.ts', import.meta.url), { type: 'module', name: 'bookd-picture-model' }));
const threads = threadsFor(navigator.hardwareConcurrency, crossOriginIsolated);

// A message to this page itself: the next piece of a long job runs after the work that waits, such as a search.
const turn = new MessageChannel();
const waitingForATurn: (() => void)[] = [];
turn.port1.onmessage = () => waitingForATurn.shift()?.();
const pause = () =>
  new Promise<void>((resolve) => {
    waitingForATurn.push(resolve);
    turn.port2.postMessage(null);
  });

const indexer = createIndexer({
  embedder: createEmbedder(startWorker, threads),
  sight: createPictureEmbedder(startPictureWorker, threads),
  pictures: { get: (url) => fetchPicture(url), copy: smallCopy, reader: createTextReader(startOcrWorker) },
  open: openLibrary,
  close: () => window.close(),
  setTimer: (run, ms) => setTimeout(run, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pause,
});

browser.runtime.onMessage.addListener((message: ToOffscreen | undefined, _sender, sendResponse) => {
  // An answer here to a message for another page would take the place of that page's answer.
  if (message?.to !== 'offscreen') return undefined;
  sendResponse({ ok: true });
  void indexer.useLibrary(message.userId);
  return undefined;
});

browser.runtime.onConnect.addListener((port) => {
  if (port.name !== INDEX_PORT) return;
  const link = indexer.connect((message) => {
    try {
      port.postMessage(message);
    } catch {
      // The dashboard went away between the work and its answer.
    }
  });
  port.onMessage.addListener((message: FromDashboard) => link.receive(message));
  port.onDisconnect.addListener(() => link.disconnect());
});

window.addEventListener('online', () => indexer.retry());
