import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { makeBookmark, makeLink, makeMedia, makePost } from '@/lib/testing/make-post';
import { BookmarkPanel } from './BookmarkPanel';
import { fakeOrganize } from './testing';

const PICTURE = 'https://pbs.twimg.com/media/made-up.jpg';
const show = (over: Parameters<typeof makeBookmark>[1]) =>
  render(<BookmarkPanel bookmark={makeBookmark(1, over)} tagIds={[]} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />)
    .container;

afterEach(() => {
  vi.restoreAllMocks();
});

it('shows the text, the author with the avatar, and the way to X', () => {
  const author = { id: 'u1', name: 'Author 1', handle: 'author1', avatarUrl: 'https://pbs.twimg.com/profile_images/1/made-up_normal.jpg' };
  const view = show({ text: 'Line one\nLine two', author });
  expect(screen.getByText('Line one', { exact: false })).toBeTruthy();
  expect(view.querySelector('.panel__avatar img')!.getAttribute('src')).toBe('https://pbs.twimg.com/profile_images/1/made-up_bigger.jpg');
  expect(screen.getByText('Open on X').closest('a')!.getAttribute('href')).toBe('https://x.com/author1/status/1');
});

it('shows the photos of a post in a gallery, with the description under the picture', () => {
  const view = show({ media: [makeMedia('photo', 'a loaf of bread'), makeMedia('photo')] });
  const image = view.querySelector<HTMLImageElement>('.gallery [role="group"]:not([inert]) img')!;
  expect(image.alt).toBe('a loaf of bread');
  expect(image.getAttribute('src')).toBe(PICTURE);
  expect(screen.getByText('a loaf of bread').tagName).toBe('FIGCAPTION');
  expect(view.querySelectorAll('.gallery nav img')).toHaveLength(2);
});

it('keeps a video out of the gallery', () => {
  const view = show({ media: [makeMedia('photo', 'a loaf of bread'), makeMedia('video')] });
  expect(view.querySelectorAll('.gallery img')).toHaveLength(1);
  expect(view.querySelector('.gallery video')).toBeNull();
  expect(view.querySelector('video')).not.toBeNull();
});

it('starts the gallery at the first picture for another bookmark', async () => {
  const media = [makeMedia('photo'), makeMedia('photo')];
  const view = render(
    <BookmarkPanel bookmark={makeBookmark(1, { media })} tagIds={[]} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Next picture' }));
  expect(screen.getByText('2 of 2')).toBeTruthy();
  view.rerender(
    <BookmarkPanel bookmark={makeBookmark(2, { media })} tagIds={[]} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />,
  );
  expect(screen.getByText('1 of 2')).toBeTruthy();
});

it('shows a video with a player that loads nothing before the user starts it', () => {
  const video = show({ media: [makeMedia('video')] }).querySelector('video')!;
  expect(video.getAttribute('src')).toBe('https://video.twimg.com/amplify_video/1/vid/made-up.mp4');
  expect(video.getAttribute('poster')).toBe(PICTURE);
  expect(video.getAttribute('preload')).toBe('none');
  expect(video.hasAttribute('controls')).toBe(true);
  expect(video.loop).toBe(false);
});

it('plays a GIF at once, without sound, again and again', () => {
  const gif = show({ media: [makeMedia('animated_gif')] }).querySelector('video')!;
  expect(gif.hasAttribute('autoplay')).toBe(true);
  expect(gif.loop).toBe(true);
  expect(gif.muted).toBe(true);
  expect(gif.hasAttribute('controls')).toBe(true);
});

it('does not start a GIF for a user who asked for less motion', () => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }) as MediaQueryList,
  );
  const gif = show({ media: [makeMedia('animated_gif')] }).querySelector('video')!;
  expect(gif.hasAttribute('autoplay')).toBe(false);
  expect(gif.getAttribute('preload')).toBe('none');
});

