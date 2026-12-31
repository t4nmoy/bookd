import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { removalFacts, removeBookmarks } from '@/lib/db/edits';
import type { LibraryDb } from '@/lib/db/library';
import type { ListCounts } from '@/lib/db/list';
import { acceptAllProposals } from '@/lib/db/proposals';
import { deleteTag, mergeTags, splitTag } from '@/lib/db/tags';
import type { SplitAnswer } from '@/lib/indexer/messages';
import type { StartDownload } from '@/lib/media/download';
import type { Account, Tag } from '@/lib/model';
import type { DialogAsk, Run } from './actions';
import { ConfirmDialog } from './ConfirmDialog';
import { DownloadDialog } from './DownloadDialog';
import type { DownloadJob } from './DownloadLine';
import { ExportDialog } from './ExportDialog';
import { ImportDialog } from './ImportDialog';
import { MergeDialog } from './MergeDialog';
import { SplitDialog } from './SplitDialog';
import { ACCEPT_ALL_LINES, SAVE_PROBLEM, acceptAllTitle, deleteTagLines, removeLines, removeTitle } from './organize-text';

interface RemoveProps {
  db: LibraryDb;
  bookmarkIds: string[];
  run: Run;
  onClose(): void;
  onRemoved(bookmarkIds: string[]): void;
}

function Remove({ db, bookmarkIds, run, onClose, onRemoved }: RemoveProps) {
  const facts = useLiveQuery(() => removalFacts(db, bookmarkIds), [db, bookmarkIds]);
  const nothingLeft = facts?.total === 0;
  useEffect(() => {
    if (nothingLeft) onClose();
  }, [nothingLeft, onClose]);
  if (!facts || nothingLeft) return null;
  return (
    <ConfirmDialog
      title={removeTitle(facts.total)}
      lines={removeLines(facts)}
      action="Remove"
      onClose={onClose}
      onConfirm={() =>
        run(async () => {
          await removeBookmarks(db, bookmarkIds);
          onClose();
          onRemoved(bookmarkIds);
        })
      }
    />
  );
}

interface LibraryDialogsProps {
  db: LibraryDb;
  account: Account;
  ask: DialogAsk | null;
  tags: Tag[];
  counts: ListCounts;
  onClose(): void;
  // null takes the message away.
  onProblem(text: string | null): void;
  onRemoved(bookmarkIds: string[]): void;
  // The bookmarks of the first tag are in the second one now, and the first tag is gone.
  onMerged(fromId: string, intoId: string): void;
  // Asks the offscreen document which short tags the bookmarks of a tag would get. null: no answer.
  preview(tagId: string): Promise<SplitAnswer | null>;
  onDownload(job: DownloadJob): void;
  startDownload: StartDownload;
}

export function LibraryDialogs({
  db,
  account,
  ask,
  tags,
  counts,
  onClose,
  onProblem,
  onRemoved,
  onMerged,
  preview,
  onDownload,
  startDownload,
}: LibraryDialogsProps) {
  if (ask === null) return null;
  const run: Run = (write, problem = SAVE_PROBLEM) => {
    onProblem(null);
    write().catch((error) => {
      console.error('Bookd could not save a change.', error);
      onProblem(problem);
      onClose();
    });
  };

  switch (ask.kind) {
    case 'merge':
      return (
        <MergeDialog
          tag={ask.tag}
          others={tags.filter((tag) => tag.id !== ask.tag.id)}
          onClose={onClose}
          onMerge={(intoId) =>
            run(async () => {
              await mergeTags(db, ask.tag.id, intoId);
              onClose();
              onMerged(ask.tag.id, intoId);
            })
          }
        />
      );
    case 'delete-tag':
      return (
        <ConfirmDialog
          title={`Delete the tag "${ask.tag.name}"?`}
          lines={deleteTagLines(counts.byTag.get(ask.tag.id) ?? 0)}
          action="Delete tag"
          onClose={onClose}
          onConfirm={() =>
            run(async () => {
              await deleteTag(db, ask.tag.id);
              onClose();
            })
          }
        />
      );
    case 'split':
      return (
        <SplitDialog
          tag={ask.tag}
          existing={tags.filter((tag) => tag.id !== ask.tag.id).map((tag) => tag.name)}
          preview={preview}
          onClose={onClose}
          onSplit={(answer) =>
            run(async () => {
              const mainId = answer.main === null ? null : await splitTag(db, ask.tag.id, answer.main, answer.extras);
              onClose();
              if (mainId !== null && mainId !== ask.tag.id) onMerged(ask.tag.id, mainId);
            })
          }
        />
      );
    case 'remove':
      return <Remove db={db} bookmarkIds={ask.bookmarkIds} run={run} onClose={onClose} onRemoved={onRemoved} />;
    case 'download':
      return (
        <DownloadDialog
          db={db}
          media={ask.media}
          from={ask.from}
          kind={ask.shown}
          onProblem={onProblem}
          onClose={onClose}
          onStart={(job) => {
            onProblem(null);
            onClose();
            onDownload(job);
          }}
        />
      );
    case 'export':
      return (
        <ExportDialog
          db={db}
          account={account}
          counts={counts}
          tagCount={tags.length}
          startDownload={startDownload}
          run={run}
          onClose={onClose}
        />
      );
    case 'import':
      return <ImportDialog db={db} account={account} run={run} onClose={onClose} />;
    case 'accept-all':
      return (
        <ConfirmDialog
          title={acceptAllTitle(ask.count)}
          lines={ACCEPT_ALL_LINES}
          action="Accept all"
          danger={false}
          onClose={onClose}
          onConfirm={() =>
            run(async () => {
              await acceptAllProposals(db);
              onClose();
            })
          }
        />
      );
  }
}
