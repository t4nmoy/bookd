import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { type ListCounts, type ListView, tagView } from '@/lib/db/list';
import { carry } from './drag';
import { NAME_TAKEN } from './organize-text';
import { type Showing, Sidebar } from './Sidebar';
import { fakeTransfer } from './testing';

const BREAD = { id: 't1', name: 'Bread' };
const PASTA = { id: 't2', name: 'Pasta' };
const COUNTS: ListCounts = { all: 12, gone: 0, untagged: 3, notes: 4, byTag: new Map([['t1', 2]]) };

function show(over: { counts?: ListCounts; tags?: (typeof BREAD)[]; view?: ListView; showing?: Showing; proposals?: number } = {}) {
  const handlers = { onView: vi.fn(), onShow: vi.fn(), onAsk: vi.fn(), onNewTag: vi.fn(), onRename: vi.fn(), onDrop: vi.fn() };
  const props = {
    counts: COUNTS,
    tags: [BREAD, PASTA],
    view: 'all' as ListView,
    showing: 'list' as Showing,
    media: 1391,
    proposals: 0,
    ...handlers,
    ...over,
  };
  return { ...handlers, props, view: render(<Sidebar {...props} />) };
}
const countOf = (label: string) => screen.getByText(label).closest('button')!.querySelector('.sidebar__count')!.textContent;

it('shows "No longer on X" only when there are such bookmarks', async () => {
  const t = show();
  expect(screen.getByText('All bookmarks').closest('[aria-current="page"]')).toBeTruthy();
  expect(screen.queryByText('No longer on X')).toBeNull();
  t.view.rerender(<Sidebar {...t.props} counts={{ ...COUNTS, gone: 2 }} />);
  await userEvent.click(screen.getByText('No longer on X'));
  expect(t.onView).toHaveBeenCalledWith('gone');
});

it('lists "Untagged", "With notes" and the tags with their counts', async () => {
  const t = show();
  expect(countOf('Untagged')).toBe('3');
  expect(countOf('With notes')).toBe('4');
  expect(countOf('Bread')).toBe('2');
  expect(countOf('Pasta')).toBe('0');
  await userEvent.click(screen.getByText('Untagged'));
  expect(t.onView).toHaveBeenCalledWith('untagged');
  await userEvent.click(screen.getByText('With notes'));
  expect(t.onView).toHaveBeenCalledWith('notes');
});

it('opens the list of a tag', async () => {
  const t = show({ view: tagView('t2') });
  expect(screen.getByText('Pasta').closest('[aria-current="page"]')).toBeTruthy();
  expect(screen.getByText('Bread').closest('[aria-current="page"]')).toBeNull();
  await userEvent.click(screen.getByText('Bread'));
  expect(t.onView).toHaveBeenCalledWith(tagView('t1'));
});

const newName = () => screen.getByRole('textbox', { name: 'Name of the new tag' });

