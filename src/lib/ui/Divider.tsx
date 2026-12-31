import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';

const KEY_STEP = 20;

interface DividerProps {
  // The style property that gives the part before the border its width.
  name: '--sidebar' | '--share';
  // 'share': of the room from the start of the part to the end of the window.
  unit: 'px' | 'share';
  label: string;
  // null: back to the normal width.
  onSave(value: number | null): void;
}

// The limits are in layout.css alone: a drag asks for a width, and what the page gives is saved.
export function Divider({ name, unit, label, onSave }: DividerProps) {
  const border = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; offset: number; moved: boolean } | null>(null);
  const [percent, setPercent] = useState(0);

  const app = () => border.current!.parentElement!;
  const measure = () => {
    const part = border.current!.previousElementSibling!.getBoundingClientRect();
    return { left: part.left, right: part.right, width: part.width, room: app().getBoundingClientRect().right - part.left };
  };
  const tell = () => {
    const { width, room } = measure();
    if (room > 0) setPercent(Math.round((100 * width) / room));
  };
  const ask = (width: number, room: number) => {
    const value = unit === 'px' ? Math.round(width) : Math.round((10_000 * width) / room) / 10_000;
    app().style.setProperty(name, unit === 'px' ? `${value}px` : String(value));
    return value;
  };
  const moveTo = (x: number) => {
    const { left, room } = measure();
    ask(x - left, room);
  };
  const save = () => {
    const { width, room } = measure();
    onSave(ask(width, room));
    tell();
  };
  const reset = () => {
    app().style.removeProperty(name);
    onSave(null);
    tell();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the first width.
  useLayoutEffect(tell, []);

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    border.current!.setPointerCapture(event.pointerId);
    drag.current = { from: event.clientX, offset: event.clientX - measure().right, moved: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = drag.current;
    if (!now || (!now.moved && event.clientX === now.from)) return;
    now.moved = true;
    moveTo(event.clientX - now.offset);
  };
  const onPointerEnd = () => {
    if (drag.current?.moved) save();
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const { left, right } = measure();
    const places: Record<string, number> = {
      ArrowLeft: right - KEY_STEP,
      ArrowRight: right + KEY_STEP,
      Home: left,
      End: app().getBoundingClientRect().right,
    };
    const place = places[event.key];
    if (place === undefined && event.key !== 'Enter') return;
    event.preventDefault();
    if (place === undefined) return reset();
    moveTo(place);
    save();
  };
  return (
    <div
      ref={border}
      className="divider"
      data-for={name === '--sidebar' ? 'sidebar' : 'list'}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={percent}
      tabIndex={0}
      title="Drag to change the width. Double-click for the normal width."
      onFocus={tell}
      // Else Chrome drags the row that is under the pointer once the border has moved.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDoubleClick={reset}
      onKeyDown={onKeyDown}
    />
  );
}
