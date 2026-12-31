import { expect, it } from 'vitest';
import { UnknownShapeError, XAnswerError, parseBookmarksPage, readSavedPost } from './parse';
import { type XPostKind, makeXPage, toNewLayout } from './testing/make-x-page';

const parse = (posts: { n: number; kind?: XPostKind }[], cursor: string | null = 'next') => parseBookmarksPage(makeXPage(posts, cursor));
const first = (kind: XPostKind) => parse([{ n: 1, kind }]).entries[0]!.post;

it('reads a plain post', () => {
  const page = parse([{ n: 1 }]);
  expect(page.bottomCursor).toBe('next');
  expect(page.unavailable).toBe(0);
  expect(page.entries[0]!.sortIndex).toMatch(/^\d{20}$/);
  expect(page.entries[0]!.post).toMatchObject({
    id: expect.stringMatching(/^\d+$/),
    lang: 'en',
    quoted: null,
    links: [],
    media: [],
    article: null,
  });
  expect(page.entries[0]!.post.text).toBe('Made-up post 1 about postgres indexes');
  expect(page.entries[0]!.post.author.handle).not.toBe('');
  expect(Number.isFinite(page.entries[0]!.post.createdAt)).toBe(true);
  expect((page.entries[0]!.raw as { rest_id: string }).rest_id).toBe(page.entries[0]!.post.id);
});

it('uses the long text of a long post', () => {
  expect(first('long').text.length).toBeGreaterThan(280);
});

it('puts the full address in place of a short link, and drops the media link', () => {
  const link = first('link');
  expect(link.text).toContain(link.links[0]!.expandedUrl);
  expect(link.text).not.toContain('https://t.co/');
  expect(first('photo').text).not.toContain('https://t.co/');
});

it('takes the links of a long post from its long text', () => {
  const post = first('long-link');
  expect(post.links).toHaveLength(1);
  expect(post.text.length).toBeGreaterThan(280);
  expect(post.text).toContain(post.links[0]!.expandedUrl);
  expect(post.text).not.toContain('https://t.co/');
});

it('reads an X Article, also in a quoted post, and drops the short link that is its only text', () => {
  const article = { id: expect.stringMatching(/^\d+$/), title: expect.stringMatching(/.+/), previewText: expect.stringMatching(/.+/) };
  expect(first('article')).toMatchObject({ text: '', links: [], article });
  expect(first('quote-article').quoted).toMatchObject({ text: '', article });
});

it('decodes the three escaped characters', () => {
  const page = makeXPage([{ n: 1 }], null) as any;
  page.data.bookmark_timeline_v2.timeline.instructions[0].entries[0].content.itemContent.tweet_results.result.legacy.full_text =
    'a &amp; b &lt;c&gt;';
  expect(parseBookmarksPage(page).entries[0]!.post.text).toBe('a & b <c>');
});

it('reads photos with their alt text, and the thumbnail of a video or GIF', () => {
  expect(first('photo').media).toEqual([
    {
      type: 'photo',
      url: expect.stringContaining('https://pbs.twimg.com/media/'),
      videoUrl: '',
      alt: expect.any(String),
      width: 1200,
      height: 800,
    },
  ]);
  expect(first('photo').media[0]!.alt).not.toBe('');
  expect(first('two-photos').media).toHaveLength(2);
  expect(first('video').media[0]).toMatchObject({ type: 'video', url: expect.stringContaining('https://pbs.twimg.com/') });
  expect(first('gif').media[0]!.type).toBe('animated_gif');
});

it('reads the title and description of a link card', () => {
  expect(first('link').links[0]).toMatchObject({
    expandedUrl: expect.stringContaining('https://example.com/'),
    cardTitle: expect.stringMatching(/.+/),
    cardDescription: expect.stringMatching(/.+/),
  });
});

it('reads the quoted post', () => {
  const quote = first('quote');
  expect(quote.quoted).toMatchObject({
    id: expect.stringMatching(/^\d+$/),
    text: expect.stringMatching(/.+/),
    media: [],
    links: [],
    article: null,
  });
  expect(quote.quoted!.author.handle).not.toBe('');
});

it('reads the author from the new and the old layout', () => {
  expect(first('plain').author).toEqual(first('old-author').author);
});

it('skips a post that is not available, and counts it', () => {
  const page = parse([{ n: 1 }, { n: 2, kind: 'tombstone' }, { n: 3, kind: 'empty' }, { n: 4 }]);
  expect(page.entries).toHaveLength(2);
  expect(page.unavailable).toBe(2);
  expect(page.unread).toEqual([]);
});

it('reads a post that X wraps with visibility results', () => {
  expect(first('visibility').text).not.toBe('');
});

it('reads the empty last page', () => {
  expect(parse([], 'same')).toEqual({ entries: [], unavailable: 0, unread: [], uncertain: false, bottomCursor: 'same' });
});

it('keeps a post once when X sends it twice', () => {
  expect(parse([{ n: 1 }, { n: 1 }]).entries).toHaveLength(1);
});

