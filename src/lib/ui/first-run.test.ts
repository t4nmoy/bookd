import { expect, it } from 'vitest';
import type { IndexState } from '@/lib/indexer/messages';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import { type Progress, firstRunSteps, isFirstRun } from './first-run';

const READY: IndexState = { model: 'ready', download: null, full: false, revision: 1 };
const DOWNLOADING: IndexState = { ...READY, model: 'loading', download: 0.4 };
const progress = (over: Partial<Progress>, status: Partial<SyncStatus> = {}): Progress => ({
  status: { ...IDLE_STATUS, ...status },
  total: 0,
  unfinished: false,
  index: READY,
  pending: 0,
  ...over,
});
const LOADING = { status: 'running', mode: 'full' } as const;
const DONE = { finishedAt: 1 };

it('starts with an empty library and ends when the bookmarks are read', () => {
  expect(isFirstRun(progress({}), false)).toBe(true);
  expect(isFirstRun(progress({ total: 40 }, LOADING), true)).toBe(true);
  expect(isFirstRun(progress({ total: 40, index: DOWNLOADING, pending: 40 }, DONE), true)).toBe(true);
  expect(isFirstRun(progress({ total: 40, pending: 3 }, DONE), true)).toBe(true);
  expect(isFirstRun(progress({ total: 40 }, DONE), true)).toBe(false);
});

it('a later sync, a later reading and a library that is there already are no first run', () => {
  expect(isFirstRun(progress({ total: 40, pending: 3 }, DONE), false)).toBe(false);
  expect(isFirstRun(progress({ total: 40, unfinished: true }, { ...DONE, ...LOADING }), false)).toBe(false);
  expect(isFirstRun(progress({ total: 40 }), false)).toBe(false);
  expect(isFirstRun(progress({}, DONE), false)).toBe(false);
});

it('ends when the model cannot load: the page then says so in another place', () => {
  expect(isFirstRun(progress({ total: 40, pending: 40, index: { ...READY, model: 'error' } }, DONE), true)).toBe(false);
});

it('tells how far each step is', () => {
  const steps = (p: Progress) => firstRunSteps(p).map((step) => [step.state, step.detail]);
  expect(steps(progress({ total: 240, index: null }, LOADING))).toEqual([
    ['now', '240 so far'],
    ['next', ''],
    ['next', ''],
  ]);
  expect(steps(progress({ total: 240, index: DOWNLOADING, pending: 240 }, LOADING))).toEqual([
    ['now', '240 so far'],
    ['now', '40%'],
    ['next', ''],
  ]);
  expect(steps(progress({ total: 1512, pending: 1300 }, DONE))).toEqual([
    ['done', '1,512'],
    ['now', '1,300 left to read'],
    ['next', ''],
  ]);
  expect(steps(progress({ total: 12 }, { status: 'error', error: { kind: 'network', httpStatus: null } }))[0]).toEqual([
    'stopped',
    '12 so far',
  ]);
});
