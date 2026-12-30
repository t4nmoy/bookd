import { browser } from 'wxt/browser';

export async function openDashboard(): Promise<void> {
  const url = browser.runtime.getURL('/dashboard.html');
  const [tab] = await browser.tabs.query({ url });
  if (tab?.id === undefined) {
    await browser.tabs.create({ url });
    return;
  }
  await browser.tabs.update(tab.id, { active: true });
  if (tab.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
}
