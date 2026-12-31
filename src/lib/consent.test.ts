import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { agreedItem, ifAgreed } from './consent';

beforeEach(() => fakeBrowser.reset());

it('runs nothing before the user agrees', async () => {
  const run = vi.fn();
  await ifAgreed(run);
  expect(run).not.toHaveBeenCalled();
  await agreedItem.setValue(true);
  await ifAgreed(run);
  expect(run).toHaveBeenCalledOnce();
});
