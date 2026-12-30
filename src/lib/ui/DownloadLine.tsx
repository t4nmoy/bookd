import { useEffect, useRef, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { savedCopy } from '@/lib/db/saved-copy';
import { askX } from '@/lib/images/fetch-picture';
import type { MediaFile } from '@/lib/media/media-files';
import { type Folder, type SaveCounts, type SaveEnd, filesDone, saveFiles } from '@/lib/media/save-files';
import { Bar } from './Bar';
import { saveText } from './media-text';

export interface DownloadJob {
  files: MediaFile[];
  folder: Folder;
}

interface DownloadLineProps {
  db: LibraryDb;
  job: DownloadJob;
  onEnd(): void;
  onClose(): void;
}

// Saves the files of the job while it is on the page, and says how far it is.
export function DownloadLine({ db, job, onEnd, onClose }: DownloadLineProps) {
  const [counts, setCounts] = useState<SaveCounts | null>(null);
  const [end, setEnd] = useState<SaveEnd | null>(null);
  const stop = useRef<AbortController>(null);
  const ended = useRef(onEnd);
  useEffect(() => {
    ended.current = onEnd;
  });
  useEffect(() => {
    const own = new AbortController();
    stop.current = own;
    let away = false;
    setEnd(null);
    void saveFiles(job.files, job.folder, { ask: askX, copyOf: (file) => savedCopy(db, file) }, own.signal, (now) => {
      if (!away) setCounts(now);
    }).then((result) => {
      if (away) return;
      setCounts(result.counts);
      setEnd(result.end);
      ended.current();
    });
    return () => {
      away = true;
      own.abort();
    };
  }, [db, job]);
  const now = counts ?? { total: job.files.length, saved: 0, there: 0, copies: 0, gone: 0, failed: 0 };
  return (
    <div className="notebar">
      <p>{saveText(job.folder.name, now, end)}</p>
      {end === null ? (
        <button type="button" onClick={() => stop.current?.abort()}>
          Stop
        </button>
      ) : (
        <button type="button" onClick={onClose}>
          Close
        </button>
      )}
      {end === null && <Bar label="Download" share={filesDone(now) / now.total} />}
      {/* The line changes with each file: a screen reader says only the end. */}
      <span className="visually-hidden" role="status">
        {end !== null && saveText(job.folder.name, now, end)}
      </span>
    </div>
  );
}
