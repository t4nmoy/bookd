import { storage } from 'wxt/utils/storage';

// The user read on the first page what Bookd does with their data, and agreed. Before that Bookd takes nothing from X.
export const agreedItem = storage.defineItem<boolean>('local:agreed', { fallback: false });

export async function ifAgreed(run: () => void): Promise<void> {
  if (await agreedItem.getValue()) run();
}
