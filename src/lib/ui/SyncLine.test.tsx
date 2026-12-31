import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ToBackground } from '@/lib/sync/messages';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import { Notices } from './Notices';
import { themeItem } from './settings';
import { SyncLine } from './SyncLine';
import { syncText } from './sync-text';

beforeEach(() => fakeBrowser.reset());

function sent(): ToBackground[] {
  const messages: ToBackground[] = [];
  fakeBrowser.runtime.onMessage.addListener((message: ToBackground) => {
    messages.push(message);
  });
  return messages;
}

const lineOf = (over: Partial<SyncStatus>, total = 3) => syncText({ ...IDLE_STATUS, ...over }, total, Date.now());
const ERROR = { status: 'error', error: { kind: 'network', httpStatus: null } } as const;

it('asks for a quick sync, a full sync, and a stop', async () => {
  const messages = sent();
  const view = render(<SyncLine line={lineOf({ finishedAt: Date.now() })} onShortcuts={() => {}} />);
  expect(screen.getByRole('status').textContent).toBe('Synced just now');
  await userEvent.click(screen.getByRole('button', { name: 'Sync' }));
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Sync everything' }));
  view.rerender(<SyncLine line={lineOf({ status: 'running', mode: 'full' })} onShortcuts={() => {}} />);
  expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Stop the sync' }));
  expect(messages).toEqual([{ type: 'sync/request', kind: 'resume' }, { type: 'sync/request', kind: 'full' }, { type: 'sync/stop' }]);
});

it('the menu sets the theme, closes, and opens the list of shortcuts', async () => {
  const onShortcuts = vi.fn();
  render(<SyncLine line={lineOf({})} onShortcuts={onShortcuts} />);
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  expect((await screen.findByRole('menuitemradio', { name: 'System' })).getAttribute('aria-checked')).toBe('true');
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }));
  await vi.waitFor(async () => expect(await themeItem.getValue()).toBe('dark'));
  await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Keyboard shortcuts' }));
  await vi.waitFor(() => expect(onShortcuts).toHaveBeenCalledTimes(1));
});

it('the menu asks for the export and the import, but not before there is a library', async () => {
  const onAsk = vi.fn();
  const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'More' }));
  const view = render(<SyncLine line={lineOf({})} onAsk={onAsk} onShortcuts={() => {}} />);
  await openMenu();
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Export library' }));
  await vi.waitFor(() => expect(onAsk).toHaveBeenLastCalledWith({ kind: 'export' }));
  await openMenu();
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Import library' }));
  await vi.waitFor(() => expect(onAsk).toHaveBeenLastCalledWith({ kind: 'import' }));
  view.unmount();
  render(<SyncLine line={lineOf({})} onShortcuts={() => {}} />);
  await openMenu();
  await screen.findByRole('menuitem', { name: 'Sync everything' });
  expect(screen.queryByRole('menuitem', { name: /library/ })).toBeNull();
});

it('a sync problem has its full text above the list, with a way on', async () => {
  const messages = sent();
  const view = render(<Notices line={lineOf(ERROR)} meaning={null} />);
  expect(screen.getByText('No connection to X. Search still works. Press Sync to try again.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Open X' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Sync' }));
  expect(messages).toEqual([{ type: 'sync/request', kind: 'resume' }]);
  view.rerender(<Notices line={lineOf({ status: 'error', error: { kind: 'logged-out', httpStatus: null } })} meaning={null} />);
  expect(screen.getByRole('button', { name: 'Open X' })).toBeTruthy();
});

it('says nothing above the list when all is well', () => {
  const { container, rerender } = render(<Notices line={lineOf({ finishedAt: 1 })} meaning={null} />);
  expect(container.textContent).toBe('');
  rerender(<Notices line={lineOf({ status: 'running', mode: 'quick' })} meaning={null} />);
  expect(container.textContent).toBe('');
  rerender(<Notices line={lineOf({ status: 'waiting', retryAt: null })} meaning={null} />);
  expect(container.textContent).toContain('X limits how fast Bookd can load.');
  rerender(<Notices line={null} meaning="Search by meaning stopped." />);
  expect(container.textContent).toBe('Search by meaning stopped.');
});
