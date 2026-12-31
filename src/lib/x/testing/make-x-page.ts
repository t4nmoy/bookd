// Made-up Bookmarks answers in the shape that test 1 found on X. No real post is in this file.
// The end-to-end tests load this file outside Vite, so it imports with relative paths only.
import { TOPICS } from '../../testing/make-post';

export type XPostKind =
  | 'plain'
  | 'photo'
  | 'two-photos'
  | 'video'
  | 'gif'
  | 'link'
  | 'link-small'
  | 'long'
  | 'long-link'
  | 'article'
  | 'quote'
  | 'quote-article'
  | 'old-author'
  | 'visibility'
  | 'tombstone'
  | 'empty';

const FIRST_ID = 1_900_000_000_000_000_000n;
const FIRST_SORT_INDEX = 1_850_000_000_000_000_000n;
const LONG_SENTENCE = 'This made-up sentence makes the post longer than a short post can be. ';

const idOf = (n: number): string => String(FIRST_ID + BigInt(n));

function xUser(n: number, layout: 'new' | 'old') {
  const k = n % 3;
  const names = { created_at: 'Mon Jan 05 10:00:00 +0000 2015', name: `Made Up Author ${k}`, screen_name: `madeup_author${k}` };
  const picture = `https://pbs.twimg.com/profile_images/${idOf(500 + k)}/made-up_normal.jpg`;
  const user = {
    __typename: 'User',
    id: `VXNlcjo${9000 + k}`,
    rest_id: String(9000 + k),
    is_blue_verified: k === 0,
    privacy: { protected: false },
    verification: { verified: false },
  };
  return layout === 'new'
    ? { ...user, core: names, avatar: { image_url: picture } }
    : { ...user, legacy: { ...names, profile_image_url_https: picture } };
}

function xMedia(n: number, type: 'photo' | 'video' | 'animated_gif', position: number, handle: string) {
  const mediaId = idOf(300_000 + n * 10 + position);
  const address = {
    photo: `https://pbs.twimg.com/media/MadeUp${n}x${position}.jpg`,
    video: `https://pbs.twimg.com/amplify_video_thumb/${mediaId}/img/MadeUp.jpg`,
    animated_gif: `https://pbs.twimg.com/tweet_video_thumb/MadeUp${n}.jpg`,
  }[type];
  // The second picture of a post is one that X keeps in larger sizes too.
  const [width, height, largeWidth, largeHeight] = position === 1 ? [3000, 2000, 2048, 1365] : [1200, 800, 1200, 800];
  const video =
    type === 'photo'
      ? {}
      : {
          video_info: {
            aspect_ratio: [3, 2],
            ...(type === 'video' ? { duration_millis: 12_000 } : {}),
            variants: [
              { bitrate: 832_000, content_type: 'video/mp4', url: `https://video.twimg.com/amplify_video/${mediaId}/vid/MadeUp.mp4?tag=1` },
              ...(type === 'video'
                ? [
                    {
                      bitrate: 10_368_000,
                      content_type: 'video/mp4',
                      url: `https://video.twimg.com/amplify_video/${mediaId}/vid/MadeUpLarge.mp4?tag=1`,
                    },
                  ]
                : []),
            ],
          },
        };
  return {
    display_url: `pic.x.com/madeupmedia${n}`,
    expanded_url: `https://x.com/${handle}/status/${idOf(n)}/${type === 'photo' ? 'photo' : 'video'}/${position + 1}`,
    ...(type === 'photo' ? { ext_alt_text: `A made-up picture, number ${position + 1} of post ${n}` } : {}),
    ext_media_availability: { status: 'Available' },
    id_str: mediaId,
    indices: [0, 23],
    media_key: `${type === 'photo' ? 3 : 13}_${mediaId}`,
    media_url_https: address,
    original_info: { focus_rects: [], height, width },
    sizes: { large: { h: largeHeight, resize: 'fit', w: largeWidth }, thumb: { h: 150, resize: 'crop', w: 150 } },
    type,
    // Every media item of one post shares one short link.
    url: `https://t.co/madeupmedia${n}`,
    ...video,
  };
}

function xCard(n: number, url: string, name: 'summary' | 'summary_large_image') {
  const text = (key: string, value: string) => ({ key, value: { string_value: value, type: 'STRING' } });
  const image = (key: string, size: string, width: number, height: number) => ({
    key,
    value: {
      image_value: { height, url: `https://pbs.twimg.com/card_img/${idOf(800_000 + n)}/MadeUp?format=jpg&name=${size}`, width },
      type: 'IMAGE',
    },
  });
  const wide =
    name === 'summary'
      ? []
      : [
          image('summary_photo_image', '600x314', 600, 314),
          image('summary_photo_image_large', '800x419', 800, 419),
          image('summary_photo_image_original', 'orig', 1200, 628),
          image('photo_image_full_size', '600x314', 600, 314),
          image('photo_image_full_size_large', '800x419', 800, 419),
          image('photo_image_full_size_original', 'orig', 1200, 628),
        ];
  return {
    rest_id: url,
    legacy: {
      name,
      url,
      binding_values: [
        image('thumbnail_image', '280x280', 280, 280),
        text('title', `Made-up card title ${n}`),
        text('description', `A made-up description of the page that post ${n} links to.`),
        image('thumbnail_image_large', '420x420', 420, 420),
        text('domain', 'example.com'),
        ...wide,
        text('card_url', url),
        image('thumbnail_image_original', 'orig', 628, 628),
      ],
    },
  };
}