it('shows the thumbnail when the file of a video is not known', () => {
  const view = show({ media: [{ ...makeMedia('video'), videoUrl: '' }] });
  expect(view.querySelector('video')).toBeNull();
  expect(view.querySelector('img')!.getAttribute('src')).toBe(PICTURE);
  expect(screen.getByText('Video')).toBeTruthy();
});

it('shows a link card with its picture, title and description', () => {
  const card = makeLink({
    cardTitle: 'Card title',
    cardDescription: 'Card words',
    cardImageUrl: 'https://pbs.twimg.com/card_img/1/made-up?format=jpg&name=large',
  });
  const view = show({
    links: [card, makeLink({ url: 'https://t.co/b', expandedUrl: 'https://example.org/b', displayUrl: 'example.org/b' })],
  });
  const link = screen.getByText('Card title').closest('a')!;
  expect(link.getAttribute('href')).toBe('https://example.com/a');
  expect(link.querySelector('img')!.getAttribute('src')).toBe(card.cardImageUrl);
  expect(screen.getByText('Card words')).toBeTruthy();
  expect(screen.getByText('example.org/b').closest('a')!.getAttribute('href')).toBe('https://example.org/b');
  expect(view.querySelectorAll('.card')).toHaveLength(1);
  expect(view.querySelector('.card--side')).toBeNull();
});

it('shows a small link card with its square picture at the side', () => {
  const view = show({
    links: [
      makeLink({
        cardTitle: 'Card title',
        cardImageUrl: 'https://pbs.twimg.com/card_img/1/made-up?format=jpg&name=420x420',
        cardImageSquare: true,
      }),
    ],
  });
  expect(view.querySelector('.card--side img')).not.toBeNull();
});

it('does not list a link again that the text has', () => {
  const inText = makeLink({ expandedUrl: 'https://example.com/in-text', displayUrl: 'example.com/in-text' });
  const apart = makeLink({ url: 'https://t.co/b', expandedUrl: 'https://example.org/apart', displayUrl: 'example.org/apart' });
  show({ text: `Read ${inText.expandedUrl} today`, links: [inText, apart] });
  expect(screen.getAllByText('example.com/in-text')).toHaveLength(1);
  expect(screen.getByText('example.com/in-text').getAttribute('href')).toBe('https://example.com/in-text');
  expect(screen.getByText('example.org/apart').closest('li')).not.toBeNull();
});

