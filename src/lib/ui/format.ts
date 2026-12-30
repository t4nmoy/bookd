import type { Bookmark, Media } from '@/lib/model';

export function postDate(createdAt: number): string {
  return new Date(createdAt).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' });
}

// For a row of the list: "Yesterday", "Dec 17" in this year, else with the year.
export function shortDate(createdAt: number, now: number): string {
  const date = new Date(createdAt);
  const today = new Date(now);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(today) - day(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const year = date.getFullYear() === today.getFullYear() ? undefined : 'numeric';
  return date.toLocaleDateString('en', { year, month: 'short', day: 'numeric' });
}

export function postAddress({ id, author }: Bookmark): string {
  return `https://x.com/${author.handle}/status/${id}`;
}

export function isWebAddress(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function hostOf(url: string): string | null {
  if (!isWebAddress(url) || !URL.canParse(url)) return null;
  return new URL(url).hostname.replace(/^www\./, '');
}

// The dashboard loads pictures and videos from these two hosts of X and from no other host.
export function isXMediaAddress(url: string | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/(?:pbs|video)\.twimg\.com\//.test(url);
}

export interface PictureFile {
  src: string;
  width: number;
  height: number;
}

// X's picture host keeps a photo in files that fit in a square of this side. The saved address gives the first one.
const SIZES: [name: string, side: number][] = [
  ['medium', 1200],
  ['large', 2048],
  ['4096x4096', 4096],
];

// The files of a photo from the smallest to the largest. X's address form: /media/<id>?format=<type>&name=<size>.
export function pictureFiles({ url, width, height }: Media): PictureFile[] {
  const parts = /^(https:\/\/pbs\.twimg\.com\/media\/[\w-]+)\.(jpg|png|webp)$/.exec(url);
  if (!parts || width <= 0 || height <= 0) return [];
  const longest = Math.max(width, height);
  const files: PictureFile[] = [];
  for (const [name, side] of SIZES) {
    const scale = Math.min(1, side / longest);
    const src = files.length === 0 ? url : `${parts[1]}?format=${parts[2]}&name=${name}`;
    files.push({ src, width: Math.round(width * scale), height: Math.round(height * scale) });
    if (longest <= side) break;
  }
  return files;
}

// One line that says what a bookmark is about: its text, or what it has in place of a text.
export function sampleText(bookmark: Bookmark): string {
  return bookmark.text || bookmark.article?.title || bookmark.quoted?.text || bookmark.links.find((link) => link.cardTitle !== '')?.cardTitle || '';
}
