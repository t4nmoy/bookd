import { useRef, useState } from 'react';
import { type ImportCounts, importLibrary, planImport } from '@/lib/backup/import-library';
import { type LibraryFile, readLibraryFile } from '@/lib/backup/library-file';
import type { LibraryDb } from '@/lib/db/library';
import type { Account } from '@/lib/model';
import { toBackground } from '@/lib/sync/to-background';
import type { Run } from './actions';
import { CHOOSE_LINES, FILE_PROBLEMS, IMPORT_PROBLEM, doneLines, importLines } from './backup-text';
import { ConfirmDialog } from './ConfirmDialog';

interface ImportDialogProps {
  db: LibraryDb;
  account: Account;
  run: Run;
  onClose(): void;
}

// What the dialog says, with its button when there is something to do.
interface Step {
  lines: string[];
  // The file that the button imports. Without one, the button chooses a file.
  file?: LibraryFile;
  action?: string;
}

const hasNew = (counts: ImportCounts) => Object.values(counts).some((count) => count > 0);

export function ImportDialog({ db, account, run, onClose }: ImportDialogProps) {
  const [step, setStep] = useState<Step>({ lines: CHOOSE_LINES, action: 'Choose a file' });
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const work = (write: () => Promise<Step>) => {
    setBusy(true);
    run(async () => {
      setStep(await write());
      setBusy(false);
    }, IMPORT_PROBLEM);
  };
  const read = async (chosen: File): Promise<Step> => {
    const file = readLibraryFile(await chosen.text());
    if (typeof file === 'string') return { lines: [FILE_PROBLEMS[file]], action: 'Choose another file' };
    const { counts } = await planImport(db, file);
    const lines = importLines(file, counts, account);
    return hasNew(counts) ? { lines, file, action: 'Import' } : { lines };
  };
  const save = async (file: LibraryFile): Promise<Step> => {
    const counts = await importLibrary(db, file);
    toBackground({ type: 'index/ensure', userId: account.userId });
    return { lines: doneLines(counts) };
  };

  const { lines, file, action } = step;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={({ target }) => {
          const chosen = target.files?.[0];
          if (chosen) work(() => read(chosen));
          // The same file can be chosen again, after a change of it.
          target.value = '';
        }}
      />
      <ConfirmDialog
        title="Import library"
        lines={lines}
        action={busy && file ? 'Importing' : action}
        danger={false}
        busy={busy}
        onClose={onClose}
        onConfirm={() => (file ? work(() => save(file)) : input.current?.click())}
      />
    </>
  );
}