it('makes a tag in a line above the others', async () => {
  const t = show();
  await userEvent.click(screen.getByRole('button', { name: 'New tag' }));
  expect(newName().compareDocumentPosition(screen.getByText('Bread')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await userEvent.keyboard('Rice{Enter}');
  expect(t.onNewTag.mock.calls).toEqual([['Rice']]);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New tag' }));
});

it('makes the first tag in the place of the hint', async () => {
  const t = show({ tags: [] });
  await userEvent.click(screen.getByRole('button', { name: 'New tag' }));
  expect(screen.queryByText(/^No tags yet/)).toBeNull();
  await userEvent.keyboard('Rice{Enter}');
  expect(t.onNewTag.mock.calls).toEqual([['Rice']]);
});

it('does not take the name of another tag', async () => {
  const t = show();
  await userEvent.click(screen.getByRole('button', { name: 'New tag' }));
  await userEvent.keyboard('bread{Enter}');
  expect(screen.getByRole('alert').textContent).toBe('You have a tag with this name.');
  await userEvent.keyboard('{Escape}');
  await rename('Bread');
  await userEvent.keyboard('PASTA{Enter}');
  expect(screen.getByRole('alert').textContent).toBe(NAME_TAKEN);
  expect(t.onNewTag).not.toHaveBeenCalled();
  expect(t.onRename).not.toHaveBeenCalled();
});

async function rename(name: string) {
  await userEvent.click(screen.getByRole('button', { name: `Manage the tag ${name}` }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
  return screen.findByRole<HTMLInputElement>('textbox', { name: `New name of the tag ${name}` });
}

it('renames a tag in its line', async () => {
  const t = show();
  const field = await rename('Bread');
  expect(tagLine('Pasta').contains(field)).toBe(false);
  expect(field.value).toBe('Bread');
  expect(document.activeElement).toBe(field);
  // The same name in other letters is no other tag.
  await userEvent.keyboard('BREAD{Enter}');
  expect(t.onRename.mock.calls).toEqual([['t1', 'BREAD']]);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Manage the tag Bread' }));
});

it('brings a new tag and a renamed one into view', async () => {
  const seen = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    lines.push(this.textContent ?? '');
  });
  const lines: string[] = [];
  const t = show();
  await userEvent.click(screen.getByRole('button', { name: 'New tag' }));
  await userEvent.keyboard('Rice{Enter}');
  const rice = { id: 't3', name: 'Rice' };
  t.view.rerender(<Sidebar {...t.props} tags={[BREAD, PASTA, rice]} />);
  expect(lines).toEqual(['Rice0']);
  await rename('Bread');
  await userEvent.keyboard('Toast{Enter}');
  t.view.rerender(<Sidebar {...t.props} tags={[PASTA, rice, { id: 't1', name: 'Toast' }]} />);
  expect(lines).toEqual(['Rice0', 'Toast2']);
  seen.mockRestore();
});

it('says where the first tags come from', () => {
  const t = show({ tags: [] });
  expect(screen.getByText('No tags yet. Make one with +, or wait for the suggestions of Bookd.')).toBeTruthy();
  t.view.rerender(<Sidebar {...t.props} proposals={15} />);
  expect(screen.getByText('No tags yet. Make one with +, or look at the suggested tags.')).toBeTruthy();
});

it('the menu of a tag asks to merge or delete it', async () => {
  const t = show();
  const pick = async (item: string) => {
    await userEvent.click(screen.getByRole('button', { name: 'Manage the tag Bread' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: item }));
    await vi.waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
  };
  await pick('Merge into another tag');
  await pick('Delete');
  expect(t.onAsk.mock.calls).toEqual([[{ kind: 'merge', tag: BREAD }], [{ kind: 'delete-tag', tag: BREAD }]]);
});

it('offers no merge when there is one tag', async () => {
  show({ tags: [BREAD] });
  await userEvent.click(screen.getByRole('button', { name: 'Manage the tag Bread' }));
  await screen.findByRole('menuitem', { name: 'Rename' });
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Rename', 'Delete']);
});

const tagLine = (name: string) => screen.getByText(name).closest<HTMLElement>('.sidebar__tag')!;

it('a drop on a tag gives the dragged bookmarks', () => {
  const t = show();
  const dataTransfer = fakeTransfer();
  carry(dataTransfer, ['3', '1']);
  const bread = tagLine('Bread');
  fireEvent.dragEnter(bread, { dataTransfer });
  expect(bread.hasAttribute('data-drop')).toBe(true);
  expect(tagLine('Pasta').hasAttribute('data-drop')).toBe(false);
  // false: the page said that it takes the drop.
  expect(fireEvent.dragOver(bread, { dataTransfer })).toBe(false);
  fireEvent.dragLeave(bread, { dataTransfer });
  expect(bread.hasAttribute('data-drop')).toBe(false);
  fireEvent.dragEnter(bread, { dataTransfer });
  fireEvent.drop(bread, { dataTransfer });
  expect(t.onDrop).toHaveBeenCalledWith('t1', ['3', '1']);
  expect(bread.hasAttribute('data-drop')).toBe(false);
});

it('stays marked while the drag moves over the parts of the tag', () => {
  show();
  const dataTransfer = fakeTransfer();
  carry(dataTransfer, ['1']);
  const bread = tagLine('Bread');
  fireEvent.dragEnter(bread, { dataTransfer });
  // The test page makes a plain event for a drag, so the place that the drag goes to is set here.
  const leave = createEvent.dragLeave(bread, { dataTransfer });
  Object.defineProperty(leave, 'relatedTarget', { value: screen.getByText('Bread') });
  fireEvent(bread, leave);
  expect(bread.hasAttribute('data-drop')).toBe(true);
});

it('takes no drop that is not of bookmarks', () => {
  const t = show();
  const dataTransfer = fakeTransfer({ 'text/plain': 'some text' });
  const bread = tagLine('Bread');
  fireEvent.dragEnter(bread, { dataTransfer });
  expect(bread.hasAttribute('data-drop')).toBe(false);
  expect(fireEvent.dragOver(bread, { dataTransfer })).toBe(true);
  fireEvent.drop(bread, { dataTransfer });
  expect(t.onDrop).not.toHaveBeenCalled();
});

it('shows "Suggested tags" with their number only while there are some', async () => {
  const t = show();
  expect(screen.queryByText('Suggested tags')).toBeNull();
  t.view.rerender(<Sidebar {...t.props} proposals={14} />);
  expect(countOf('Suggested tags')).toBe('14');
  const labels = [...t.view.container.querySelectorAll('.sidebar__heading, .sidebar__label')].map((element) => element.textContent);
  expect(labels).toEqual(['All bookmarks', 'Untagged', 'With notes', 'Media', 'Suggested tags', 'Tags', 'Bread', 'Pasta']);
  await userEvent.click(screen.getByText('Suggested tags'));
  expect(t.onShow.mock.calls).toEqual([['proposals']]);
});

it('opens "Media", which has the number of pictures and videos', async () => {
  const t = show();
  expect(countOf('Media')).toBe('1,391');
  await userEvent.click(screen.getByText('Media'));
  expect(t.onShow.mock.calls).toEqual([['media']]);
});

it('marks the open page, and no list with it', () => {
  const t = show({ proposals: 2, showing: 'proposals' });
  const marked = () => [...t.view.container.querySelectorAll('[aria-current="page"] .sidebar__label')].map((label) => label.textContent);
  expect(marked()).toEqual(['Suggested tags']);
  t.view.rerender(<Sidebar {...t.props} showing="media" />);
  expect(marked()).toEqual(['Media']);
});

it('the menu of a tag with a name of several words asks to split it', async () => {
  const long = { id: 't3', name: 'cybersecurity linux infosec' };
  const t = show({ tags: [BREAD, long] });
  await userEvent.click(screen.getByRole('button', { name: 'Manage the tag cybersecurity linux infosec' }));
  await screen.findByRole('menuitem', { name: 'Rename' });
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Rename',
    'Merge into another tag',
    'Split into short tags',
    'Delete',
  ]);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Split into short tags' }));
  expect(t.onAsk).toHaveBeenCalledWith({ kind: 'split', tag: long });
  await vi.waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
  // A name of one word has nothing to split.
  await userEvent.click(screen.getByRole('button', { name: 'Manage the tag Bread' }));
  await screen.findByRole('menuitem', { name: 'Rename' });
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Rename', 'Merge into another tag', 'Delete']);
});

it('as a strip it keeps the lists, and one button for the tags opens it', async () => {
  const onToggle = vi.fn();
  const t = show({ proposals: 2 });
  t.view.rerender(<Sidebar {...t.props} shape="strip" onToggle={onToggle} />);
  await userEvent.click(screen.getByRole('button', { name: /^Untagged/ }));
  expect(t.onView).toHaveBeenCalledWith('untagged');
  expect(screen.getByRole('button', { name: /^Suggested tags/ })).toBeTruthy();
  expect(screen.queryByText('Bread')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Tags' }));
  await userEvent.click(screen.getByRole('button', { name: 'Open the sidebar' }));
  expect(onToggle).toHaveBeenCalledTimes(2);
});
