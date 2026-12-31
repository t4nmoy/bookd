import { browser } from 'wxt/browser';
import type { CheckFrom, ToBackground } from './messages';

export function toBackground(message: ToBackground): void {
  // The status line shows what the service worker does, so a send that fails needs no handling here.
  void browser.runtime.sendMessage(message).catch(() => {});
}

// For a page that opens, or that the user comes back to.
export function askForCheck(from: CheckFrom): void {
  if (document.visibilityState === 'visible') toBackground({ type: 'sync/check', from });
}
