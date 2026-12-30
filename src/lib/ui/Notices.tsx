import { Clock, TriangleAlert } from 'lucide-react';
import { SyncActions } from './SyncActions';
import type { SyncLine } from './sync-text';

interface NoticesProps {
  // null: the page tells about the sync in another place.
  line: SyncLine | null;
  meaning: string | null;
}

// Above the list, so that a collapsed sidebar hides no problem.
export function Notices({ line, meaning }: NoticesProps) {
  const tells = line?.kind === 'problem' || line?.kind === 'waiting';
  return (
    <>
      {line && tells && (
        <div className="notebar">
          {line.kind === 'waiting' ? <Clock /> : <TriangleAlert />}
          <p>{line.text}</p>
          <SyncActions line={line} />
        </div>
      )}
      {meaning !== null && (
        <div className="notebar">
          <p aria-live="polite">{meaning}</p>
        </div>
      )}
    </>
  );
}