function xArticle(n: number) {
  return {
    article_results: {
      result: {
        id: `QXJ0aWNsZTo${700_000 + n}`,
        rest_id: idOf(700_000 + n),
        title: `Made-up article ${n}`,
        preview_text: `The first lines of made-up article ${n} about ${TOPICS[n % 4]}.`,
        cover_media: {
          media_info: {
            __typename: 'ApiImage',
            original_img_height: 900,
            original_img_url: `https://pbs.twimg.com/media/MadeUpCover${n}.jpg`,
            original_img_width: 1600,
          },
        },
        lifecycle_state: { modified_at_secs: 1_790_000_000 },
        metadata: { first_published_at_secs: 1_790_000_000 },
      },
    },
  };
}

function xTweet(n: number, kind: XPostKind, given?: string): Record<string, unknown> {
  const id = idOf(n);
  const author = xUser(n, kind === 'old-author' ? 'old' : 'new');
  const handle = `madeup_author${n % 3}`;
  const text = given ?? `Made-up post ${n} about ${TOPICS[n % 4]}`;
  const entities: Record<string, unknown[]> = { hashtags: [], symbols: [], timestamps: [], urls: [], user_mentions: [] };
  const legacy: Record<string, unknown> = {
    bookmark_count: 1,
    bookmarked: true,
    conversation_id_str: id,
    created_at: 'Wed Oct 10 20:19:24 +0000 2018',
    display_text_range: [0, text.length],
    entities,
    favorite_count: 3,
    favorited: false,
    full_text: text,
    id_str: id,
    is_quote_status: false,
    lang: 'en',
    quote_count: 0,
    reply_count: 0,
    retweet_count: 0,
    retweeted: false,
    user_id_str: author.rest_id,
  };
  const tweet: Record<string, unknown> = {
    __typename: 'Tweet',
    rest_id: id,
    core: { user_results: { result: author } },
    edit_control: { edit_tweet_ids: [id], editable_until_msecs: '1539206364000', edits_remaining: '5', is_edit_eligible: true },
    is_translatable: false,
    legacy,
    unmention_data: {},
    views: { count: '100', state: 'EnabledWithCount' },
  };

  const media = {
    photo: [xMedia(n, 'photo', 0, handle)],
    'two-photos': [xMedia(n, 'photo', 0, handle), xMedia(n, 'photo', 1, handle)],
    video: [xMedia(n, 'video', 0, handle)],
    gif: [xMedia(n, 'animated_gif', 0, handle)],
  }[kind as string];
  if (media) {
    entities.media = media;
    legacy.extended_entities = { media };
    legacy.full_text = `${text} ${media[0]!.url}`;
  }

  if (kind === 'link' || kind === 'link-small') {
    const url = `https://t.co/madeuplink${n}`;
    entities.urls = [
      {
        display_url: `example.com/made-up-${n}`,
        expanded_url: `https://example.com/made-up-${n}`,
        indices: [text.length + 1, text.length + 24],
        url,
      },
    ];
    legacy.full_text = `${text} ${url}`;
    tweet.card = xCard(n, url, kind === 'link' ? 'summary_large_image' : 'summary');
  }

  if (kind === 'long' || kind === 'long-link') {
    const url = `https://t.co/madeuplong${n}`;
    const long = `${text}. ${LONG_SENTENCE.repeat(5)}`.trim();
    const link = {
      display_url: `example.com/long-read-${n}`,
      expanded_url: `https://example.com/long-read-${n}`,
      indices: [long.length + 1, long.length + 24],
      url,
    };
    legacy.full_text = `${long.slice(0, 279)}…`;
    tweet.note_tweet = {
      is_expandable: true,
      note_tweet_results: {
        result: {
          id: `Tm90ZVR3ZWV0Oj${n}`,
          text: kind === 'long-link' ? `${long} ${url}` : long,
          entity_set: { hashtags: [], symbols: [], urls: kind === 'long-link' ? [link] : [], user_mentions: [] },
        },
      },
    };
  }

  if (kind === 'article') {
    const url = `https://t.co/madeuparticle${n}`;
    legacy.full_text = url;
    tweet.article = xArticle(n);
    // Seen on X: the card of an article post has only an ID.
    tweet.card = { rest_id: url };
  }

  if (kind === 'quote' || kind === 'quote-article') {
    const quoted = xTweet(n + 1000, kind === 'quote' ? 'plain' : 'article');
    legacy.is_quote_status = true;
    legacy.quoted_status_id_str = quoted.rest_id;
    legacy.quoted_status_permalink = {
      display: 'x.com/madeup/status/…',
      expanded: `https://x.com/madeup/status/${String(quoted.rest_id)}`,
      url: `https://t.co/madeupquote${n}`,
    };
    tweet.quoted_status_result = { result: quoted };
  }
  return tweet;
}

