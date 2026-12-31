import { useRef } from 'react';

// What a line of a menu opens comes when the menu is gone: the menu would take the focus from it.
export function useAfterMenu() {
  const next = useRef<(() => void) | null>(null);
  return {
    // For the click on a line.
    then(open: () => void) {
      next.current = open;
    },
    root: {
      onOpenChange(open: boolean) {
        if (open) next.current = null;
      },
      onOpenChangeComplete(open: boolean) {
        if (!open) next.current?.();
      },
    },
    popup: { finalFocus: () => next.current === null },
  };
}
