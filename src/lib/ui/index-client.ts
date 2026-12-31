import { browser } from 'wxt/browser';
import {
  type FromDashboard,
  INDEX_PORT,
  type IndexState,
  KNOWN_SINCE,
  type MeaningHit,
  type OrganizeAnswer,
  type SplitAnswer,
  type ToDashboard,
} from '@/lib/indexer/messages';
import type { ToBackground } from '@/lib/sync/messages';

export interface PortLike {
  postMessage(message: FromDashboard): void;
  onMessage(listener: (message: ToDashboard) => void): void;
  onDisconnect(listener: () => void): void;
  disconnect(): void;
}

export interface IndexClientDeps {
  // Asks the service worker to open the offscreen document. false when it could not.
  ensure(userId: string): Promise<boolean>;
  connect(): PortLike;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

// The waits before the next try to connect. The last one repeats.
export const RECONNECT_WAITS_MS = [1_000, 2_000, 5_000, 15_000];
// An answer takes well under a second. A search with no answer after this time ends, so that the page does not wait for ever.
export const SEARCH_WAIT_MS = 5_000;
// A run of proposals compares every untagged bookmark with every other one.
export const ORGANIZE_WAIT_MS = 120_000;

// null: this way of search has no answer now.
export interface MeaningAnswer {
  hits: MeaningHit[] | null;
  // By what the pictures show.
  pictures: MeaningHit[] | null;
}

export interface IndexClient {
  // null: no answer in time, or no connection.
  search(query: string): Promise<MeaningAnswer | null>;
  // Whether the user searches in what pictures show. An offscreen document that starts later hears it too.
  see(on: boolean): void;
  // onState gets the state now, each later state, and null when the connection is gone. Returns a stop function.
  watch(onState: (state: IndexState | null) => void): () => void;
  // The user removed these bookmarks from the library.
  forget(bookmarkIds: string[]): void;
  // Groups the untagged bookmarks and saves the groups as proposals. null: it could not be done now.
  propose(): Promise<OrganizeAnswer | null>;
  // "Tag the untagged". null: it could not be done now.
  tagUntagged(): Promise<OrganizeAnswer | null>;
  // The short tags that the bookmarks of a tag would get. Nothing is written. null: it could not be done now, or the offscreen document is of an older build.
  split(tagId: string): Promise<SplitAnswer | null>;
  close(): void;
}

export function chromeIndexDeps(): IndexClientDeps {
  return {
    ensure: (userId) => {
      const message: ToBackground = { type: 'index/ensure', userId };
      return browser.runtime.sendMessage(message).then(
        (opened) => opened === true,
        () => false,
      );
    },
    connect: () => {
      const port = browser.runtime.connect({ name: INDEX_PORT });
      return {
        postMessage: (message) => port.postMessage(message),
        onMessage: (listener) => port.onMessage.addListener(listener),
        onDisconnect: (listener) => port.onDisconnect.addListener(() => listener()),
        disconnect: () => port.disconnect(),
      };
    },
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
}

// The dashboard's way to the offscreen document. It connects again by itself when the document goes away.
export function connectIndex(userId: string, deps: IndexClientDeps = chromeIndexDeps()): IndexClient {
  let port: PortLike | null = null;
  let state: IndexState | null = null;
  let closed = false;
  let failedTries = 0;
  let timer: unknown = null;
  let lastId = 0;
  // The requests that wait for their answer. null ends one with no answer.
  const waiting = new Map<number, (answer: ToDashboard | null) => void>();
  const watchers = new Set<(state: IndexState | null) => void>();
  let wantsSight = false;
  // What the connected document heard last.
  let toldSight = false;

  const endRequests = () => {
    for (const end of [...waiting.values()]) end(null);
  };
  const tell = (next: IndexState | null) => {
    if (next === null && state === null) return;
    state = next;
    for (const watcher of watchers) watcher(next);
  };

  const knows = (kind: keyof typeof KNOWN_SINCE) => (state?.protocol ?? 1) >= KNOWN_SINCE[kind];
  // For a message with no answer. A port that is gone needs none: the next document reads the library and hears the wish again.
  const send = (message: FromDashboard) => {
    try {
      port?.postMessage(message);
    } catch {
      // The port was gone.
    }
  };
  const tellSight = () => {
    if (toldSight === wantsSight || !knows('sight')) return;
    toldSight = wantsSight;
    send({ type: 'sight', on: wantsSight });
  };

  function lost(): void {
    port = null;
    toldSight = false;
    endRequests();
    tell(null);
    if (closed) return;
    const wait = RECONNECT_WAITS_MS[Math.min(failedTries, RECONNECT_WAITS_MS.length - 1)]!;
    failedTries += 1;
    timer = deps.setTimer(() => {
      timer = null;
      void open();
    }, wait);
  }

  async function open(): Promise<void> {
    try {
      const documentIsOpen = await deps.ensure(userId);
      if (closed) return;
      if (!documentIsOpen) {
        lost();
        return;
      }
      const opened = deps.connect();
      port = opened;
      opened.onMessage((message) => {
        if (port !== opened) return;
        if (message.type === 'state') {
          failedTries = 0;
          tell(message.state);
          tellSight();
        } else {
          waiting.get(message.id)?.(message);
        }
      });
      opened.onDisconnect(() => {
        if (port === opened) lost();
      });
      opened.postMessage({ type: 'hello', userId });
    } catch {
      if (!closed) lost();
    }
  }
  void open();

  // Sends one request and gives what `read` takes from its answer. null: no answer in time, or no connection.
  function ask<Answer>(
    request: (id: number) => FromDashboard,
    waitMs: number,
    read: (answer: ToDashboard) => Answer | null,
  ): Promise<Answer | null> {
    const open = port;
    if (open === null) return Promise.resolve(null);
    return new Promise((resolve) => {
      lastId += 1;
      const id = lastId;
      const end = (answer: ToDashboard | null) => {
        waiting.delete(id);
        deps.clearTimer(timeout);
        resolve(answer === null ? null : read(answer));
      };
      const timeout = deps.setTimer(() => end(null), waitMs);
      waiting.set(id, end);
      try {
        open.postMessage(request(id));
      } catch {
        end(null);
      }
    });
  }
  const organized = (answer: ToDashboard) => (answer.type === 'organized' ? answer.answer : null);

  return {
    search: (query) =>
      ask(
        (id) => ({ type: 'search', id, query }),
        SEARCH_WAIT_MS,
        (answer) => (answer.type === 'hits' ? { hits: answer.hits, pictures: answer.pictures ?? null } : null),
      ),
    see(on) {
      wantsSight = on;
      tellSight();
    },
    propose: () => ask((id) => ({ type: 'propose', id, userId }), ORGANIZE_WAIT_MS, organized),
    tagUntagged: () => ask((id) => ({ type: 'tag-untagged', id, userId }), ORGANIZE_WAIT_MS, organized),
    split: (tagId) =>
      knows('split')
        ? ask(
            (id) => ({ type: 'split', id, userId, tagId }),
            ORGANIZE_WAIT_MS,
            (answer) => (answer.type === 'split' ? answer.answer : null),
          )
        : Promise.resolve(null),
    watch(onState) {
      watchers.add(onState);
      onState(state);
      return () => {
        watchers.delete(onState);
      };
    },
    forget: (bookmarkIds) => send({ type: 'forget', userId, bookmarkIds }),
    close() {
      closed = true;
      if (timer !== null) deps.clearTimer(timer);
      timer = null;
      const open = port;
      port = null;
      endRequests();
      try {
        open?.disconnect();
      } catch {
        // The port was gone already.
      }
    },
  };
}
