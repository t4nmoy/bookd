import type { Link } from '@/lib/model';
import { isWebAddress } from './format';

export interface TextPart {
  text: string;
  href: string | null;
}

// A web address, a handle, a hashtag with a letter in it, or a stock symbol.
const LINKABLE =
  /(https?:\/\/\S+)|(?<![\w@./])@(\w{1,15})\b|(?<![\p{L}\p{N}_#&/])#([\p{L}\p{N}_]*[\p{L}_][\p{L}\p{N}_]*)|(?<![\w$])\$([A-Za-z]{1,6}(?:[._][A-Za-z]{1,2})?)(?!\w)/gu;

function addressPart(found: string, links: Link[]): TextPart {
  const known = links
    .filter((link) => isWebAddress(link.expandedUrl) && found.startsWith(link.expandedUrl))
    .sort((a, b) => b.expandedUrl.length - a.expandedUrl.length)[0];
  if (known) return { text: known.displayUrl, href: known.expandedUrl };
  // A sentence mark after an address is not part of the address.
  const address = found.replace(/[.,;:!?…'")\]]+$/, '');
  return { text: address, href: address };
}

// links are the links of the post: for these, X gave the exact address and a short form.
export function textParts(text: string, links: Link[]): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(LINKABLE)) {
    const [whole, address, handle, hashtag, symbol] = match;
    let part: TextPart;
    if (address !== undefined) part = addressPart(address, links);
    else if (handle !== undefined) part = { text: whole, href: `https://x.com/${handle}` };
    else if (hashtag !== undefined) part = { text: whole, href: `https://x.com/hashtag/${encodeURIComponent(hashtag)}` };
    else part = { text: whole, href: `https://x.com/search?q=%24${symbol}` };

    if (match.index > end) parts.push({ text: text.slice(end, match.index), href: null });
    parts.push(part);
    end = match.index + (address === undefined ? whole.length : part.href!.length);
  }
  if (end < text.length) parts.push({ text: text.slice(end), href: null });
  return parts;
}
