import { browser } from 'wxt/browser';
import { toBackground } from '@/lib/sync/to-background';
import type { SyncLine } from './sync-text';

// The way on from a sync that stopped.
export function SyncActions({ line }: { line: SyncLine }) {
  if (line.busy) return null;
  const openX = line.action === 'open-x';
  return (
    <div className="syncactions">
      {openX && (
        <button type="button" className="button--main" onClick={() => void browser.tabs.create({ url: 'https://x.com/' })}>
          Open X
        </button>
      )}
      <button
        type="button"
        className={openX ? undefined : 'button--main'}
        onClick={() => toBackground({ type: 'sync/request', kind: 'resume' })}
      >
        Sync
      </button>
    </div>
  );
}
