import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fileOf } from '@/lib/media/media-files';
import type { PostMedia } from '@/lib/media/media-of';
import { useOrganize } from './organize';

const COPIED_MS = 2000;

function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="button--quiet mediatools__copy"
      onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {copied ? <Check /> : <Copy />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy text'}</span>
    </button>
  );
}

function DownloadButton({ label, media }: { label: string; media: PostMedia[] }) {
  const { actions } = useOrganize();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="button--quiet"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void actions.download(media).finally(() => setBusy(false));
      }}
    >
      <Download />
      {label}
    </button>
  );
}

interface MediaToolsProps {
  media: PostMedia;
  // The text that Bookd read in the picture.
  text?: string;
  // All media of the post, for the button that saves them together.
  all?: PostMedia[];
}

export function MediaTools({ media, text = '', all = [] }: MediaToolsProps) {
  const files = all.filter((one) => fileOf(one) !== null);
  return (
    <div className="mediatools">
      {text !== '' && <CopyText text={text} />}
      {fileOf(media) !== null && <DownloadButton label="Download" media={[media]} />}
      {files.length > 1 && <DownloadButton label={`Download all ${files.length}`} media={files} />}
    </div>
  );
}
