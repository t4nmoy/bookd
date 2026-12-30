import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TAG_NAME_MAX, cleanTagName } from '@/lib/db/tags';

interface NameFieldProps {
  // For a screen reader.
  label: string;
  initial?: string;
  placeholder?: string;
  // Why a name cannot be taken. null: it can.
  problemOf?(name: string): string | null;
  // Not called for an empty name or the old one.
  onSave(name: string): void;
  // The caller takes the field off the page. byKey: the user ended it with Enter or Esc.
  onClose(byKey: boolean): void;
}

// true while the mouse button or a finger is down.
function usePress() {
  const pressed = useRef(false);
  useEffect(() => {
    const down = () => {
      pressed.current = true;
    };
    const up = () => {
      pressed.current = false;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return pressed;
}

// A press can end with no "up": the browser takes it for a drag or a scroll.
function atEndOfPress(run: () => void): void {
  const end = () => {
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    run();
  };
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}

export function NameField({ label, initial = '', placeholder, problemOf = () => null, onSave, onClose }: NameFieldProps) {
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const problemId = useId();
  const field = useRef<HTMLInputElement>(null);
  const pressed = usePress();
  // The field can lose the focus once more while it leaves the page.
  const closed = useRef(false);
  useLayoutEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const end = (save: boolean, byKey: boolean) => {
    if (closed.current) return;
    const next = cleanTagName(name);
    const isNew = save && next !== '' && next !== initial;
    const refused = isNew ? problemOf(next) : null;
    if (refused !== null && byKey) {
      setProblem(refused);
      return;
    }
    closed.current = true;
    const saveIt = () => {
      if (isNew && refused === null) onSave(next);
    };
    if (!pressed.current) {
      saveIt();
      onClose(byKey);
      return;
    }
    // The page must not move under a press: its click would then miss the button. The save comes before that click.
    atEndOfPress(() => {
      saveIt();
      setTimeout(() => onClose(byKey));
    });
  };

  return (
    <span className="namefield">
      <input
        ref={field}
        value={name}
        aria-label={label}
        aria-invalid={problem !== null || undefined}
        aria-describedby={problem === null ? undefined : problemId}
        placeholder={placeholder}
        maxLength={TAG_NAME_MAX}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setName(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          // Enter also ends a word of an input method.
          if (event.nativeEvent.isComposing) return;
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault();
          end(event.key === 'Enter', true);
        }}
        onBlur={(event) => {
          // The whole window lost the focus: the user comes back to the field.
          if (document.activeElement !== event.currentTarget) end(true, false);
        }}
      />
      {problem !== null && (
        <span className="namefield__problem" id={problemId} role="alert">
          {problem}
        </span>
      )}
    </span>
  );
}

// A button and the field in its place take turns. After a key, the button gets the focus back.
export function useInPlace() {
  // Each field has a number of its own. 0: the button.
  const [turn, setTurn] = useState(0);
  const turns = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);
  const byKey = useRef(false);
  useEffect(() => {
    if (turn > 0 || !byKey.current) return;
    byKey.current = false;
    opener.current?.focus();
  }, [turn]);
  return {
    turn,
    opener,
    start: () => {
      turns.current += 1;
      setTurn(turns.current);
    },
    stop: (key: boolean) => {
      byKey.current = key;
      // The press that ended this field can have opened the next one.
      setTurn((now) => (now === turn ? 0 : now));
    },
  };
}
