import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { lastExportAt, saveLibraryFile } from '@/lib/backup/export-library';
import type { LibraryDb } from '@/lib/db/library';
import type { ListCounts } from '@/lib/db/list';
import type { StartDownload } from '@/lib/media/download';
import type { Account } from '@/lib/model';
import type { Run } from './actions';
import { EXPORT_PROBLEM, exportLines } from './backup-text';
import { ConfirmDialog } from './ConfirmDialog';

interface ExportDialogProps {
  db: LibraryDb;
  account: Account;
  counts: ListCounts;
  tagCount: number;
  startDownload: StartDownload;
  run: Run;
  onClose(): void;
}

export function ExportDialog({ db, account, counts, tagCount, startDownload, run, onClose }: ExportDialogProps) {
  const last = useLiveQuery(() => lastExportAt(db), [db]);
  const [busy, setBusy] = useState(false);
  if (last === undefined) return null;
  return (
    <ConfirmDialog
      title="Export library"
      lines={exportLines({ bookmarks: counts.all, tags: tagCount, notes: counts.notes }, last)}
      action={busy ? 'Saving' : 'Save file'}
      danger={false}
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        setBusy(true);
        run(async () => {
          await saveLibraryFile(db, account, startDownload, Date.now());
          onClose();
        }, EXPORT_PROBLEM);
      }}
    />
  );
}
