import { browser } from 'wxt/browser';
import type { ToBackground } from '@/lib/sync/messages';

export function toBackground(message: ToBackground): void {
  // The status line shows what the service worker does, so a send that fails needs no handling here.
  void browser.runtime.sendMessage(message).catch(() => {});
}
