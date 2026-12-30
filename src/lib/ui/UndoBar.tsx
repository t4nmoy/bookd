import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Undo } from './actions';

export const UNDO_MS = 8000;

interface UndoBarProps {
  undo: Undo | null;
  onUndo(): void;
  onGone(): void;
}

// Always on the page, so that a screen reader says the text when it comes.
export function UndoBar({ undo, onUndo, onGone }: UndoBarProps) {
  const [held, setHeld] = useState(false);
  // The line can go away under the pointer, and then no event says that the pointer left it.
  useEffect(() => setHeld(false), [undo]);
  useEffect(() => {
    if (undo === null || held) return undefined;
    const timer = setTimeout(onGone, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo, held, onGone]);
  return (
    <div
      className="undo"
      aria-live="polite"
      onPointerMove={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {undo && (
        <div className="undo__line">
          <span className="undo__text">{undo.text}</span>
          <button type="button" className="button--quiet" onClick={onUndo}>
            <Undo2 />
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
