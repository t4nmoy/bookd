import { Check, Circle, Clock, LoaderCircle, RefreshCw, Square, TriangleAlert } from 'lucide-react';
import { toBackground } from '@/lib/sync/to-background';
import type { DialogAsk } from './actions';
import { SideMenu } from './SideMenu';
import type { SyncLine as Line } from './sync-text';
import { Tip } from './Tip';

const ICONS = { never: Circle, busy: LoaderCircle, waiting: Clock, problem: TriangleAlert, done: Check };

interface SyncLineProps {
  line: Line;
  meaning?: string | null;
  // The sidebar is a strip of icons: the button then shows the state.
  strip?: boolean;
  // Not given before there is a library.
  onAsk?(dialog: DialogAsk): void;
  onShortcuts(): void;
}

export function SyncLine({ line, meaning = null, strip = false, onAsk, onShortcuts }: SyncLineProps) {
  const Icon = ICONS[line.kind];
  const showsState = strip && line.kind !== 'done' && line.kind !== 'never';
  return (
    <footer className="syncline" data-kind={line.kind}>
      {meaning !== null && (
        <p className="syncline__meaning" aria-live="polite">
          {meaning}
        </p>
      )}
      <Icon className="syncline__icon" />
      <Tip text={line.text}>
        <p className="syncline__text" role="status">
          {line.short}
        </p>
      </Tip>
      {line.busy ? (
        <Tip text={`${line.text} Click to stop.`}>
          <button type="button" className="button--icon" aria-label="Stop the sync" onClick={() => toBackground({ type: 'sync/stop' })}>
            {showsState ? <Icon className="syncline__state" /> : <Square />}
          </button>
        </Tip>
      ) : (
        <Tip text={showsState ? line.text : `Sync. ${line.text}`}>
          <button
            type="button"
            className="button--icon"
            aria-label="Sync"
            onClick={() => toBackground({ type: 'sync/request', kind: 'resume' })}
          >
            {showsState ? <Icon className="syncline__state" /> : <RefreshCw />}
          </button>
        </Tip>
      )}
      <SideMenu busy={line.busy} onAsk={onAsk} onShortcuts={onShortcuts} />
    </footer>
  );
}
