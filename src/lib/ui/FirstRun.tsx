import { Check, Circle, LoaderCircle, TriangleAlert } from 'lucide-react';
import { Bar } from './Bar';
import { type Progress, type Step, firstRunSteps } from './first-run';
import { SyncActions } from './SyncActions';
import type { SyncLine } from './sync-text';

const ICONS: Record<Step['state'], typeof Check> = { next: Circle, now: LoaderCircle, done: Check, stopped: TriangleAlert };

interface FirstRunProps {
  progress: Progress;
  line: SyncLine;
  // There is no library and so no sidebar: this card is the whole page.
  alone?: boolean;
}

export function FirstRun({ progress, line, alone = false }: FirstRunProps) {
  const well = line.busy || line.kind === 'done';
  const words = progress.total > 0 ? 'You can already read and search what is here.' : 'Your bookmarks show up here as they load.';
  return (
    <section className="first" aria-label="First steps">
      <h2 className="first__title">Getting your library ready</h2>
      {(alone || !well) && (
        <p className="first__text" role={alone ? 'status' : undefined}>
          {line.text}
        </p>
      )}
      {well && <p className="first__text">{words}</p>}
      {!well && <SyncActions line={line} />}
      <ol className="first__steps">
        {firstRunSteps(progress).map(({ label, detail, state, share }) => {
          const Icon = ICONS[state];
          return (
            <li key={label} data-state={state}>
              <Icon />
              <span>{label}</span>
              <span className="first__detail">{detail}</span>
              {share !== undefined && <Bar label={label} share={share} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Skeleton() {
  return (
    <div className="skeleton" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <div className="skeleton__row" key={i}>
          <span />
          <div>
            <i />
            <i />
            <i />
          </div>
        </div>
      ))}
    </div>
  );
}
