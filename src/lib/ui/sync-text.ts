import type { StopKind } from '@/lib/sync/engine';
import type { SyncStatus } from '@/lib/sync/status';

export interface SyncLine {
  text: string;
  // For the line in the sidebar.
  short: string;
  kind: 'never' | 'busy' | 'waiting' | 'problem' | 'done';
  busy: boolean;
  action: 'open-x' | null;
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function ago(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${count(minutes, 'minute', 'minutes')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${count(hours, 'hour', 'hours')} ago`;
  return `${count(Math.floor(hours / 24), 'day', 'days')} ago`;
}

function clock(time: number): string {
  const date = new Date(time);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const ERROR_TEXTS: Record<Exclude<StopKind, 'http' | 'stopped'>, string> = {
  'logged-out': 'You are not logged in to X.',
  'no-endpoint':
    "Bookd could not read X's bookmarks page. Press Sync to try again. If it fails again, Bookd may need an update. Your library is safe.",
  'no-tab': 'Bookd could not open X. Open x.com in a tab, then press Sync.',
  'rate-limited': 'X limits how fast Bookd can load. What was loaded is kept. Press Sync later to continue.',
  'unknown-shape': 'X changed something, and Bookd needs an update. Your library is safe.',
  'x-error': 'X returned an error. What was loaded is kept. Press Sync to try again.',
  network: 'No connection to X. Search still works. Press Sync to try again.',
  'account-changed': 'The X account changed during the sync. Press Sync to load this account.',
  'too-many-pages': 'The sync stopped: X returned more pages than expected.',
  failed: 'The sync failed. Press Sync to try again.',
};

function errorText(kind: StopKind, httpStatus: number | null, total: number): string {
  if (kind === 'http') {
    return `X refused the request${httpStatus === null ? '' : ` (HTTP ${httpStatus})`}. Press Sync to try again.`;
  }
  if (kind === 'stopped') return `Sync stopped. ${count(total, 'bookmark is', 'bookmarks are')} loaded.`;
  return ERROR_TEXTS[kind];
}

function runningText(status: SyncStatus): string {
  if (status.mode === null) return 'Connecting to X…';
  if (status.mode === 'quick') return 'Checking X for new bookmarks…';
  return `Loading all bookmarks from X… ${status.added.toLocaleString('en')} new, ${count(status.pagesRead, 'page', 'pages')} read.`;
}

function runningShort(status: SyncStatus): string {
  if (status.mode === null) return 'Connecting to X…';
  if (status.mode === 'quick') return 'Checking X…';
  return `Loading… ${status.added.toLocaleString('en')} new`;
}

const SHORT_ERRORS: Partial<Record<StopKind, string>> = { 'logged-out': 'Not logged in to X', stopped: 'Sync stopped' };

// unfinished: a load of all bookmarks stopped before the end of the list.
export function syncText(status: SyncStatus, total: number, now: number, unfinished = false): SyncLine {
  if (status.status === 'running')
    return { text: runningText(status), short: runningShort(status), kind: 'busy', busy: true, action: null };
  if (status.status === 'waiting') {
    const when = status.retryAt === null ? 'soon' : `at ${clock(status.retryAt)}`;
    const short = status.retryAt === null ? 'Waiting for X' : `Waiting until ${clock(status.retryAt)}`;
    return { text: `X limits how fast Bookd can load. Bookd continues ${when}.`, short, kind: 'waiting', busy: true, action: null };
  }
  if (status.status === 'error' && status.error) {
    const { kind, httpStatus } = status.error;
    const text = errorText(kind, httpStatus, total);
    return {
      text,
      short: SHORT_ERRORS[kind] ?? 'Sync problem',
      kind: 'problem',
      busy: false,
      action: kind === 'logged-out' ? 'open-x' : null,
    };
  }
  if (status.finishedAt === null && total === 0) {
    return { text: 'Bookd has not loaded your bookmarks yet.', short: 'Not synced yet', kind: 'never', busy: false, action: null };
  }
  if (unfinished) {
    const text = `${count(total, 'bookmark', 'bookmarks')} loaded so far. Press Sync to load the rest.`;
    return { text, short: 'Sync not finished', kind: 'problem', busy: false, action: null };
  }
  const bookmarks = `${count(total, 'bookmark', 'bookmarks')}.`;
  if (status.finishedAt === null) return { text: bookmarks, short: 'Not synced yet', kind: 'never', busy: false, action: null };
  const when = ago(status.finishedAt, now);
  return {
    text: `${bookmarks} Last sync ${when}.`,
    short: `Synced ${when.replace(/minutes?/, 'min').replace(/hours?/, 'hr')}`,
    kind: 'done',
    busy: false,
    action: null,
  };
}
