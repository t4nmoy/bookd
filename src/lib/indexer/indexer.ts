import type { LibraryDb } from '@/lib/db/library';
import { loadSyncRow } from '@/lib/db/save-page';
import type { Embedder } from '@/lib/embed/embedder';
import type { LoadedModel } from '@/lib/embed/model-client';
import type { PictureEmbedder } from '@/lib/embed/picture-embedder';
import { pictureSource } from '@/lib/images/picture-text';
import { MAX_PICTURES } from '@/lib/images/pictures-of';
import type { SmallCopy } from '@/lib/images/small-copy';
import type { TextReader } from '@/lib/images/text-reader';
import { type LibraryLimits, MEANING_LIMITS, PICTURE_LIMITS, lowestKept } from '@/lib/search/floor';
import { wordVectors } from '@/lib/tags/words';
import { countImageJobs } from './image-jobs';
import { drainImageJobs } from './image-runner';
import { countTextJobs, requeueOtherModels } from './jobs';
import {
  type FromDashboard,
  type IndexState,
  type MeaningHit,
  type OrganizeAnswer,
  PROTOCOL,
  type SightState,
  type SplitAnswer,
  type ToDashboard,
} from './messages';
import { lookAtPictures } from './picture-sight';
import { PROBE_TEXT, drainTextJobs } from './runner';
import { proposeTags, splitPreview, tagNew, tagUntagged } from './tagging';
import { type LibraryVectors, type VectorIndex, loadVectors } from './vector-index';

// With no dashboard and nothing to read, the offscreen document closes after this time and frees the memory of the model.
export const IDLE_CLOSE_MS = 180_000;
export const QUERY_MAX_CHARS = 2_000;
// A download can stop with no error. A load that gives no sign of life for this time is given up.
export const LOAD_SILENCE_MS = 120_000;
// In `meta`: the time of the first run of proposals. After it, proposals are made only when the user asks.
export const PROPOSED_KEY = 'proposalsRun';

export interface IndexerDeps {
  embedder: Embedder;
  // Loaded only when the user searches in what pictures show.
  sight: PictureEmbedder;
  pictures: {
    // null: X no longer has the picture. Throws NoAnswer when X did not say.
    get(url: string): Promise<Blob | null>;
    copy(picture: Blob): Promise<SmallCopy>;
    reader: TextReader;
  };
  open(userId: string): LibraryDb;
  // Closes the offscreen document.
  close(): void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  now(): number;
  sleep(ms: number): Promise<void>;
  // Gives the page a turn for other work, such as a search. Not a timer: a page that nobody sees can get its timers late.
  pause(): Promise<void>;
}

export interface DashboardLink {
  receive(message: FromDashboard): void;
  disconnect(): void;
}

export interface Indexer {
  // This library may have new jobs. Resolves when the library is loaded; the reading goes on after that.
  useLibrary(userId: string): Promise<void>;
  // A dashboard connected. It gets the state at once and after each change.
  connect(send: (message: ToDashboard) => void): DashboardLink;
  // The network is back.
  retry(): void;
}

