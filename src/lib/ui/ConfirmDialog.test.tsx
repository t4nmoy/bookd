import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

it('asks with its lines and acts on the button alone', async () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(
    <ConfirmDialog
      title="Delete the tag?"
      lines={['2 bookmarks have this tag.', 'They stay.']}
      action="Delete tag"
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Delete the tag?');
  expect([...dialog.querySelectorAll('p')].map((line) => line.textContent)).toEqual(['2 bookmarks have this tag.', 'They stay.']);
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Cancel'));
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(onConfirm).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Delete tag' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

function Page() {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAsking(true)}>
        Remove from library
      </button>
      {asking && <ConfirmDialog title="Remove?" lines={[]} action="Remove" onConfirm={() => {}} onClose={() => setAsking(false)} />}
    </>
  );
}

it('gives the focus back to the button that opened it', async () => {
  render(<Page />);
  const button = screen.getByRole('button', { name: 'Remove from library' });
  await userEvent.click(button);
  await screen.findByRole('alertdialog');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(button));
});

it('takes no second press and does not close while it works', async () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  const dialog = (busy: boolean) => (
    <ConfirmDialog title="Import" lines={[]} action="Import" busy={busy} onConfirm={onConfirm} onClose={onClose} />
  );
  const view = render(dialog(true));
  await userEvent.click(await screen.findByRole('button', { name: 'Import' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.keyboard('{Escape}');
  expect(onConfirm).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  view.rerender(dialog(false));
  expect(document.activeElement?.textContent).toBe('Cancel');
});

it('has one button when there is nothing to do, and the focus is on it', async () => {
  const dialog = (action?: string) => <ConfirmDialog title="Import" lines={[]} action={action} onConfirm={() => {}} onClose={() => {}} />;
  const view = render(dialog('Import'));
  (await screen.findByRole('button', { name: 'Import' })).focus();
  view.rerender(dialog());
  expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Close']);
  expect(document.activeElement?.textContent).toBe('Close');
});

it('marks the button as dangerous only for a question about a removal', async () => {
  const view = render(<ConfirmDialog title="Remove?" lines={[]} action="Remove" onConfirm={() => {}} onClose={() => {}} />);
  expect((await screen.findByRole('button', { name: 'Remove' })).className).toBe('button--danger');
  view.unmount();
  render(<ConfirmDialog title="Accept all?" lines={[]} action="Accept all" danger={false} onConfirm={() => {}} onClose={() => {}} />);
  expect((await screen.findByRole('button', { name: 'Accept all' })).className).toBe('button--main');
});
