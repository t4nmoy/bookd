import type { Article, Author, Bookmark, Link, Media, ParsedEntry, ParsedPage, Post, QuotedPost } from '@/lib/model';

// X changed how its answer looks. The reader needs an update, and a retry does not help.
export class UnknownShapeError extends Error {}

// X answered with an error and nothing to read. This can pass, so the sync tries again.
export class XAnswerError extends Error {}

const MAX_UNREAD_PER_PAGE = 2;
const UNAVAILABLE_TYPES = new Set(['TweetTombstone', 'TweetUnavailable']);

function at(value: unknown, ...path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function textAt(value: unknown, ...path: string[]): string | null {
  const found = at(value, ...path);
  return typeof found === 'string' ? found : null;
}

function listAt(value: unknown, ...path: string[]): unknown[] {
  const found = at(value, ...path);
  return Array.isArray(found) ? found : [];
}

// X has two layouts of its answer. A library also keeps saved posts in the older one.
function firstList(...lists: unknown[][]): unknown[] {
  return lists.find((list) => list.length > 0) ?? [];
}

function numberAt(value: unknown, ...path: string[]): number {
  const found = at(value, ...path);
  return typeof found === 'number' ? found : 0;
}

// The post itself, 'unavailable' when X lists it and does not show it, or 'unknown' for a record type that is new.
function unwrap(result: unknown): { tweet: unknown } | 'unavailable' | 'unknown' {
  if (result === undefined || result === null) return 'unavailable';
  const type = at(result, '__typename');
  if (type === 'Tweet') return { tweet: result };
  const wrapped = type === 'TweetWithVisibilityResults' ? at(result, 'tweet') : undefined;
  if (wrapped !== undefined && wrapped !== null) return { tweet: wrapped };
  return typeof type === 'string' && UNAVAILABLE_TYPES.has(type) ? 'unavailable' : 'unknown';
}

function readAuthor(user: unknown): Author {
  const handle = textAt(user, 'core', 'screen_name') ?? textAt(user, 'legacy', 'screen_name');
  // The handle goes into the link to the post.
  if (!handle || !/^\w+$/.test(handle)) throw new UnknownShapeError('A post has no author handle.');
  return {
    id: textAt(user, 'rest_id') ?? '',
    name: textAt(user, 'core', 'name') ?? textAt(user, 'legacy', 'name') ?? handle,
    handle,
    avatarUrl: textAt(user, 'avatar', 'image_url') ?? textAt(user, 'legacy', 'profile_image_url_https') ?? '',
  };
}

// The wide pictures come first: a large card has a square picture too.
const CARD_IMAGE_KEYS = ['photo_image_full_size', 'summary_photo_image', 'player_image', 'thumbnail_image'].flatMap((name) => [
  `${name}_large`,
  name,
  `${name}_original`,
]);

function readLinks(items: unknown[], card: unknown): Link[] {
  const links: Link[] = [];
  for (const item of items) {
    const url = textAt(item, 'url');
    const expandedUrl = textAt(item, 'expanded_url');
    if (!url || !expandedUrl || links.some((link) => link.url === url)) continue;
    links.push({
      url,
      expandedUrl,
      displayUrl: textAt(item, 'display_url') ?? expandedUrl,
      cardTitle: '',
      cardDescription: '',
      cardImageUrl: '',
      cardImageSquare: false,
    });
  }

  const cardUrl = textAt(card, 'legacy', 'url');
  const link = links.find((candidate) => candidate.url === cardUrl);
  if (link) {
    const images = new Map<string, string>();
    for (const binding of listAt(card, 'legacy', 'binding_values')) {
      const value = textAt(binding, 'value', 'string_value') ?? '';
      const key = at(binding, 'key');
      if (key === 'title') link.cardTitle = value;
      if (key === 'description') link.cardDescription = value;
      const image = textAt(binding, 'value', 'image_value', 'url');
      if (typeof key === 'string' && image) images.set(key, image);
    }
    const imageKey = CARD_IMAGE_KEYS.find((key) => images.has(key));
    link.cardImageUrl = imageKey === undefined ? '' : images.get(imageKey)!;
    link.cardImageSquare = imageKey?.startsWith('thumbnail_image') ?? false;
  }
  return links;
}

// Above the bitrate of a 720p file on X, a video starts slowly and the panel is too narrow to show the gain.
const MAX_VIDEO_BITRATE = 2_500_000;

function readVideoFiles(item: unknown): Pick<Media, 'videoUrl' | 'bestVideo'> {
  const files = listAt(item, 'video_info', 'variants')
    .filter((variant) => at(variant, 'content_type') === 'video/mp4' && textAt(variant, 'url'))
    .map((variant) => ({ url: textAt(variant, 'url')!, bitrate: numberAt(variant, 'bitrate') }))
    .sort((a, b) => a.bitrate - b.bitrate);
  const shown = files.findLast((file) => file.bitrate <= MAX_VIDEO_BITRATE) ?? files[0];
  const best = files.at(-1);
  if (!shown || !best) return { videoUrl: '' };
  const seconds = numberAt(item, 'video_info', 'duration_millis') / 1000;
  return { videoUrl: shown.url, bestVideo: { url: best.url, bytes: Math.round((best.bitrate * seconds) / 8) } };
}

function readMedia(item: unknown): Media | null {
  const type = at(item, 'type');
  const url = textAt(item, 'media_url_https');
  if (!url || (type !== 'photo' && type !== 'video' && type !== 'animated_gif')) return null;
  return {
    type,
    url,
    ...readVideoFiles(item),
    alt: textAt(item, 'ext_alt_text') ?? '',
    width: numberAt(item, 'original_info', 'width'),
    height: numberAt(item, 'original_info', 'height'),
  };
}

function readArticle(article: unknown): Article | null {
  const id = textAt(article, 'rest_id');
  const title = textAt(article, 'title');
  if (!id || title === null) return null;
  return {
    id,
    title,
    previewText: textAt(article, 'preview_text') ?? '',
    coverUrl:
      textAt(article, 'cover_media_results', 'result', 'media_info', 'original_img_url') ??
      textAt(article, 'cover_media', 'media_info', 'original_img_url') ??
      '',
  };
}

const ESCAPED: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };

