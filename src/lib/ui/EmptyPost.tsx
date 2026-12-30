import { MAIN_SHORTCUTS } from './shortcut-list';
import { ShortcutTable } from './Shortcuts';

export function EmptyPost() {
  return (
    <section className="panel panel--empty" aria-label="No open bookmark">
      <p>Choose a bookmark to read it here.</p>
      <ShortcutTable shortcuts={MAIN_SHORTCUTS} />
    </section>
  );
}
