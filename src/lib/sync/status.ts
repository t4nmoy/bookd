import { storage } from 'wxt/utils/storage';
import type { Account } from '@/lib/model';
import type { StopKind, SyncMode } from './engine';

export interface SyncStatus {
  status: 'idle' | 'running' | 'waiting' | 'error';
  mode: SyncMode | null;
  pagesRead: number;
  added: number;
  retryAt: number | null;
  error: { kind: StopKind; httpStatus: number | null } | null;
  finishedAt: number | null;
}

export const IDLE_STATUS: SyncStatus = {
  status: 'idle',
  mode: null,
  pagesRead: 0,
  added: 0,
  retryAt: null,
  error: null,
  finishedAt: null,
};

// The service worker writes these two items. The dashboard reads them.
export const syncStatusItem = storage.defineItem<SyncStatus>('local:syncStatus', { fallback: IDLE_STATUS });
export const accountItem = storage.defineItem<Account | null>('local:account', { fallback: null });
