import { createContext, useContext } from 'react';
import type { Tag } from '@/lib/model';
import type { LibraryActions } from './actions';

// What a row, the panel and the selection bar need to show and change tags.
export interface Organise {
  // By name.
  tags: Tag[];
  // The tag whose list is open, if one is.
  openTagId: string | null;
  actions: LibraryActions;
}

const nothing = () => {};

// The value outside the app: no tag, and actions that do nothing.
export const OrganiseContext = createContext<Organise>({
  tags: [],
  openTagId: null,
  actions: {
    newTag: nothing,
    renameTag: nothing,
    addTag: nothing,
    removeTag: nothing,
    moveTo: nothing,
    setNote: nothing,
    renameProposal: nothing,
    acceptProposal: nothing,
    dropProposal: nothing,
    dropProposalTag: nothing,
    takeOffProposalTag: nothing,
    leaveProposal: nothing,
    download: async () => {},
    ask: nothing,
  },
});

// The tag that a bookmark leaves in a move. null: it has several tags, and none of them is the open list.
export function tagToLeave(own: ReadonlySet<string>, openTagId: string | null): string | null {
  if (openTagId !== null && own.has(openTagId)) return openTagId;
  return own.size === 1 ? [...own][0]! : null;
}

export const useOrganise = () => useContext(OrganiseContext);
