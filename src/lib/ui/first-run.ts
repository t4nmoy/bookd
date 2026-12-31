import type { IndexState } from '@/lib/indexer/messages';
import type { SyncStatus } from '@/lib/sync/status';

export interface Progress {
  status: SyncStatus;
  total: number;
  // A load of all bookmarks stopped before the end of the list.
  unfinished: boolean;
  index: IndexState | null;
  // How many bookmarks search by meaning has not read yet.
  pending: number;
}

const isSyncing = ({ status }: SyncStatus) => status === 'running' || status === 'waiting';
const isDownloading = (index: IndexState | null) => index?.model === 'loading' && index.download !== null && index.download < 1;

// was: the answer of a moment ago. A reading belongs to the first run only when it follows the first load.
export function isFirstRun({ status, total, unfinished, index, pending }: Progress, was: boolean): boolean {
  if (status.finishedAt === null && (total === 0 || unfinished || status.status !== 'idle')) return true;
  if (isDownloading(index)) return true;
  return was && pending > 0 && index?.model !== 'error';
}

export interface Step {
  label: string;
  // Nothing, or how far the step is.
  detail: string;
  state: 'next' | 'now' | 'done' | 'stopped';
  // 0 to 1, when the end is known.
  share?: number;
}

const number = (count: number) => count.toLocaleString('en');

export function firstRunSteps({ status, total, index, pending }: Progress): Step[] {
  const loaded = status.finishedAt !== null && !isSyncing(status);
  const load: Step = loaded
    ? { label: 'Load bookmarks from X', detail: number(total), state: 'done' }
    : {
        label: 'Load bookmarks from X',
        detail: total === 0 ? '' : `${number(total)} so far`,
        state: isSyncing(status) ? 'now' : 'stopped',
      };
  const search: Step = { label: 'Get search by meaning (110 MB, once)', detail: '', state: 'next' };
  if (isDownloading(index)) {
    search.share = index!.download!;
    search.detail = `${Math.round(search.share * 100)}%`;
    search.state = 'now';
  } else if (loaded && pending > 0 && index !== null) {
    search.label = 'Read your bookmarks for search by meaning';
    search.detail = `${number(pending)} left to read`;
    search.state = 'now';
  }
  return [load, search, { label: 'Suggest tags', detail: '', state: 'next' }];
}
