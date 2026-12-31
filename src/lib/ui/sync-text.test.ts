import { expect, it } from 'vitest';
import type { StopKind } from '@/lib/sync/engine';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import { ago, syncText } from './sync-text';

const status = (over: Partial<SyncStatus>): SyncStatus => ({ ...IDLE_STATUS, ...over });
const NOW = new Date(2026, 11, 25, 14, 0, 0).getTime();

it('says what an idle library holds', () => {
  expect(syncText(status({}), 0, NOW).text).toBe('Bookd has not loaded your bookmarks yet.');
  expect(syncText(status({ finishedAt: NOW - 120_000 }), 5012, NOW)).toMatchObject({
    text: '5,012 bookmarks. Last sync 2 minutes ago.',
    busy: false,
    action: null,
  });
});

it('shows progress while a sync runs', () => {
  expect(syncText(status({ status: 'running', mode: 'full', added: 40, pagesRead: 2 }), 40, NOW)).toMatchObject({
    text: 'Loading all bookmarks from X… 40 new, 2 pages read.',
    busy: true,
    action: null,
  });
  expect(syncText(status({ status: 'running', mode: 'quick' }), 40, NOW).text).toBe('Checking X for new bookmarks…');
  expect(syncText(status({ status: 'waiting', mode: 'full', retryAt: new Date(2026, 11, 25, 14, 32).getTime() }), 40, NOW).text).toBe(
    'X limits how fast Bookd can load. Bookd continues at 14:32.',
  );
});

it('has a text for every way a sync stops', () => {
  const text = (kind: StopKind, httpStatus: number | null = null) =>
    syncText(status({ status: 'error', error: { kind, httpStatus } }), 1240, NOW).text;
  expect(syncText(status({ status: 'error', error: { kind: 'logged-out', httpStatus: null } }), 0, NOW)).toMatchObject({
    text: 'You are not logged in to X.',
    busy: false,
    action: 'open-x',
  });
  expect(text('no-endpoint')).toBe(
    "Bookd could not read X's bookmarks page. Press Sync to try again. If it fails again, Bookd may need an update. Your library is safe.",
  );
  expect(text('no-tab')).toBe('Bookd could not open X. Open x.com in a tab, then press Sync.');
  expect(text('rate-limited')).toBe('X limits how fast Bookd can load. What was loaded is kept. Press Sync later to continue.');
  expect(text('unknown-shape')).toBe('X changed something, and Bookd needs an update. Your library is safe.');
  expect(text('network')).toBe('No connection to X. Search still works. Press Sync to try again.');
  expect(text('http', 403)).toBe('X refused the request (HTTP 403). Press Sync to try again.');
  expect(text('account-changed')).toBe('The X account changed during the sync. Press Sync to load this account.');
  expect(text('too-many-pages')).toBe('The sync stopped: X returned more pages than expected.');
  expect(text('stopped')).toBe('Sync stopped. 1,240 bookmarks are loaded.');
  expect(text('failed')).toBe('The sync failed. Press Sync to try again.');
  expect(text('x-error')).toBe('X returned an error. What was loaded is kept. Press Sync to try again.');
});

it('tells how long ago', () => {
  expect(ago(NOW - 30_000, NOW)).toBe('just now');
  expect(ago(NOW - 60_000, NOW)).toBe('1 minute ago');
  expect(ago(NOW - 3 * 3_600_000, NOW)).toBe('3 hours ago');
  expect(ago(NOW - 26 * 3_600_000, NOW)).toBe('1 day ago');
});

it('uses the singular for one bookmark and one page', () => {
  expect(syncText(status({ finishedAt: NOW }), 1, NOW).text).toBe('1 bookmark. Last sync just now.');
  expect(syncText(status({ status: 'running', mode: 'full', added: 20, pagesRead: 1 }), 20, NOW).text).toBe(
    'Loading all bookmarks from X… 20 new, 1 page read.',
  );
  expect(syncText(status({ status: 'error', error: { kind: 'stopped', httpStatus: null } }), 1, NOW).text).toBe(
    'Sync stopped. 1 bookmark is loaded.',
  );
});

it('shows the count alone when no sync has finished', () => {
  expect(syncText(status({}), 12, NOW).text).toBe('12 bookmarks.');
});

it('says that a sync connects while it has no page yet', () => {
  expect(syncText(status({ status: 'running' }), 0, NOW)).toMatchObject({ text: 'Connecting to X…', busy: true, action: null });
});

it('says when the first load of all bookmarks did not finish', () => {
  expect(syncText(status({ finishedAt: NOW }), 2400, NOW, true)).toMatchObject({
    text: '2,400 bookmarks loaded so far. Press Sync to load the rest.',
    busy: false,
    action: null,
  });
});

it('has a short text and a kind for the line in the sidebar', () => {
  const short = (over: Partial<SyncStatus>, total = 12, unfinished = false) => {
    const line = syncText(status(over), total, NOW, unfinished);
    return [line.short, line.kind];
  };
  const stopped = (kind: StopKind) => short({ status: 'error', error: { kind, httpStatus: null } });
  expect(short({}, 0)).toEqual(['Not synced yet', 'never']);
  expect(short({ finishedAt: NOW - 300_000 })).toEqual(['Synced 5 min ago', 'done']);
  expect(short({ finishedAt: NOW - 23 * 3_600_000 })).toEqual(['Synced 23 hr ago', 'done']);
  expect(short({ status: 'running' })).toEqual(['Connecting to X…', 'busy']);
  expect(short({ status: 'running', mode: 'quick' })).toEqual(['Checking X…', 'busy']);
  expect(short({ status: 'running', mode: 'full', added: 1240 })).toEqual(['Loading… 1,240 new', 'busy']);
  expect(short({ status: 'waiting', retryAt: new Date(2026, 11, 25, 14, 32).getTime() })).toEqual(['Waiting until 14:32', 'waiting']);
  expect(short({ status: 'waiting' })).toEqual(['Waiting for X', 'waiting']);
  expect(stopped('network')).toEqual(['Sync problem', 'problem']);
  expect(stopped('logged-out')).toEqual(['Not logged in to X', 'problem']);
  expect(stopped('stopped')).toEqual(['Sync stopped', 'problem']);
  expect(short({ finishedAt: NOW }, 12, true)).toEqual(['Sync not finished', 'problem']);
});
