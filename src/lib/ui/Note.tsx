import { useEffect, useRef, useState } from 'react';
import { NOTE_MAX } from '@/lib/db/edits';

export const NOTE_SAVE_MS = 400;

interface NoteProps {
  // The note in the library.
  saved: string;
  onSave(note: string): void;
}

// Saves by itself: a moment after the last key, when the field loses the focus, and when it leaves the page.
export function Note({ saved, onSave }: NoteProps) {
  const [text, setText] = useState(saved);
  // After the first key the field owns the text: the library then answers with older texts of this field.
  const typed = useRef(false);
  const sent = useRef(saved);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text, onSave });
  latest.current = { text, onSave };

  const save = useRef(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const now = latest.current;
    if (now.text === sent.current) return;
    sent.current = now.text;
    now.onSave(now.text);
  }).current;

  useEffect(() => {
    if (typed.current) return;
    sent.current = saved;
    setText(saved);
  }, [saved]);

  useEffect(() => save, [save]);

  return (
    <label className="note">
      <span className="panel__heading">Your note</span>
      <textarea
        value={text}
        rows={3}
        maxLength={NOTE_MAX}
        placeholder="Write a note for yourself"
        onChange={(event) => {
          typed.current = true;
          setText(event.target.value);
          if (timer.current !== null) clearTimeout(timer.current);
          timer.current = setTimeout(save, NOTE_SAVE_MS);
        }}
        onBlur={save}
      />
    </label>
  );
}
