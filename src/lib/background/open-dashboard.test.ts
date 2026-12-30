import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { openDashboard } from './open-dashboard';

beforeEach(() => fakeBrowser.reset());

it('opens one dashboard tab and uses it again', async () => {
  await openDashboard();
  await openDashboard();
  const url = browser.runtime.getURL('/dashboard.html');
  expect(await fakeBrowser.tabs.query({ url })).toHaveLength(1);
});
