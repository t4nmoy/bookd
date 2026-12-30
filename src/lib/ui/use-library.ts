import { useMemo } from 'react';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import type { Account } from '@/lib/model';
import { accountItem } from '@/lib/sync/status';
import { useStoredItem } from './stored';

// undefined until the stored account is read; null when no account is known.
export function useLibrary(): { db: LibraryDb; account: Account } | null | undefined {
  const account = useStoredItem(accountItem);
  const loaded = account !== undefined;
  const userId = account?.userId;
  const handle = account?.handle ?? '';
  return useMemo(() => {
    if (!loaded) return undefined;
    return userId ? { db: openLibrary(userId), account: { userId, handle } } : null;
  }, [loaded, userId, handle]);
}
