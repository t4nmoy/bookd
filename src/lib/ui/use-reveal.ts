import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

// The keyboard went to this item. A new object for each step.
export interface Reveal {
  id: string;
}

interface RevealDeps {
  // Below 0: the list does not have it.
  indexOf(id: string): number;
  scrollTo(index: number): void;
  // false: it is not on the page yet.
  focus(id: string): boolean;
}

// Scrolls to the item and gives it the focus. The result holds the ID of an item that comes onto the page later and then takes the focus.
export function useReveal(reveal: Reveal | null, deps: RevealDeps): RefObject<string | null> {
  const wanted = useRef<string | null>(null);
  const latest = useRef(deps);
  useLayoutEffect(() => {
    latest.current = deps;
  });
  // The step that the last list took. It must not take the focus out of the search box again.
  const before = useRef(reveal);
  useEffect(() => {
    if (reveal === null || reveal === before.current) return;
    const { indexOf, scrollTo, focus } = latest.current;
    const index = indexOf(reveal.id);
    if (index < 0) return;
    scrollTo(index);
    if (!focus(reveal.id)) wanted.current = reveal.id;
  }, [reveal]);
  return wanted;
}
