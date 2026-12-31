import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { LibraryDb } from '@/lib/db/library';
import { countLists } from '@/lib/db/list';
import { listTags } from '@/lib/db/tags';
import type { SplitAnswer } from '@/lib/indexer/messages';
import type { PostMedia } from '@/lib/media/media-of';
import type { Account, Tag } from '@/lib/model';
import type { DialogAsk } from './actions';
import { LibraryDialogs } from './LibraryDialogs';
import { type Organize, OrganizeContext } from './organize';
import { Tips } from './Tip';

export const BREAD: Tag = { id: 't1', name: 'Bread' };
export const PASTA: Tag = { id: 't2', name: 'Pasta' };
export const SARA: Account = { userId: '42', handle: 'sara' };

// What a row, the panel and the selection bar get from the app, with actions that only record their calls.
export function fakeOrganize(over: Partial<Pick<Organize, 'tags' | 'openTagId'>> = {}) {
  const actions = {
    newTag: vi.fn(),
    renameTag: vi.fn(),
    addTag: vi.fn(),
    removeTag: vi.fn(),
    moveTo: vi.fn(),
    setNote: vi.fn(),
    renameProposal: vi.fn(),
    acceptProposal: vi.fn(),
    dropProposal: vi.fn(),
    dropProposalTag: vi.fn(),
    takeOffProposalTag: vi.fn(),
    leaveProposal: vi.fn(),
    download: vi.fn(async (_media: PostMedia[]) => {}),
    ask: vi.fn(),
  };
  const value: Organize = { tags: [BREAD, PASTA], openTagId: null, ...over, actions };
  const wrap = (ui: ReactNode) => (
    <OrganizeContext.Provider value={value}>
      <Tips>{ui}</Tips>
    </OrganizeContext.Provider>
  );
  return { actions, wrap };
}

// The prototype that has the size property: the test page defines some on Element and some on HTMLElement.
function ownerOf(property: string): object {
  let owner: object | null = HTMLElement.prototype;
  while (owner !== null && !Object.getOwnPropertyDescriptor(owner, property)) owner = Object.getPrototypeOf(owner);
  if (owner === null) throw new Error(`The test page has no ${property}.`);
  return owner;
}

// The test page has no layout, so a list draws no row. With these sizes it draws its first rows, each as high as the estimate.
export function giveTheListRoom(rowHeight: number): void {
  const size = (property: string, of: (element: HTMLElement) => number) => {
    vi.spyOn(ownerOf(property) as HTMLElement, property as 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return of(this);
    });
  };
  size('clientHeight', (element) => (element.classList.contains('list') ? 600 : 0));
  size('clientWidth', (element) => (element.matches('.list, .list__space') ? 800 : 0));
  size('offsetHeight', (element) => (element.classList.contains('list__item') ? rowHeight : 0));
}

// What a drag carries, for an event of a test: fireEvent.drop(element, { dataTransfer: fakeTransfer() }).
export function fakeTransfer(start: Record<string, string> = {}): DataTransfer {
  const data = new Map(Object.entries(start));
  const transfer = {
    effectAllowed: 'uninitialized',
    dropEffect: 'none',
    get types() {
      return [...data.keys()];
    },
    setData: (type: string, value: string) => void data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    setDragImage: () => {},
  };
  return transfer as unknown as DataTransfer;
}

export async function pickMergeTag(name: string) {
  await userEvent.click(await screen.findByRole('combobox', { name: 'Merge into' }));
  await userEvent.click(await screen.findByRole('option', { name }));
}

// A dialog of the library, with handlers that only record their calls. split: the answer of the preview.
export async function showLibraryDialog(db: LibraryDb, ask: DialogAsk | null, split: SplitAnswer | null = null) {
  const handlers = {
    onClose: vi.fn(),
    onProblem: vi.fn(),
    onRemoved: vi.fn(),
    onMerged: vi.fn(),
    preview: vi.fn(async () => split),
    onDownload: vi.fn(),
    startDownload: vi.fn(async () => {}),
  };
  render(<LibraryDialogs db={db} account={SARA} ask={ask} tags={await listTags(db)} counts={await countLists(db)} {...handlers} />);
  return handlers;
}