export function createIndexer(deps: IndexerDeps): Indexer {
  let sight: SightState = { model: 'off', download: null, left: 0 };
  const state: IndexState = { model: 'off', download: null, full: false, revision: 0, protocol: PROTOCOL, sight };
  const dashboards = new Set<(message: ToDashboard) => void>();
  let library: ({ userId: string; db: LibraryDb } & LibraryVectors) | null = null;
  let switching: Promise<void> = Promise.resolve();
  let reading: Promise<void> | null = null;
  let stopReading = false;
  // A call for work came while the reader ran: jobs can have arrived after its last look.
  let readAgain = false;
  let idleTimer: unknown = null;
  let wantsSight = false;
  // The work on tags, one job after the other: each reads the tags and then writes.
  let tagging: Promise<unknown> = Promise.resolve();
  let taggingJobs = 0;
  // The bookmarks of the open library that were read for the first time and wait for their tags.
  let fresh: string[] = [];
  const words = wordVectors((word) => deps.embedder.word(word));
  // Ends with the load of the model that runs now.
  let loadEnd: Promise<void> = Promise.resolve();

  const change = (next: Partial<IndexState>) => {
    Object.assign(state, next);
    for (const send of dashboards) send({ type: 'state', state: { ...state } });
  };
  const changeSight = (next: Partial<SightState>, more: Partial<IndexState> = {}) => {
    sight = { ...sight, ...next };
    change({ ...more, sight });
  };

  const clearIdle = () => {
    if (idleTimer !== null) deps.clearTimer(idleTimer);
    idleTimer = null;
  };
  const idle = () =>
    dashboards.size === 0 && reading === null && state.model !== 'loading' && sight.model !== 'loading' && taggingJobs === 0;
  const armIdle = () => {
    clearIdle();
    if (!idle()) return;
    idleTimer = deps.setTimer(() => {
      idleTimer = null;
      if (idle()) deps.close();
    }, IDLE_CLOSE_MS);
  };

  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    taggingJobs += 1;
    clearIdle();
    const run = tagging.then(job);
    tagging = run
      .catch(() => undefined)
      .finally(() => {
        taggingJobs -= 1;
        armIdle();
      });
    return run;
  }

  // A run by the user's request counts as the first run too: Bookd must not replace its proposals by itself later.
  async function propose(db: LibraryDb, index: VectorIndex): Promise<OrganizeAnswer> {
    const answer = await proposeTags(db, index, { pause: deps.pause, words });
    if (!answer.few) await db.meta.put({ key: PROPOSED_KEY, value: deps.now() });
    return answer;
  }

  // Once, when every text is read: only then is the average that of the whole library. Not before the first full sync has finished.
  function tagFresh(db: LibraryDb, index: VectorIndex): void {
    if (fresh.length === 0) return;
    inTurn(async () => {
      if ((await loadSyncRow(db)).lastFullAt === null) return;
      const bookmarkIds = fresh;
      fresh = [];
      await tagNew(db, index, bookmarkIds, { pause: deps.pause });
    }).catch((error) => console.error('Bookd could not tag the bookmarks that it read.', error));
  }

  // The first proposals of a library come by themselves: when a full sync has finished and every text is read.
  function proposeFirst(db: LibraryDb, index: VectorIndex): void {
    inTurn(async () => {
      if ((await db.meta.get(PROPOSED_KEY)) || (await loadSyncRow(db)).lastFullAt === null) return;
      await propose(db, index);
    }).catch((error) => console.error('Bookd could not propose tags.', error));
  }

  // Fails when the load gives no sign of life for too long.
  async function loadAlive(model: LoadedModel, onProgress: (progress: number) => void): Promise<void> {
    let silence: unknown = null;
    const alive = () => {
      if (silence !== null) deps.clearTimer(silence);
      // The stop ends the worker, and the load fails with that.
      silence = deps.setTimer(() => model.stop(), LOAD_SILENCE_MS);
    };
    alive();
    try {
      await model.load((progress) => {
        alive();
        onProgress(progress);
      });
    } finally {
      deps.clearTimer(silence);
    }
  }

  async function loadModel(): Promise<void> {
    if (state.model === 'ready' || state.model === 'loading') return;
    clearIdle();
    change({ model: 'loading', download: null });
    let ended: () => void = () => {};
    loadEnd = new Promise((resolve) => {
      ended = resolve;
    });
    try {
      await loadAlive(deps.embedder, (download) => change({ download }));
      // A search can answer now.
      change({ model: 'ready', download: null, revision: state.revision + 1 });
    } catch (error) {
      console.error('Bookd could not load its text model.', error);
      change({ model: 'error', download: null });
    } finally {
      ended();
    }
  }

  async function loadSight(): Promise<void> {
    if (!wantsSight || sight.model === 'ready' || sight.model === 'loading') return;
    clearIdle();
    changeSight({ model: 'loading' });
    try {
      await loadAlive(deps.sight, (download) => changeSight({ download }));
      changeSight({ model: 'ready', download: null }, { revision: state.revision + 1 });
      work();
    } catch (error) {
      if (wantsSight) console.error('Bookd could not load the model that sees pictures.', error);
      changeSight({ model: wantsSight ? 'error' : 'off', download: null });
      armIdle();
    }
  }

  function wantSight(on: boolean): void {
    if (wantsSight === on && sight.model !== 'error') return;
    wantsSight = on;
    if (on) void loadSight();
    else {
      deps.sight.stop();
      changeSight({ model: 'off', download: null, left: 0 });
    }
  }

  const somethingWaits = async (db: LibraryDb) => (await countTextJobs(db)).pending > 0 || (await countImageJobs(db)) > 0;

  // The model takes memory, so it loads only for a dashboard that can search and for texts and pictures that wait.
  async function wantModel(): Promise<void> {
    try {
      const needed = dashboards.size > 0 || (library !== null && (await somethingWaits(library.db)));
      if (needed) await loadModel();
    } catch (error) {
      console.error('Bookd could not count what waits.', error);
    }
    if (state.model === 'ready') work();
    else armIdle();
  }

  // The next load starts a new worker.
  function modelBroke(): void {
    deps.embedder.stop();
    change({ model: 'error' });
  }

  async function seePictures(db: LibraryDb, index: VectorIndex): Promise<void> {
    if (sight.model !== 'ready') return;
    const end = await lookAtPictures(db, {
      embedPicture: (copy) => deps.sight.picture(copy),
      probe: () => deps.sight.query(PROBE_TEXT),
      onLeft: (left) => {
        if (left !== sight.left) changeSight({ left });
      },
      onSaved: (saved) => {
        for (const { bookmarkId, n, data } of saved) index.set(bookmarkId, pictureSource(n), data);
        change({ revision: state.revision + 1 });
      },
      // New texts go first.
      shouldStop: () => stopReading || readAgain || !wantsSight,
    });
    if (end === 'storage') change({ full: true });
    if (end !== 'broken') return;
    deps.sight.stop();
    changeSight({ model: 'error', left: 0 });
  }

  async function readPictures(db: LibraryDb, { texts, pictures }: LibraryVectors): Promise<void> {
    const end = await drainImageJobs(db, {
      getPicture: deps.pictures.get,
      makeCopy: deps.pictures.copy,
      readText: (picture) => deps.pictures.reader.read(picture),
      embedPassage: (text) => deps.embedder.passage(text),
      onSaved: ({ bookmarkId, vectors, kept }) => {
        for (let n = 0; n < MAX_PICTURES; n += 1) if (!kept.includes(n)) pictures.delete(bookmarkId, pictureSource(n));
        if (texts.setPictures(bookmarkId, vectors)) change({ revision: state.revision + 1 });
      },
      shouldStop: () => stopReading,
      textsWait: () => readAgain,
    }).finally(() => deps.pictures.reader.stop());
    if (end === 'broken') modelBroke();
    if (end === 'no reader') console.error('Bookd could not start its reader of pictures.');
    const next = { full: end === 'storage', noPictures: end === 'no answer' };
    if (end !== 'stopped' && (state.full !== next.full || (state.noPictures ?? false) !== next.noPictures)) change(next);
  }

  // Starts the reader when it does not run.
  function work(): void {
    if (library === null) return;
    if (reading !== null) {
      readAgain = true;
      return;
    }
    if (state.model !== 'ready') {
      void wantModel();
      return;
    }
    clearIdle();
    const { db, texts, pictures } = library;
    reading = drainTextJobs(db, {
      embedPassage: (text) => deps.embedder.passage(text),
      onSaved: (saved) => {
        for (const { bookmarkId, data, again } of saved) {
          if (data === null) texts.delete(bookmarkId, 'main');
          else {
            texts.set(bookmarkId, 'main', data);
            // Only a new bookmark gets tags by itself.
            if (!again) fresh.push(bookmarkId);
          }
        }
        change({ revision: state.revision + 1 });
      },
      shouldStop: () => stopReading,
      now: deps.now,
      sleep: deps.sleep,
    })
      .then(async (end) => {
        if (end === 'broken') modelBroke();
        else if (end === 'storage') change({ full: true });
        else if (end === 'done') {
          tagFresh(db, texts);
          proposeFirst(db, texts);
          // The pictures that are saved already need no answer of X. After the read, the new ones follow.
          await seePictures(db, pictures);
          await readPictures(db, { texts, pictures });
          await seePictures(db, pictures);
        }
      })
      .catch((error) => console.error('Bookd could not read the texts and the pictures.', error))
      .finally(() => {
        reading = null;
        const again = readAgain && !stopReading;
        readAgain = false;
        if (again) work();
        else armIdle();
      });
  }

  function useLibrary(userId: string): Promise<void> {
    switching = switching
      .then(async () => {
        clearIdle();
        if (library?.userId !== userId) {
          stopReading = true;
          await reading;
          stopReading = false;
          const db = deps.open(userId);
          await requeueOtherModels(db);
          library = { userId, db, ...(await loadVectors(db)) };
          fresh = [];
          change({ revision: state.revision + 1 });
        }
        work();
      })
      .catch((error) => console.error('Bookd could not open the library.', error));
    return switching;
  }

  // null: this model has no answer now.
  async function hitsIn(
    index: VectorIndex | undefined,
    model: Pick<Embedder, 'query'>,
    ready: boolean,
    query: string,
    limits: LibraryLimits,
  ): Promise<MeaningHit[] | null> {
    if (!ready || index === undefined) return null;
    try {
      return index.search(await model.query(query), (scores) => lowestKept(scores, limits));
    } catch (error) {
      console.error('Bookd could not embed the search.', error);
      return null;
    }
  }

  async function answer(send: (message: ToDashboard) => void, id: number, asked: string): Promise<void> {
    const query = asked.slice(0, QUERY_MAX_CHARS);
    const [hits, pictures] = await Promise.all([
      hitsIn(library?.texts, deps.embedder, state.model === 'ready', query, MEANING_LIMITS),
      hitsIn(library?.pictures, deps.sight, sight.model === 'ready', query, PICTURE_LIMITS),
    ]);
    send({ type: 'hits', id, hits, pictures });
  }

  async function organize(
    send: (message: ToDashboard) => void,
    id: number,
    userId: string,
    kind: 'propose' | 'tag-untagged',
  ): Promise<void> {
    let answer: OrganizeAnswer | null = null;
    try {
      // A dashboard that just said hello: its library is on its way.
      await switching;
      // A run of proposals asks the model for the vectors of words.
      if (kind === 'propose') await loadEnd;
      const used = library;
      if (used?.userId === userId) {
        answer = await inTurn(() =>
          kind === 'propose' ? propose(used.db, used.texts) : tagUntagged(used.db, used.texts, { pause: deps.pause }),
        );
      }
    } catch (error) {
      console.error('Bookd could not work on the tags.', error);
    }
    send({ type: 'organized', id, answer });
  }

  async function split(send: (message: ToDashboard) => void, id: number, userId: string, tagId: string): Promise<void> {
    let answer: SplitAnswer | null = null;
    try {
      await switching;
      await loadEnd;
      const used = library;
      if (used?.userId === userId) answer = await inTurn(() => splitPreview(used.db, used.texts, tagId, { pause: deps.pause, words }));
    } catch (error) {
      console.error('Bookd could not look at the bookmarks of a tag.', error);
    }
    send({ type: 'split', id, answer });
  }

  // The removal is in the database already. Without this, a search would still count the removed bookmarks in its crowd.
  function forget(userId: string, bookmarkIds: string[]): void {
    if (library?.userId !== userId) return;
    const gone = new Set(bookmarkIds);
    library.texts.forget(gone);
    library.pictures.forget(gone);
    change({ revision: state.revision + 1 });
  }

  return {
    useLibrary,
    connect(send) {
      dashboards.add(send);
      clearIdle();
      send({ type: 'state', state: { ...state } });
      return {
        receive(message) {
          if (message.type === 'hello') {
            // The model and the library load side by side: a search can then answer sooner.
            void wantModel();
            void useLibrary(message.userId);
          } else if (message.type === 'search') {
            void answer(send, message.id, message.query);
          } else if (message.type === 'forget') {
            forget(message.userId, message.bookmarkIds);
          } else if (message.type === 'sight') {
            wantSight(message.on);
          } else if (message.type === 'split') {
            void split(send, message.id, message.userId, message.tagId);
          } else if (message.type === 'propose' || message.type === 'tag-untagged') {
            void organize(send, message.id, message.userId, message.type);
          }
          // No work for another kind: a dashboard of a later build can send a request that this document does not know.
        },
        disconnect() {
          dashboards.delete(send);
          armIdle();
        },
      };
    },
    retry() {
      if (sight.model === 'error') void loadSight();
      if (state.model === 'error') void wantModel();
      else work();
    },
  };
}
