// Made-up posts for the rules of short tags. No real post is in this file.
// tools/tag-limits.ts groups them in a library with the posts of tools/meaning-posts.ts and checks the tags of each group.

export interface RuleGroup {
  main: string;
  // true: the tag keeps its word, because nearly every post says it.
  keepsWord: boolean;
  // The further tags, each with the number of posts that say its word.
  extras: { word: string; count: number }[];
  // The most typical word of the posts, when it is not the main tag.
  mostTypical?: string;
  // Hashtag words of three posts or more that give no tag: the same thing as a tag of the group, or one more than a group can have.
  sameThing?: string[];
  noRoom?: string[];
  posts: string[];
}

// Every post says "club", and ten of the eleven say "chess".
const CHESS: RuleGroup = {
  main: 'chess',
  keepsWord: true,
  extras: [
    { word: 'tactics', count: 5 },
    { word: 'endgame', count: 3 },
  ],
  mostTypical: 'club',
  sameThing: ['strategy'],
  noRoom: ['openings'],
  posts: [
    'Club night at the chess club: six boards, one clock that still works, and a queue for the good set. #tactics',
    'Our chess club ran a puzzle rush before the league match. I missed a knight fork straight away. #tactics',
    'Lost a won position at the chess club again. The pin on the e-file was there the whole time. #tactics #endgame',
    'The juniors at our chess club solve ten forks and skewers before every session. It shows in their results. #tactics #strategy',
    'Chess club homework: find the quiet reply, not the check. Half the room found it. #tactics #strategy',
    'A stronger player at the chess club told me to stop trading pieces when I am behind. Simple plan, hard habit. #strategy',
    'Chess club lecture on weak squares and outposts. I finally see why my knights never have a home. #strategy #openings',
    'Tried the London System at the chess club. Solid, boring, and I got a draw against the top seed. #openings',
    'The chess club library has one book on the Sicilian and eleven members who want it. #openings',
    'Rook and pawn against rook: the club coach made us defend it twenty times at chess practice. #endgame',
    'King and pawn race at the club, counted the tempi wrong and lost by a single tempo. #endgame',
  ],
};

// Seven of the nine say "knitting".
const KNITTING: RuleGroup = {
  main: 'knitting',
  keepsWord: false,
  extras: [],
  posts: [
    'Third attempt at knitting a sock heel and it finally looks like a heel. Short rows are witchcraft.',
    'Knitting on the train again. A stranger asked if the scarf was for sale. It is very much not finished.',
    'Frogged the whole sleeve tonight. Knitting teaches patience, mostly by force.',
    'My knitting group meets on Thursdays. We get through two rows and a lot of gossip.',
    'Bought more wool at the market. The knitting basket no longer closes.',
    'Finished knitting the baby blanket two days before the due date. Cutting it close is a tradition.',
    'Left-handed knitting tutorials are rare, so I mirror every video. My brain hurts but the stitches are even.',
    'Cast on 240 stitches for the cardigan and miscounted twice. Stitch markers every twenty from now on.',
    'Blocking the shawl on the spare bed. The lace pattern finally opened up and I cannot stop looking at it.',
  ],
};

export const RULE_GROUPS: RuleGroup[] = [CHESS, KNITTING];
