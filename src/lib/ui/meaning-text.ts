import type { IndexState, SightState } from '@/lib/indexer/messages';

const number = (count: number) => count.toLocaleString('en');
const bookmarks = (count: number) => (count === 1 ? '1 bookmark' : `${number(count)} bookmarks`);

function downloadText(what: string, size: string, { model, download }: Pick<SightState, 'model' | 'download'>): string | null {
  if (model !== 'loading' || download === null || download === 1) return null;
  return `${what}: downloading the model (${size}), ${Math.round(download * 100)}%.`;
}

// What the reader does now, for the line under the sync line. pictures: the bookmarks whose pictures wait. null: there is nothing to say.
export function meaningText(state: IndexState | null, jobs: { pending: number; failed: number }, pictures = 0): string | null {
  if (state?.full) return 'Search by meaning stopped: the disk is full. Search by words still works.';
  if (state?.model === 'error') {
    return 'Search by meaning is not ready: Bookd could not load its model. Bookd tries again when you open this page. Search by words still works.';
  }
  if (state?.sight?.model === 'error') {
    return '"What pictures show" is not ready: Bookd could not load its model. Bookd tries again when you open this page. The other ways of search still work.';
  }
  const download = state && downloadText('Search by meaning', '110 MB', state);
  if (download) return download;
  if (jobs.pending > 0) return `Search by meaning: reading your bookmarks, ${number(jobs.pending)} left.`;
  const sightDownload = state?.sight && downloadText('What pictures show', '154 MB', state.sight);
  if (sightDownload) return sightDownload;
  if (state?.sight && state.sight.left > 0) return `What pictures show: looking at your pictures, ${number(state.sight.left)} left.`;
  if (pictures > 0 && state?.noPictures) {
    return `X gives no pictures now, so the text in the pictures of ${bookmarks(pictures)} waits. Bookd tries again when you open this page.`;
  }
  if (pictures > 0) return `Reading the text in your pictures, ${bookmarks(pictures)} left.`;
  return null;
}
