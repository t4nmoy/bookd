import { useEffect, useState } from 'react';
import { IDLE_STATUS, type SyncStatus } from '@/lib/sync/status';
import { toBackground } from '@/lib/sync/to-background';
import { type SyncLine, syncText } from './sync-text';

const EVERY_MS = 30_000;

export function useSyncLine(status: SyncStatus | undefined, total: number, unfinished: boolean): SyncLine {
  const [now, setNow] = useState(() => Date.now());
  const line = syncText(status ?? IDLE_STATUS, total, Math.max(now, status?.finishedAt ?? 0), unfinished);
  const { busy } = line;
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      // A stopped service worker cannot end the status it left. A message starts it, and it then clears that status.
      if (busy) toBackground({ type: 'sync/ping' });
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [busy]);
  return line;
}