// The object at tweet_results.result. undefined for 'empty': X then sends an empty tweet_results.
// text replaces the made-up text of the post.
export function makeXPost(n: number, kind: XPostKind = 'plain', text?: string): unknown {
  if (kind === 'empty') return undefined;
  if (kind === 'tombstone') {
    return { __typename: 'TweetTombstone', tombstone: { __typename: 'TextTombstone', text: { text: 'This Post is unavailable.' } } };
  }
  if (kind === 'visibility') {
    // Seen on X: the post inside the wrapper has no __typename of its own.
    const { __typename: _dropped, ...tweet } = xTweet(n, 'plain', text);
    return { __typename: 'TweetWithVisibilityResults', limitedActionResults: { limited_actions: [] }, tweet };
  }
  return xTweet(n, kind, text);
}

function cursorEntry(type: 'Top' | 'Bottom', value: string, sortIndex: bigint) {
  return {
    entryId: `cursor-${type.toLowerCase()}-${sortIndex}`,
    sortIndex: String(sortIndex),
    content: {
      __typename: 'TimelineTimelineCursor',
      cursorType: type,
      entryType: 'TimelineTimelineCursor',
      value,
      ...(type === 'Bottom' ? { stopOnEmptyResponse: true } : {}),
    },
  };
}

export function makeXPage(posts: { n: number; kind?: XPostKind; text?: string }[], bottomCursor: string | null): unknown {
  const first = FIRST_SORT_INDEX;
  const entries: unknown[] = posts.map(({ n, kind, text }, i) => {
    const result = makeXPost(n, kind, text);
    return {
      entryId: `tweet-${idOf(n)}`,
      sortIndex: String(first - BigInt(i)),
      content: {
        __typename: 'TimelineTimelineItem',
        entryType: 'TimelineTimelineItem',
        itemContent: {
          __typename: 'TimelineTweet',
          itemType: 'TimelineTweet',
          tweet_results: result === undefined ? {} : { result },
          tweetDisplayType: 'Tweet',
        },
      },
    };
  });
  entries.push(cursorEntry('Top', 'made-up-top-cursor', first + 1n));
  if (bottomCursor !== null) entries.push(cursorEntry('Bottom', bottomCursor, first - BigInt(posts.length)));
  return {
    data: {
      bookmark_timeline_v2: {
        timeline: { instructions: [{ type: 'TimelineAddEntries', entries }], responseObjects: { feedbackActions: [] } },
      },
    },
  };
}

type Json = Record<string, any>;

function toNewTweet(old: Json): Json {
  const { __typename, rest_id, core, legacy, card, note_tweet, article, quoted_status_result: quoted } = old;
  const cover = article?.article_results.result;
  return {
    ...(__typename ? { __typename } : {}),
    rest_id,
    core,
    details: { created_at_ms: Date.parse(legacy.created_at), full_text: legacy.full_text },
    legacy: { conversation_id_str: rest_id, lang: legacy.lang },
    url_entities: legacy.entities.urls,
    // X's new answer has no alt text.
    media_entities2: (legacy.extended_entities?.media ?? []).map(({ ext_alt_text: _alt, ...item }: Json) => item),
    ...(card ? { card } : {}),
    ...(note_tweet ? { note_tweet } : {}),
    ...(cover
      ? {
          article: {
            article_results: {
              result: {
                rest_id: cover.rest_id,
                title: cover.title,
                preview_text: cover.preview_text,
                cover_media_results: { result: cover.cover_media },
              },
            },
          },
        }
      : {}),
    ...(quoted ? { quoted_tweet_results: { result: toNewTweet(quoted.result) } } : {}),
  };
}

// The same page in the layout that X's BookmarkTimeline request answers with.
export function toNewLayout(page: unknown): unknown {
  const timeline = (page as Json).data.bookmark_timeline_v2.timeline;
  const entries = timeline.instructions[0].entries.map(({ entryId, sortIndex, content }: Json) => {
    const result = content.itemContent?.tweet_results.result;
    if (!content.itemContent) {
      return {
        entry_id: entryId,
        sort_index: sortIndex,
        content: { __typename: content.__typename, cursor_type: content.cursorType, value: content.value },
      };
    }
    const converted = result?.tweet
      ? { __typename: result.__typename, tweet: toNewTweet(result.tweet) }
      : result?.legacy
        ? toNewTweet(result)
        : result;
    return {
      entry_id: entryId,
      sort_index: sortIndex,
      content: { __typename: content.__typename, itemContent: { tweet_results: converted ? { result: converted } : {} } },
    };
  });
  return { data: { bookmark_timeline_v2: { timeline: { instructions: [{ __typename: 'TimelineAddEntries', entries }] } } } };
}
