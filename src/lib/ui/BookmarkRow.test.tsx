import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { KeywordHit } from '@/lib/search/keyword-index';
import type { SearchHit } from '@/lib/search/merge';
import { makeBookmark, makeLink, makeMedia } from '@/lib/testing/make-post';
import { BookmarkRow } from './BookmarkRow';
import { carried } from './drag';
import { BREAD, PASTA, fakeOrganize, fakeTransfer } from './testing';

const plain = { bookmark: makeBookmark(1), tagIds: [], hit: null, selected: false, onOpen: () => {} };

it('shows the author, the text, the picture, the host of a link and the state', () => {
  const bookmark = makeBookmark(1, {
    text: 'Postgres index tips',
    media: [makeMedia(), makeMedia()],
    links: [makeLink({ expandedUrl: 'https://example.com/a?b=1' })],
    onX: 0,
  });
  const view = render(<BookmarkRow bookmark={bookmark} tagIds={[]} hit={null} selected={false} onOpen={() => {}} />);
  for (const text of ['Author 1', '@author1', 'Postgres index tips', 'example.com', 'No longer on X']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.getByRole('img', { name: '2 pictures' })).toBeTruthy();
  expect(view.container.querySelector('.avatar')!.textContent).toBe('A1');
});

it('marks the matched words and adds no line when the text shows them', () => {
  const hit: KeywordHit = { bookmarkId: '1', score: 1, reason: 'words match', terms: ['index'] };
  const view = render(
    <BookmarkRow bookmark={makeBookmark(1, { text: 'Postgres index tips' })} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />,
  );
  expect(view.container.querySelector('mark')!.textContent).toBe('index');
  expect(view.container.querySelector('.row__why')).toBeNull();
});

it('opens on a click, also on its picture', async () => {
  const onOpen = vi.fn();
  render(<BookmarkRow bookmark={makeBookmark(7, { media: [makeMedia()] })} tagIds={[]} hit={null} selected={false} onOpen={onOpen} />);
  await userEvent.click(screen.getByText('@author1'));
  await userEvent.click(screen.getByRole('img', { name: 'Picture' }));
  expect(onOpen.mock.calls).toEqual([['7'], ['7']]);
});

it('shows the title of an X Article and marks a hit in it', () => {
  const article = { id: '900', title: 'How rivers move', previewText: 'A river carries sand downstream.', coverUrl: '' };
  const hit: KeywordHit = { bookmarkId: '1', score: 1, reason: 'words match', terms: ['rivers'] };
  const view = render(
    <BookmarkRow bookmark={makeBookmark(1, { text: '', article })} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />,
  );
  expect(view.container.querySelector('mark')!.textContent).toBe('rivers');
  expect(view.container.textContent).toContain('How rivers move');
});

it('opens on Enter, and names the first link host', async () => {
  const onOpen = vi.fn();
  const bookmark = makeBookmark(4, {
    media: [makeMedia('video'), makeMedia('animated_gif'), makeMedia('photo')],
    links: ['https://www.one.example/a', 'https://two.example/b', 'https://three.example/c'].map((expandedUrl) =>
      makeLink({ expandedUrl }),
    ),
  });
  const view = render(<BookmarkRow bookmark={bookmark} tagIds={[]} hit={null} selected={false} onOpen={onOpen} />);
  expect(screen.getByText('one.example')).toBeTruthy();
  expect(screen.queryByText('two.example')).toBeNull();
  expect(screen.getByRole('img', { name: '3 pictures or videos' })).toBeTruthy();
  view.container.querySelector<HTMLElement>('.row__open')!.focus();
  await userEvent.keyboard('{Enter}');
  expect(onOpen).toHaveBeenCalledWith('4');
});

it('shows the reason of a hit by meaning and marks no word', () => {
  const view = render(
    <BookmarkRow
      bookmark={makeBookmark(1)}
      tagIds={[]}
      hit={{ bookmarkId: '1', reason: 'similar meaning', terms: [] }}
      selected={false}
      onOpen={() => {}}
    />,
  );
  expect(view.getByText('Similar meaning')).toBeTruthy();
  expect(view.container.querySelector('mark')).toBeNull();
});

const row = (tagIds: string[]) => <BookmarkRow bookmark={makeBookmark(1)} tagIds={tagIds} hit={null} selected={false} onOpen={() => {}} />;
const menuItems = () => screen.getAllByRole('option').map((item) => item.textContent);