function cleanText(text: string, links: Link[]): string {
  const expanded = new Map(links.map((link) => [link.url, link.expandedUrl]));
  return (
    text
      // A short link that is not in the list is a media link, or one X added for a quoted post or an article.
      .replace(/( ?)(https?:\/\/t\.co\/\w+)/g, (_match, space: string, url: string) => {
        const address = expanded.get(url);
        return address === undefined ? '' : space + address;
      })
      .replace(/&(?:amp|lt|gt);/g, (escaped) => ESCAPED[escaped]!)
      .trim()
  );
}

function readQuotable(tweet: unknown): QuotedPost {
  const id = textAt(tweet, 'rest_id');
  if (!id || !/^\d+$/.test(id)) throw new UnknownShapeError('A post has no ID.');

  const note = at(tweet, 'note_tweet', 'note_tweet_results', 'result');
  const longText = textAt(note, 'text');
  const text = longText ?? textAt(tweet, 'details', 'full_text') ?? textAt(tweet, 'legacy', 'full_text');
  if (text === null) throw new UnknownShapeError(`Post ${id} has no text.`);

  const createdAt = numberAt(tweet, 'details', 'created_at_ms') || Date.parse(textAt(tweet, 'legacy', 'created_at') ?? '');
  if (!Number.isFinite(createdAt)) throw new UnknownShapeError(`Post ${id} has no date.`);

  // A long post keeps the links of its long text apart from the links of its first 280 characters.
  const linkItems = [
    ...(longText === null ? [] : listAt(note, 'entity_set', 'urls')),
    ...firstList(listAt(tweet, 'url_entities'), listAt(tweet, 'legacy', 'entities', 'urls')),
  ];
  const links = readLinks(linkItems, at(tweet, 'card'));
  return {
    id,
    author: readAuthor(at(tweet, 'core', 'user_results', 'result')),
    text: cleanText(text, links),
    createdAt,
    media: firstList(listAt(tweet, 'media_entities2'), listAt(tweet, 'legacy', 'extended_entities', 'media'))
      .map(readMedia)
      .filter((item) => item !== null),
    links,
    article: readArticle(at(tweet, 'article', 'article_results', 'result')),
  };
}

