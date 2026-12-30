import { Menu } from '@base-ui/react/menu';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Tip, Tips } from './Tip';

const hint = (text: string) => vi.waitFor(() => expect(document.querySelector('.tip')?.textContent).toBe(text));
const none = () => vi.waitFor(() => expect(document.querySelector('.tip')).toBeNull());

it('says what a button does while the mouse is on it, and stops with a click', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  render(
    <Tips>
      <Tip text="Close the post">
        <button type="button" className="button--icon" aria-label="Close" onClick={onClick} />
      </Tip>
      <Tip text="Remove from library">
        <button type="button" aria-label="Remove" />
      </Tip>
    </Tips>,
  );
  const [close, remove] = screen.getAllByRole('button');
  expect(close!.className).toBe('button--icon');
  await user.hover(close!);
  await hint('Close the post');
  await user.hover(remove!);
  await hint('Remove from library');
  await user.hover(close!);
  await hint('Close the post');
  await user.click(close!);
  await none();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('says nothing without a text', async () => {
  const user = userEvent.setup();
  render(
    <Tips>
      <Tip>
        <button type="button">Untagged</button>
      </Tip>
      <Tip text="Sync">
        <button type="button">Other</button>
      </Tip>
    </Tips>,
  );
  await user.hover(screen.getByRole('button', { name: 'Other' }));
  await hint('Sync');
  await user.hover(screen.getByRole('button', { name: 'Untagged' }));
  await none();
});

it('stays away while the menu of its button is open, and when the focus comes back from the menu', async () => {
  const user = userEvent.setup();
  render(
    <Tips>
      <Menu.Root modal={false}>
        <Tip text="Search in">
          <Menu.Trigger aria-label="Search in" />
        </Tip>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item>Words</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </Tips>,
  );
  const button = screen.getByRole('button', { name: 'Search in' });
  const past = () => new Promise((done) => setTimeout(done, 300));
  await user.click(button);
  await screen.findByRole('menu');
  await user.unhover(button);
  await user.hover(button);
  await past();
  expect(document.querySelector('.tip')).toBeNull();
  await user.unhover(button);
  await user.keyboard('{Escape}');
  await vi.waitFor(() => expect(document.activeElement).toBe(button));
  await past();
  expect(document.querySelector('.tip')).toBeNull();
  await user.hover(button);
  await hint('Search in');
});