it('shows the tags of the bookmark by name', () => {
  const view = render(fakeOrganize().wrap(row(['t2', 't1', 'a-tag-that-is-gone'])));
  expect([...view.container.querySelectorAll('.tag')].map((tag) => tag.textContent)).toEqual(['Bread', 'Pasta']);
});

it('the tag button adds a tag and takes one off, and opens nothing', async () => {
  const t = fakeOrganize();
  const onOpen = vi.fn();
  render(t.wrap(<BookmarkRow bookmark={makeBookmark(1)} tagIds={['t1']} hit={null} selected={false} onOpen={onOpen} />));
  await userEvent.click(screen.getByRole('button', { name: 'Tag this bookmark' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Pasta' }));
  expect(t.actions.addTag).toHaveBeenCalledWith(['1'], 't2');
  await userEvent.click(screen.getByRole('option', { name: 'Bread' }));
  expect(t.actions.removeTag).toHaveBeenCalledWith(['1'], 't1');
  expect(onOpen).not.toHaveBeenCalled();
});

it('"Move to" shows when it is clear which tag the bookmark leaves', () => {
  const shows = (openTagId: string | null, tagIds: string[]) => {
    const view = render(fakeOrganize({ openTagId }).wrap(row(tagIds)));
    const found = screen.queryByRole('button', { name: 'Move to' }) !== null;
    view.unmount();
    return found;
  };
  expect(shows(null, [])).toBe(false);
  expect(shows(null, ['t1'])).toBe(true);
  expect(shows(null, ['t1', 't2'])).toBe(false);
  expect(shows('t1', ['t1', 't2'])).toBe(true);
});

it('"Move to" takes the only tag of the bookmark off, and does not offer it', async () => {
  const t = fakeOrganize();
  render(t.wrap(row(['t1'])));
  await userEvent.click(screen.getByRole('button', { name: 'Move to' }));
  await screen.findByRole('option', { name: 'Pasta' });
  expect(menuItems()).toEqual(['Pasta']);
  await userEvent.click(screen.getByRole('option', { name: 'Pasta' }));
  expect(t.actions.moveTo).toHaveBeenCalledWith(['1'], 't2', 't1');
});

it('a new tag from the menus goes on the bookmark', async () => {
  const t = fakeOrganize({ openTagId: 't1' });
  render(t.wrap(row(['t1'])));
  const makeFrom = async (button: string) => {
    await userEvent.click(screen.getByRole('button', { name: button }));
    await screen.findByRole('combobox');
    await userEvent.keyboard('Rice{Enter}');
    return t.actions.newTag.mock.lastCall!;
  };
  const [name, onMoved] = await makeFrom('Move to');
  expect(name).toBe('Rice');
  onMoved('t8');
  expect(t.actions.moveTo).toHaveBeenCalledWith(['1'], 't8', 't1');
  const [, onAdded] = await makeFrom('Tag this bookmark');
  onAdded('t9');
  expect(t.actions.addTag).toHaveBeenCalledWith(['1'], 't9');
});

it('the checkbox, Cmd, Ctrl and Shift select the row, and a plain click opens it', async () => {
  const onOpen = vi.fn();
  const onCheck = vi.fn();
  const user = userEvent.setup();
  const view = render(<BookmarkRow {...plain} onOpen={onOpen} pick={{ checked: false, any: false, onCheck }} />);
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select the bookmark of @author1' });
  const text = screen.getByText('Post 1 about postgres indexes');
  const clickWith = async (key: string, part: HTMLElement) => {
    await user.keyboard(`{${key}>}`);
    await user.click(part);
    await user.keyboard(`{/${key}}`);
  };
  await user.click(box);
  await clickWith('Meta', text);
  await clickWith('Control', text);
  expect(onCheck.mock.calls.splice(0)).toEqual(Array(3).fill(['1', false]));
  await clickWith('Shift', text);
  await clickWith('Shift', box);
  expect(onCheck.mock.calls.splice(0)).toEqual(Array(2).fill(['1', true]));
  expect(onOpen).not.toHaveBeenCalled();
  view.rerender(<BookmarkRow {...plain} onOpen={onOpen} pick={{ checked: true, any: true, onCheck }} />);
  expect(box.checked).toBe(true);
  await user.click(text);
  view.container.querySelector<HTMLElement>('.row__open')!.focus();
  await user.keyboard('{Enter}');
  expect(onOpen.mock.calls).toEqual([['1'], ['1']]);
  expect(onCheck).not.toHaveBeenCalled();
});

it('has no checkbox in a list with no selection, and a click with Cmd opens the row', async () => {
  const onOpen = vi.fn();
  const user = userEvent.setup();
  render(<BookmarkRow {...plain} onOpen={onOpen} />);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await user.keyboard('{Meta>}');
  await user.click(screen.getByText('Post 1 about postgres indexes'));
  await user.keyboard('{/Meta}');
  expect(onOpen).toHaveBeenCalledOnce();
});

it('a drag carries the bookmark, or what the list says', () => {
  const view = render(<BookmarkRow bookmark={makeBookmark(1)} tagIds={[]} hit={null} selected={false} onOpen={() => {}} />);
  const row = view.container.querySelector<HTMLElement>('.row')!;
  expect(row.getAttribute('draggable')).toBe('true');
  const alone = fakeTransfer();
  fireEvent.dragStart(row, { dataTransfer: alone });
  expect(carried(alone)).toEqual(['1']);
  expect(row.hasAttribute('data-dragging')).toBe(true);
  fireEvent.dragEnd(row);
  expect(row.hasAttribute('data-dragging')).toBe(false);
  view.rerender(
    <BookmarkRow bookmark={makeBookmark(1)} tagIds={[]} hit={null} selected={false} onOpen={() => {}} dragIds={() => ['1', '2', '3']} />,
  );
  const many = fakeTransfer();
  fireEvent.dragStart(row, { dataTransfer: many });
  expect(carried(many)).toEqual(['1', '2', '3']);
});

it('a drag shows how many bookmarks it carries, and not the row', async () => {
  const view = render(
    <BookmarkRow bookmark={makeBookmark(1)} tagIds={[]} hit={null} selected={false} onOpen={() => {}} dragIds={() => ['1', '2', '3']} />,
  );
  const setDragImage = vi.fn((picture: Element) => expect(picture.isConnected).toBe(true));
  fireEvent.dragStart(view.container.querySelector('.row')!, { dataTransfer: Object.assign(fakeTransfer(), { setDragImage }) });
  const picture = setDragImage.mock.calls[0]![0];
  expect(picture.textContent).toBe('3 bookmarks');
  await waitFor(() => expect(picture.isConnected).toBe(false));
});

it('starts no drag from a button or from the checkbox of the row', () => {
  const view = render(fakeOrganize().wrap(<BookmarkRow {...plain} pick={{ checked: false, any: false, onCheck: () => {} }} />));
  const row = view.container.querySelector<HTMLElement>('.row')!;
  // The browser starts a drag at the row, wherever in the row the press was.
  const dragFrom = (part: Element) => {
    fireEvent.pointerDown(part);
    const transfer = fakeTransfer();
    const started = fireEvent.dragStart(row, { dataTransfer: transfer });
    return { started, carried: carried(transfer) };
  };
  expect(dragFrom(screen.getByRole('button', { name: 'Tag this bookmark' }))).toEqual({ started: false, carried: [] });
  expect(row.hasAttribute('data-dragging')).toBe(false);
  expect(dragFrom(screen.getByText('Post 1 about postgres indexes'))).toEqual({ started: true, carried: ['1'] });
  fireEvent.dragEnd(row);
  expect(dragFrom(screen.getByRole('checkbox'))).toEqual({ started: false, carried: [] });
});

it('an automatic tag is marked and has an ✕ that takes it off', async () => {
  const t = fakeOrganize();
  const onOpen = vi.fn();
  const view = render(t.wrap(<BookmarkRow {...plain} tagIds={[BREAD.id, PASTA.id]} autoTagIds={[BREAD.id]} onOpen={onOpen} />));
  const [bread, pasta] = [...view.container.querySelectorAll<HTMLElement>('.tag')];
  expect(bread!.className).toBe('tag tag--auto');
  // For a screen reader, which sees no dashed outline.
  expect(bread!.textContent).toContain('Bread (added by Bookd)');
  expect(pasta!.className).toBe('tag');
  expect(pasta!.textContent).toBe('Pasta');
  expect(screen.queryByRole('button', { name: 'Remove the tag Pasta' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Remove the tag Bread' }));
  expect(t.actions.removeTag.mock.calls).toEqual([[['1'], BREAD.id]]);
  expect(onOpen).not.toHaveBeenCalled();
});

it('shows where the match is when the text does not have it', () => {
  const links = [makeLink({ cardTitle: 'Query planning', cardDescription: 'How the planner picks an index' })];
  const hit: KeywordHit = { bookmarkId: '1', score: 1, reason: 'words match', terms: ['index'] };
  const view = render(
    <BookmarkRow bookmark={makeBookmark(1, { text: 'Read this', links })} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />,
  );
  expect(screen.getByText('In the link')).toBeTruthy();
  expect(view.container.querySelector('.row__found')!.textContent).toBe('How the planner picks an index');
  expect(view.container.querySelector('.row__why mark')!.textContent).toBe('index');
});

it('shows the words in the picture that match, and says where they are', () => {
  const hit: KeywordHit = { bookmarkId: '1', score: 1, reason: 'text in the image', terms: ['prices'], picture: 0 };
  const row = (
    <BookmarkRow
      bookmark={makeBookmark(1, { text: 'Lower prices' })}
      pictureText={'Raise your prices\nevery year'}
      tagIds={[]}
      hit={hit}
      selected={false}
      onOpen={() => {}}
    />
  );
  const found = render(row).container.querySelector('.row__found')!;
  expect(screen.getByText('Text in the picture')).toBeTruthy();
  expect(found.textContent).toBe('Raise your prices\nevery year');
  expect(found.querySelector('mark')!.textContent).toBe('prices');
});

it('says when the text of a picture is close in meaning', () => {
  const hit: SearchHit = { bookmarkId: '1', reason: 'similar meaning', terms: [], picture: 1 };
  render(<BookmarkRow bookmark={makeBookmark(1)} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />);
  expect(screen.getByText('Similar meaning, in the text of a picture')).toBeTruthy();
});

it('says when a picture shows what the user searches, and shows that picture', () => {
  const hit: SearchHit = { bookmarkId: '1', reason: 'similar picture', terms: [], picture: 1 };
  const media = ['one', 'two'].map((name) => ({ ...makeMedia(), url: `https://pbs.twimg.com/media/${name}.jpg` }));
  const view = render(<BookmarkRow bookmark={makeBookmark(1, { media })} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />);
  expect(screen.getByText('Similar picture')).toBeTruthy();
  expect(view.container.querySelector('.thumb img')!.getAttribute('src')).toContain('/media/two');
});

it('shows the words of the note that match', () => {
  const hit: KeywordHit = { bookmarkId: '1', score: 1, reason: 'in your note', terms: ['pricing', 'page'] };
  const bookmark = makeBookmark(1, { text: 'A page about bread', note: 'Use it for the pricing page' });
  const found = render(
    <BookmarkRow bookmark={bookmark} tagIds={[]} hit={hit} selected={false} onOpen={() => {}} />,
  ).container.querySelector('.row__found')!;
  expect(screen.getByText('Your note')).toBeTruthy();
  expect(found.textContent).toBe('Use it for the pricing page');
  expect([...found.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['pricing', 'page']);
});

it('a list that shows notes has the note in each row once, with or without a search', () => {
  const notesIn = (note: string, hit: SearchHit | null) => {
    const { container, unmount } = render(<BookmarkRow {...plain} bookmark={makeBookmark(1, { note })} hit={hit} showNote />);
    const found = [...container.querySelectorAll('.row__why')].map((part) => part.textContent);
    unmount();
    return found;
  };
  expect(notesIn('Ask Maya', null)).toEqual(['Your noteAsk Maya']);
  expect(notesIn('Ask Maya', { bookmarkId: '1', reason: 'words match', terms: ['post'] })).toEqual(['Your noteAsk Maya']);
  expect(notesIn('Ask Maya', { bookmarkId: '1', reason: 'in your note', terms: ['maya'] })).toEqual(['Your noteAsk Maya']);
  expect(notesIn('Ask Maya', { bookmarkId: '1', reason: 'similar meaning', terms: [] })).toEqual(['Your noteAsk Maya', 'Similar meaning']);
  expect(notesIn('', null)).toEqual([]);
});
