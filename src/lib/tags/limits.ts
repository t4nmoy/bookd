// Node also loads this file outside Vite (tools/), so it imports nothing.

// Every closeness here is between vectors with the average vector of the library taken away: 0 is "nothing in common", 1 is "the same".
export interface TagLimits {
  // No proposal and no automatic tag in a smaller library: the average of few vectors says little.
  minLibrary: number;
  // Two bookmarks this close start a group.
  start: number;
  // Two groups whose centers are this close become one.
  merge: number;
  // A bookmark is in the group of its nearest center when it is this close to it.
  join: number;
  // How many times the groups are merged and the bookmarks go to their nearest center.
  rounds: number;
  minGroup: number;
  mostProposals: number;
  // A run looks at this many untagged bookmarks, the newest first: the work grows with the square of their number.
  mostGrouped: number;
  // A text with fewer words that carry meaning has no subject that the model can read.
  minWords: number;
  // An automatic tag needs this closeness to the center of the tag, also for a tag whose own bookmarks are far apart.
  floor: number;
  // And the closeness that the tag's own bookmarks have, without this share of the lowest ones.
  ownShare: number;
  // A tag with fewer bookmarks adds nothing by itself.
  minTagged: number;
  // The main tag of a group is one of this many typical words: the one whose meaning is nearest to the group.
  wordsTried: number;
  // A group has this many further tags at most, each on the bookmarks that say its word.
  mostExtras: number;
  // Two words this close are one thing, and only one of them becomes a tag. Measured between the vectors of words.ts.
  sameThing: number;
  // The main tag keeps its word when this share of its group says the word. Bookd then gives it only to a bookmark that says it.
  wordShare: number;
}

// The closeness numbers are measured for TEXT_MODEL with tools/tag-limits.ts: another model needs new ones. wordsTried, mostExtras and wordShare are judgment.
export const TAG_LIMITS: TagLimits = {
  minLibrary: 50,
  start: 0.35,
  merge: 0.6,
  join: 0.4,
  rounds: 3,
  minGroup: 5,
  mostProposals: 15,
  mostGrouped: 5000,
  minWords: 3,
  floor: 0.4,
  ownShare: 0.25,
  minTagged: 3,
  wordsTried: 8,
  mostExtras: 2,
  sameThing: 0.45,
  wordShare: 0.9,
};
