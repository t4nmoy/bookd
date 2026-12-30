import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import type { Progress } from './first-run';
import { FirstRun } from './FirstRun';
import { syncText } from './sync-text';

beforeEach(() => fakeBrowser.reset());

function show(status: Partial<SyncStatus>, over: Partial<Progress> = {}, alone = false) {
  const progress: Progress = { status: { ...IDLE_STATUS, ...status }, total: 0, unfinished: false, index: null, pending: 0, ...over };
  return render(<FirstRun progress={progress} line={syncText(progress.status, progress.total, Date.now())} alone={alone} />);
}

it('shows the steps with how far they are', () => {
  show({ status: 'running', mode: 'full' }, { total: 240, index: { model: 'loading', download: 0.4, full: false, revision: 0 } });
  expect(screen.getByText('240 so far')).toBeTruthy();
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  expect(screen.getAllByRole('listitem').map((item) => item.dataset.state)).toEqual(['now', 'now', 'next']);
  expect(screen.queryByRole('button')).toBeNull();
});

it('says what to do when the user is not logged in to X', () => {
  show({ status: 'error', error: { kind: 'logged-out', httpStatus: null } });
  expect(screen.getByText('You are not logged in to X.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open X' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sync' })).toBeTruthy();
});

it('is the status line of the page when it is alone there', () => {
  show({}, {}, true);
  expect(screen.getByRole('status').textContent).toBe('Bookd has not loaded your bookmarks yet.');
});