it('refuses an answer with an unknown shape', () => {
  expect(() => parseBookmarksPage({ data: {} })).toThrow(UnknownShapeError);
  expect(() => parseBookmarksPage(null)).toThrow(UnknownShapeError);
  const page = makeXPage([{ n: 1 }], null) as any;
  delete page.data.bookmark_timeline_v2.timeline.instructions[0].entries[0].content.itemContent.tweet_results.result.legacy.full_text;
  expect(() => parseBookmarksPage(page)).toThrow(UnknownShapeError);
});

const resultOf = (page: any, i = 0) =>
  page.data.bookmark_timeline_v2.timeline.instructions[0].entries[i].content.itemContent.tweet_results.result;

it('removes a short link that it cannot expand, with the space before it', () => {
  const page = makeXPage([{ n: 1 }], 'next');
  resultOf(page).legacy.full_text = 'See https://t.co/unknown1 this\nhttps://t.co/unknown2';
  expect(parseBookmarksPage(page).entries[0]!.post.text).toBe('See this');
});

it('keeps the post when its quoted post cannot be read', () => {
  const page = makeXPage([{ n: 1, kind: 'quote' }], 'next');
  delete resultOf(page).quoted_status_result.result.core;
  const parsed = parseBookmarksPage(page);
  expect(parsed.entries).toHaveLength(1);
  expect(parsed.entries[0]!.post.quoted).toBeNull();
});

it('skips a media item of a type it does not know', () => {
  const page = makeXPage([{ n: 1, kind: 'two-photos' }], 'next');
  resultOf(page).legacy.extended_entities.media[0].type = 'hologram';
  expect(parseBookmarksPage(page).entries[0]!.post.media).toHaveLength(1);
});

it('reads a page that comes with errors, and says that posts can be missing', () => {
  const page = makeXPage([{ n: 1 }], 'next') as any;
  page.errors = [{ message: 'Dependency: Unspecified' }];
  expect(parseBookmarksPage(page)).toMatchObject({ uncertain: true, unavailable: 0 });
  expect(parseBookmarksPage(page).entries).toHaveLength(1);
  expect(parse([{ n: 1 }]).uncertain).toBe(false);
});

it('takes errors with no post for a fault of X, not for a new shape and not for the end of the list', () => {
  const empty = makeXPage([], 'next') as any;
  empty.errors = [{ message: 'Timeout: Unspecified' }];
  expect(() => parseBookmarksPage(empty)).toThrow(XAnswerError);
  expect(() => parseBookmarksPage({ errors: [{ message: 'x' }] })).toThrow(XAnswerError);
  expect(() => parseBookmarksPage({ errors: [{ message: 'x' }], data: {} })).toThrow(XAnswerError);
});

it('skips one post that it cannot read, and names it so that its saved copy stays', () => {
  const page = makeXPage([{ n: 1 }, { n: 2 }, { n: 3 }], 'next');
  const id = resultOf(page, 1).rest_id;
  delete resultOf(page, 1).core;
  const parsed = parseBookmarksPage(page);
  expect(parsed.entries.map((entry) => entry.post.text)).toEqual([
    'Made-up post 1 about postgres indexes',
    'Made-up post 3 about rate limits',
  ]);
  expect(parsed).toMatchObject({ unavailable: 1, unread: [id] });
});

it('treats a record type it does not know like a post it cannot read', () => {
  const page = makeXPage([{ n: 1 }, { n: 2 }], 'next');
  const id = resultOf(page, 1).rest_id;
  resultOf(page, 1).__typename = 'TweetInANewWrapper';
  expect(parseBookmarksPage(page)).toMatchObject({ unavailable: 1, unread: [id] });
});

it('stops when more than two posts of a page cannot be read', () => {
  const page = makeXPage([{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }, { n: 5 }], 'next');
  for (const i of [0, 1, 2]) delete resultOf(page, i).core;
  expect(() => parseBookmarksPage(page)).toThrow(UnknownShapeError);
});

it('knows both names of a post that X does not show', () => {
  const page = makeXPage([{ n: 1 }, { n: 2, kind: 'tombstone' }, { n: 3, kind: 'tombstone' }], 'next');
  resultOf(page, 2).__typename = 'TweetUnavailable';
  expect(parseBookmarksPage(page)).toMatchObject({ unavailable: 2, unread: [] });
});

it('cleans the short links of old posts too', () => {
  const page = makeXPage([{ n: 1, kind: 'link' }], 'next');
  resultOf(page).legacy.entities.urls[0].url = 'http://t.co/oldlink1';
  resultOf(page).legacy.full_text = 'Old post http://t.co/oldlink1 http://t.co/oldmedia1';
  expect(parseBookmarksPage(page).entries[0]!.post.text).toBe('Old post https://example.com/made-up-1');
});

it('does not read a post whose ID or handle could not go into a link', () => {
  const page = makeXPage([{ n: 1 }, { n: 2 }, { n: 3 }], 'next');
  resultOf(page, 0).rest_id = '12/../34';
  resultOf(page, 1).core.user_results.result.core.screen_name = 'a/b';
  expect(parseBookmarksPage(page).entries.map((entry) => entry.post.text)).toEqual(['Made-up post 3 about rate limits']);
});

