import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ToBackground } from '@/lib/sync/messages';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import { useSyncLine } from './use-sync-line';

beforeEach(() => fakeBrowser.reset());
afterEach(() => vi.useRealTimers());

it('wakes the service worker every 30 seconds while a sync shows as running', async () => {
  vi.useFakeTimers();
  const messages: ToBackground[] = [];
  fakeBrowser.runtime.onMessage.addListener((message: ToBackground) => {
    messages.push(message);
  });
  const running: SyncStatus = { ...IDLE_STATUS, status: 'running', mode: 'full' };
  const view = renderHook(({ status }) => useSyncLine(status, 3, false), { initialProps: { status: running } });
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  expect(messages).toEqual([{ type: 'sync/ping' }, { type: 'sync/ping' }]);
  view.rerender({ status: IDLE_STATUS });
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  expect(messages).toHaveLength(2);
});
