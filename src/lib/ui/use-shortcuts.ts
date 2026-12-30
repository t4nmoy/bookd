import { useEffect, useRef } from 'react';

export interface ShortcutHandlers {
  search(): void;
  // 1: the next bookmark. -1: the one before.
  move(step: 1 | -1): void;
  // The same in the grid of pictures.
  moveSideways(step: 1 | -1): void;
  tags(): void;
  select(): void;
  openOnX(): void;
  sidebar(): void;
  help(): void;
  escape(): void;
  undo(): void;
}

const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit'];

function takesText(target: Element): boolean {
  // A menu that closes keeps the focus in its field for a moment.
  if (target.closest('[data-closed]')) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.includes(target.type);
  return target.closest('textarea, select, [contenteditable]') !== null;
}

// The arrow keys already do something there: open the menu, change the volume, scroll the post, turn its pictures, move a border.
const UP_AND_DOWN = '[aria-haspopup], video, .panel, [role="separator"]';
const OWN_KEYS: Record<string, string> = {
  ArrowUp: UP_AND_DOWN,
  ArrowDown: UP_AND_DOWN,
  ArrowLeft: 'video, .panel .gallery, [role="separator"]',
  ArrowRight: 'video, .panel .gallery, [role="separator"]',
};

// A closed menu stays on the page for a moment. The keys work again at once.
const isOverlayOpen = () => document.querySelector(':is([role="menu"], [role="dialog"], [role="alertdialog"]):not([data-closed])') !== null;

const KEYS: Record<string, (on: ShortcutHandlers) => void> = {
  '/': (on) => on.search(),
  j: (on) => on.move(1),
  k: (on) => on.move(-1),
  ArrowDown: (on) => on.move(1),
  ArrowUp: (on) => on.move(-1),
  ArrowRight: (on) => on.moveSideways(1),
  ArrowLeft: (on) => on.moveSideways(-1),
  t: (on) => on.tags(),
  x: (on) => on.select(),
  o: (on) => on.openOnX(),
  '[': (on) => on.sidebar(),
  '?': (on) => on.help(),
  Escape: (on) => on.escape(),
};

export function useShortcuts(handlers: ShortcutHandlers): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : document.body;
      if (takesText(target) || isOverlayOpen()) return;
      if (event.altKey) return;
      if (event.metaKey || event.ctrlKey) {
        if (event.key.toLowerCase() !== 'z' || event.shiftKey) return;
        event.preventDefault();
        latest.current.undo();
        return;
      }
      const own = OWN_KEYS[event.key];
      if (own !== undefined && target.closest(own)) return;
      const run = Object.hasOwn(KEYS, event.key) ? KEYS[event.key] : undefined;
      if (!run) return;
      event.preventDefault();
      run(latest.current);
    };
    // In the capture phase: an Escape that closes a menu arrives here while the menu is still open.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