it('reads the file of a video and of a GIF', () => {
  expect(first('video').media[0]!.videoUrl).toMatch(/^https:\/\/video\.twimg\.com\/.+\.mp4/);
  expect(first('gif').media[0]!.videoUrl).toMatch(/^https:\/\/video\.twimg\.com\/.+\.mp4/);
  expect(first('photo').media[0]!.videoUrl).toBe('');
});

const rawPost = (json: unknown) =>
  (json as any).data.bookmark_timeline_v2.timeline.instructions[0].entries[0].content.itemContent.tweet_results.result;
const mp4 = (name: string, bitrate: number) => ({
  bitrate,
  content_type: 'video/mp4',
  url: `https://video.twimg.com/amplify_video/1/vid/${name}.mp4`,
});

function videoOf(variants: unknown[]) {
  const json = makeXPage([{ n: 1, kind: 'video' }], null);
  rawPost(json).legacy.extended_entities.media[0].video_info.variants = variants;
  return parseBookmarksPage(json).entries[0]!.post.media[0]!;
}

const videoFileOf = (variants: unknown[]) => videoOf(variants).videoUrl;

it('takes the best mp4 file that is not larger than 720p', () => {
  const playlist = { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/amplify_video/1/pl/list.m3u8' };
  expect(videoFileOf([playlist, mp4('small', 288_000), mp4('full-hd', 10_368_000), mp4('hd', 2_176_000), mp4('medium', 832_000)])).toMatch(
    /\/hd\.mp4$/,
  );
});

it('takes the smallest mp4 file when every file is larger than 720p', () => {
  expect(videoFileOf([mp4('largest', 25_000_000), mp4('large', 10_368_000)])).toMatch(/\/large\.mp4$/);
});

it('has no video file when X lists only a playlist', () => {
  const video = videoOf([{ content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/amplify_video/1/pl/list.m3u8' }]);
  expect(video.videoUrl).toBe('');
  expect(video.bestVideo).toBeUndefined();
});

it('keeps the largest mp4 file for a download, with its size', () => {
  // The made-up video is 12 seconds long.
  expect(videoOf([mp4('hd', 2_000_000), mp4('full-hd', 10_000_000)]).bestVideo).toEqual({ url: mp4('full-hd', 0).url, bytes: 15_000_000 });
  // X gives no length for a GIF.
  expect(first('gif').media[0]!.bestVideo).toEqual({ url: first('gif').media[0]!.videoUrl, bytes: 0 });
  expect(first('photo').media[0]!.bestVideo).toBeUndefined();
});

it('reads the wide picture of a large link card, and the square picture of a small one', () => {
  expect(first('link').links[0]).toMatchObject({
    cardImageUrl: expect.stringMatching(/^https:\/\/pbs\.twimg\.com\/card_img\/.+name=800x419$/),
    cardImageSquare: false,
  });
  expect(first('link-small').links[0]).toMatchObject({ cardImageUrl: expect.stringMatching(/name=420x420$/), cardImageSquare: true });
});

it('reads the cover of an article', () => {
  expect(first('article').article!.coverUrl).toMatch(/^https:\/\/pbs\.twimg\.com\/media\//);
  expect(first('quote-article').quoted!.article!.coverUrl).not.toBe('');
});

it('reads the community note', () => {
  const json = makeXPage([{ n: 1 }], null);
  rawPost(json).birdwatch_pivot = { subtitle: { text: 'A made-up note that adds context.' } };
  expect(parseBookmarksPage(json).entries[0]!.post.communityNote).toBe('A made-up note that adds context.');
  expect(first('plain').communityNote).toBe('');
});

it('reads a saved post again, and gives null for one it cannot read', () => {
  const { post, raw } = parse([{ n: 1, kind: 'two-photos' }]).entries[0]!;
  expect(readSavedPost(raw)).toEqual(post);
  expect(readSavedPost({ madeUp: 1 })).toBeNull();
  expect(readSavedPost(undefined)).toBeNull();
});

const KINDS: XPostKind[] = [
  'plain',
  'photo',
  'two-photos',
  'video',
  'gif',
  'link',
  'link-small',
  'long',
  'long-link',
  'article',
  'quote',
  'quote-article',
  'visibility',
];

it.each(KINDS)('reads the same from the new layout: %s', (kind) => {
  const page = makeXPage([{ n: 1, kind }], 'next');
  const old = parseBookmarksPage(page);
  const read = parseBookmarksPage(toNewLayout(page));
  const { raw: _raw, ...entry } = old.entries[0]!;
  const media = entry.post.media.map((item) => ({ ...item, alt: '' }));
  expect(read.bottomCursor).toBe('next');
  expect(read.entries[0]).toMatchObject({ ...entry, post: { ...entry.post, media } });
  expect(readSavedPost(read.entries[0]!.raw)).toEqual(read.entries[0]!.post);
});

it('counts a post that is not available in the new layout', () => {
  const page = toNewLayout(makeXPage([{ n: 1 }, { n: 2, kind: 'tombstone' }, { n: 3, kind: 'empty' }], 'next'));
  expect(parseBookmarksPage(page)).toMatchObject({ unavailable: 2, unread: [] });
});
