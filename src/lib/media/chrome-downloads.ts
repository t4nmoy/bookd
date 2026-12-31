import { browser } from 'wxt/browser';

// A file with the same name stays, and the new one gets a number.
export const startDownload = (address: string, name: string) =>
  browser.downloads.download({ url: address, filename: name, conflictAction: 'uniquify' });