it('shows an X Article with its cover, also a quoted one', () => {
  const article = {
    id: '900',
    title: 'How rivers move',
    previewText: 'A river carries sand downstream.',
    coverUrl: 'https://pbs.twimg.com/media/cover.jpg',
  };
  const quotedArticle = { id: '901', title: 'Why bread rises', previewText: 'Yeast makes gas.', coverUrl: '' };
  const view = show({ text: '', article, quoted: makePost(9, { text: '', article: quotedArticle }) });
  for (const text of ['How rivers move', 'A river carries sand downstream.', 'Why bread rises', 'Yeast makes gas.']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(view.querySelectorAll('img[src="https://pbs.twimg.com/media/cover.jpg"]')).toHaveLength(1);
});

it('shows the quoted post with its own pictures and links', () => {
  const quoted = makePost(9, {
    text: 'Quoted words',
    media: [makeMedia('photo', 'a quoted picture')],
    links: [makeLink({ cardTitle: 'Quoted card' })],
  });
  show({ quoted });
  expect(screen.getByText('Quoted words')).toBeTruthy();
  expect(screen.getByAltText('a quoted picture')).toBeTruthy();
  expect(screen.getByText('Quoted card')).toBeTruthy();
});

it('shows the community note, with its addresses as links', () => {
  show({ communityNote: 'A made-up note. See https://example.com/source' });
  expect(screen.getByText('Community note')).toBeTruthy();
  expect(screen.getByText('https://example.com/source').getAttribute('href')).toBe('https://example.com/source');
});

it('links the addresses, handles and hashtags in the text', () => {
  show({ text: 'See https://example.com/b by @author2 #bread' });
  expect(screen.getByText('https://example.com/b').getAttribute('href')).toBe('https://example.com/b');
  expect(screen.getByText('@author2').getAttribute('href')).toBe('https://x.com/author2');
  expect(screen.getByText('#bread').getAttribute('href')).toBe('https://x.com/hashtag/bread');
});

it('loads no picture and no video from a host that is not of X', () => {
  const media = [
    { ...makeMedia('photo'), url: 'https://example.com/a.jpg' },
    { ...makeMedia('video'), url: 'https://example.com/b.jpg', videoUrl: 'https://example.com/b.mp4' },
  ];
  const author = { id: 'u1', name: 'Author 1', handle: 'author1', avatarUrl: 'https://example.com/me.jpg' };
  const view = show({ media, author, links: [makeLink({ cardTitle: 'Card title', cardImageUrl: 'javascript:alert(1)' })] });
  expect(view.querySelector('img, video')).toBeNull();
  expect(screen.getByText('Image (no description)')).toBeTruthy();
});

it('says when a bookmark is no longer on X, and goes back', async () => {
  const onClose = vi.fn();
  render(<BookmarkPanel bookmark={makeBookmark(1, { onX: 0 })} tagIds={[]} onClose={onClose} tagsOpen={false} onTagsOpen={() => {}} />);
  expect(screen.getByText('No longer on X')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('shows an address that is not a web address as plain text', () => {
  show({ links: [makeLink({ expandedUrl: 'javascript:alert(1)', displayUrl: 'odd link' })] });
  expect(screen.getByText('odd link').closest('a')).toBeNull();
});

it('shows a bookmark that was saved before these parts were read', () => {
  const old = { type: 'video', url: PICTURE, alt: '', width: 1200, height: 800 } as ReturnType<typeof makeMedia>;
  const view = show({ media: [old], communityNote: undefined as unknown as string });
  expect(view.querySelector('img')!.getAttribute('src')).toBe(PICTURE);
});

const panel = (n: number, tagIds: string[], note = '') => (
  <BookmarkPanel bookmark={makeBookmark(n, { note })} tagIds={tagIds} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />
);
const noteField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your note' });

it('shows the tags by name, and takes one off with its button', async () => {
  const t = fakeOrganize();
  const view = render(t.wrap(panel(1, ['t2', 't1'])));
  expect([...view.container.querySelectorAll('.tag')].map((tag) => tag.textContent)).toEqual(['Bread', 'Pasta']);
  await userEvent.click(screen.getByRole('button', { name: 'Remove the tag Pasta' }));
  expect(t.actions.removeTag).toHaveBeenCalledWith(['1'], 't2');
});

it('marks an automatic tag', async () => {
  const view = render(
    fakeOrganize().wrap(
      <BookmarkPanel
        bookmark={makeBookmark(1)}
        tagIds={['t1', 't2']}
        autoTagIds={['t2']}
        onClose={() => {}}
        tagsOpen={false}
        onTagsOpen={() => {}}
      />,
    ),
  );
  const [bread, pasta] = [...view.container.querySelectorAll<HTMLElement>('.tag')];
  expect(bread!.className).toBe('tag');
  expect(pasta!.className).toBe('tag tag--auto');
  expect(pasta!.textContent).toBe('Pasta (added by Bookd)');
  // Every tag in the panel has its ✕.
  expect(screen.getAllByRole('button', { name: /^Remove the tag/ })).toHaveLength(2);
  await userEvent.hover(pasta!);
  expect(await screen.findByText('Bookd added this tag')).toBeTruthy();
});

it('adds a tag from the panel', async () => {
  const t = fakeOrganize();
  render(t.wrap(panel(1, [])));
  await userEvent.click(screen.getByRole('button', { name: 'Add tag' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Bread' }));
  expect(t.actions.addTag).toHaveBeenCalledWith(['1'], 't1');
  await userEvent.keyboard('Rice{Enter}');
  const [name, onTag] = t.actions.newTag.mock.lastCall!;
  expect(name).toBe('Rice');
  onTag('t9');
  expect(t.actions.addTag).toHaveBeenLastCalledWith(['1'], 't9');
});

it.each([null, 't1'])('offers "Move to" for a bookmark with one tag, with the open list %s', async (openTagId) => {
  const t = fakeOrganize({ openTagId });
  const view = render(t.wrap(panel(1, [])));
  expect(screen.queryByRole('button', { name: 'Move to' })).toBeNull();
  view.rerender(t.wrap(panel(1, ['t1'])));
  await userEvent.click(screen.getByRole('button', { name: 'Move to' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Pasta' }));
  expect(t.actions.moveTo).toHaveBeenCalledWith(['1'], 't2', 't1');
});

it('shows the note and saves a change of it', async () => {
  const t = fakeOrganize();
  render(t.wrap(panel(1, [], 'Use this')));
  expect(noteField().value).toBe('Use this');
  await userEvent.type(noteField(), ' for the redesign.');
  await userEvent.tab();
  expect(t.actions.setNote).toHaveBeenLastCalledWith('1', 'Use this for the redesign.');
});

it('saves the note of the bookmark that was open, when another one opens', async () => {
  const t = fakeOrganize();
  const view = render(t.wrap(panel(1, [])));
  await userEvent.type(noteField(), 'mine');
  view.rerender(t.wrap(panel(2, [], 'the note of 2')));
  expect(t.actions.setNote.mock.calls).toEqual([['1', 'mine']]);
  expect(noteField().value).toBe('the note of 2');
});

it('asks before it removes the bookmark', async () => {
  const t = fakeOrganize();
  render(t.wrap(panel(1, [])));
  await userEvent.click(screen.getByRole('button', { name: 'Remove from library' }));
  expect(t.actions.ask).toHaveBeenCalledWith({ kind: 'remove', bookmarkIds: ['1'] });
});

it('leaves the pictures and videos out when the page shows them itself', () => {
  const media = [makeMedia('photo', 'a'), makeMedia('video')];
  const bookmark = makeBookmark(1, { media, quoted: makePost(2, { media }) });
  const view = render(
    <BookmarkPanel bookmark={bookmark} tagIds={[]} withMedia={false} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />,
  ).container;
  expect(view.querySelector('.gallery, video')).toBeNull();
  expect(screen.getByText(/^Post 2/)).toBeTruthy();
});

it('copies the text of the picture that shows, and has no button for a picture with no text', async () => {
  const user = userEvent.setup();
  const media = ['a', 'b'].map((name) => ({ ...makeMedia('photo', name), url: `https://pbs.twimg.com/media/${name}.jpg` }));
  const pictureTexts = new Map([[media[0]!.url, 'Raise your prices']]);
  render(
    <BookmarkPanel
      bookmark={makeBookmark(1, { media })}
      tagIds={[]}
      pictureTexts={pictureTexts}
      onClose={() => {}}
      tagsOpen={false}
      onTagsOpen={() => {}}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Copy text' }));
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  expect(await navigator.clipboard.readText()).toBe('Raise your prices');
  await user.click(screen.getByRole('button', { name: 'Next picture' }));
  expect(screen.queryByRole('button', { name: /Cop/ })).toBeNull();
});

it('downloads one picture or all files of the post, and no video that is only a stream', async () => {
  const { actions, wrap } = fakeOrganize();
  const media = [
    makeMedia('photo', 'a'),
    { ...makeMedia('video'), bestVideo: { url: 'https://video.twimg.com/1.mp4', bytes: 1 } },
    makeMedia('video'),
  ];
  render(
    wrap(<BookmarkPanel bookmark={makeBookmark(1, { media })} tagIds={[]} onClose={() => {}} tagsOpen={false} onTagsOpen={() => {}} />),
  );
  const places = () => actions.download.mock.calls.map(([files]) => files.map(({ n }) => n));
  const buttons = screen.getAllByRole('button', { name: 'Download' });
  expect(buttons).toHaveLength(2);
  await userEvent.click(buttons[0]!);
  await userEvent.click(buttons[1]!);
  await userEvent.click(screen.getByRole('button', { name: 'Download all 2' }));
  expect(places()).toEqual([[0], [1], [0, 1]]);
});
