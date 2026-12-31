import { createContext } from 'react';

// What a list gives the tag menu of its rows.
export interface RowMenu {
  // While a menu is open the list keeps its rows: a choice that takes the row out of the list must not close the menu.
  hold(on: boolean): void;
  // undefined for a row that stays in the list. For a row that leaves when its menu closes: gives the row that takes its place, for the focus, or false when no row is left.
  focusAfter(bookmarkId: string): (() => HTMLElement | false) | undefined;
}

// null where no list is around the row.
export const RowMenuContext = createContext<RowMenu | null>(null);
