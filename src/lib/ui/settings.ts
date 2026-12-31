import { storage } from 'wxt/utils/storage';

export type Theme = 'system' | 'light' | 'dark';
export type SidebarState = 'open' | 'strip';

export const themeItem = storage.defineItem<Theme>('local:theme', { fallback: 'system' });
export interface Widths {
  // In px. null: the normal width.
  sidebar: number | null;
  // The share of the list in the room of the list and the post, so that it fits a window of another size.
  list: number | null;
}

export const widthsItem = storage.defineItem<Widths>('local:widths', { fallback: { sidebar: null, list: null } });
export const sidebarItem = storage.defineItem<SidebarState>('local:sidebar', { fallback: 'open' });

// The ways of search that the user can turn on and off.
export interface SearchIn {
  postWords: boolean;
  pictureText: boolean;
  meaning: boolean;
  // What the pictures show. It needs a large model of its own, so it is off until the user wants it.
  pictureMeaning: boolean;
}

export const searchInItem = storage.defineItem<SearchIn>('local:searchIn', {
  fallback: { postWords: true, pictureText: true, meaning: true, pictureMeaning: false },
});

export function applyTheme(theme: Theme): void {
  document.documentElement.style.colorScheme = theme === 'system' ? 'light dark' : theme;
}

// Gives a function that stops it.
export async function followTheme(): Promise<() => void> {
  const stop = themeItem.watch(applyTheme);
  applyTheme(await themeItem.getValue());
  return stop;
}