function readQuoted(result: unknown): QuotedPost | null {
  const shown = unwrap(result);
  if (typeof shown === 'string') return null;
  try {
    return readQuotable(shown.tweet);
  } catch (error) {
    // A quoted post that cannot be read must not cost the bookmark itself.
    if (error instanceof UnknownShapeError) return null;
    throw error;
  }
}

function readPost(tweet: unknown): Post {
  return {
    ...readQuotable(tweet),
    lang: textAt(tweet, 'legacy', 'lang') ?? '',
    quoted: readQuoted(at(tweet, 'quoted_tweet_results', 'result') ?? at(tweet, 'quoted_status_result', 'result')),
    communityNote: textAt(tweet, 'birdwatch_pivot', 'subtitle', 'text') ?? '',
  };
}

// raw is what savePage kept of X's answer for one post.
export function readSavedPost(raw: unknown): Post | null {
  const shown = unwrap(raw);
  if (typeof shown === 'string') return null;
  try {
    return readPost(shown.tweet);
  } catch (error) {
    if (error instanceof UnknownShapeError) return null;
    throw error;
  }
}

// The bookmark with every part that its saved answer has: an older version of Bookd read fewer of them.
export function readAgain(bookmark: Bookmark, raw: unknown): Bookmark {
  return { ...bookmark, ...readSavedPost(raw) };
}

export function parseBookmarksPage(json: unknown): ParsedPage {
  const hasErrors = listAt(json, 'errors').length > 0;
  const instructions = at(json, 'data', 'bookmark_timeline_v2', 'timeline', 'instructions');
  if (!Array.isArray(instructions)) {
    if (hasErrors) throw new XAnswerError('X answered with an error.');
    throw new UnknownShapeError("X's answer has no list of bookmarks.");
  }

  const entries: ParsedEntry[] = [];
  const seen = new Set<string>();
  const unread: string[] = [];
  let unreadCount = 0;
  let firstProblem = '';
  let unavailable = 0;
  let bottomCursor: string | null = null;
  for (const entry of instructions.flatMap((instruction) => listAt(instruction, 'entries'))) {
    const entryId = textAt(entry, 'entry_id') ?? textAt(entry, 'entryId') ?? '';
    if (entryId.startsWith('cursor-bottom-')) {
      bottomCursor = textAt(entry, 'content', 'value') ?? bottomCursor;
      continue;
    }
    if (!entryId.startsWith('tweet-')) continue;

    const result = at(entry, 'content', 'itemContent', 'tweet_results', 'result');
    const shown = unwrap(result);
    if (shown === 'unavailable') {
      unavailable += 1;
      continue;
    }

    let post: Post | null = null;
    let problem = 'A post has a record type that Bookd does not know.';
    if (shown !== 'unknown') {
      try {
        post = readPost(shown.tweet);
      } catch (error) {
        if (!(error instanceof UnknownShapeError)) throw error;
        problem = error.message;
      }
    }
    const sortIndex = textAt(entry, 'sort_index') ?? textAt(entry, 'sortIndex');
    if (post === null || sortIndex === null || !/^\d{1,20}$/.test(sortIndex)) {
      if (post !== null) problem = `The entry of post ${post.id} has no sort index.`;
      firstProblem ||= problem;
      unavailable += 1;
      unreadCount += 1;
      const listedId = entryId.slice('tweet-'.length);
      if (/^\d+$/.test(listedId)) unread.push(listedId);
      continue;
    }
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    // Padded, so that the order of the strings is the order of the numbers.
    entries.push({ post, raw: result, sortIndex: sortIndex.padStart(20, '0') });
  }

  // With errors and no post that could be read, the answer says nothing about the list. An empty page would look like its end.
  if (hasErrors && entries.length === 0) throw new XAnswerError('X answered with an error and no post.');
  // One odd post must not stop a sync. Many of them mean that X changed its answer.
  if (unreadCount > MAX_UNREAD_PER_PAGE || (unreadCount > 0 && entries.length === 0)) {
    throw new UnknownShapeError(firstProblem);
  }
  return { entries, unavailable, unread, uncertain: hasErrors, bottomCursor };
}
