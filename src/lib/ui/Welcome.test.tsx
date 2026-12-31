import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { agreedItem } from '@/lib/consent';
import { Welcome } from './Welcome';

beforeEach(() => fakeBrowser.reset());

it('shows the page after the user agrees', async () => {
  render(<Welcome>The library</Welcome>);
  const agree = await screen.findByRole('button', { name: 'Agree and load my bookmarks' });
  expect(screen.queryByText('The library')).toBeNull();
  await userEvent.click(agree);
  expect(await screen.findByText('The library')).toBeTruthy();
  expect(await agreedItem.getValue()).toBe(true);
});

it('does not ask a user who agreed before', async () => {
  await agreedItem.setValue(true);
  render(<Welcome>The library</Welcome>);
  expect(await screen.findByText('The library')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
