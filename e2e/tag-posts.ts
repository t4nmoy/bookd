// Made-up posts for the end-to-end tests of tag proposals and automatic tags.
// `node tools/tag-limits.ts --check` checks with the real model that they still group as the tests expect.

export interface TagTopic {
  // The tag of its proposal for every post of the topic.
  main: string;
  // The further tags of its proposal, each with the number of posts that say its word.
  extras: { word: string; count: number }[];
  posts: string[];
  // A ninth post of the subject, which a test adds later. It says the main tag and no further tag.
  later: string;
  // A tenth post, which says the word of the first further tag too.
  laterWithWord?: string;
}

export const TAG_TOPICS: TagTopic[] = [
  {
    main: 'sourdough',
    extras: [],
    posts: [
      'My sourdough starter doubled overnight, so the first loaf goes into the oven this morning.',
      'Feed the sourdough starter twice a day when the kitchen is cold, or the loaf comes out flat.',
      'A wetter sourdough dough gives a loaf with an open crumb, if the starter is strong enough.',
      'Baked a sourdough loaf in a cast iron pot and the crust finally crackled.',
      'The sourdough starter smells like vinegar when it is hungry: feed it before you bake.',
      'Scored the sourdough loaf too shallow and it burst open on the side in the oven.',
      'Kept the sourdough starter in the fridge for two weeks and it woke up after one feeding.',
      'Cold proof in the fridge overnight gives the sourdough loaf a deeper, sour taste.',
    ],
    later: 'Fed the sourdough starter this morning, and by the evening the sourdough loaf came out of the oven with a good crust.',
  },
  {
    main: 'postgres',
    // Four posts say #sql too: that word means the same as the main tag, so it is no tag.
    extras: [{ word: 'performance', count: 4 }],
    posts: [
      'Added a partial index on the orders table and the slow Postgres query dropped from four seconds to thirty milliseconds. #performance',
      'EXPLAIN ANALYZE showed a sequential scan: the Postgres query planner ignored the index because the statistics were stale. #sql',
      'A covering index let Postgres answer the query from the index alone, with no visit to the table. #performance',
      'Our Postgres query got slow after the table grew: an index on the foreign key fixed the join. #sql',
      'Vacuum had not run for weeks, so the Postgres index was bloated and every query read dead rows.',
      'Rewrote the Postgres query to use a join in place of a subquery, and the planner picked the index at last. #sql',
      'Each extra index slows down writes: we dropped three that no Postgres query had used in a year. #performance',
      'The Postgres query plan changed after the upgrade, and a missing index made the report time out. #performance #sql',
    ],
    later: 'A composite index in the right column order made the slow Postgres query fast again.',
    laterWithWord:
      'One more index on the orders table took the slowest Postgres query from nine seconds to forty milliseconds. #performance',
  },
  {
    main: 'marathon',
    extras: [],
    posts: [
      'Finished the marathon in 3:42 after sixteen weeks of training, and my legs do not work any more.',
      'The long run is the heart of marathon training: add two kilometers each week, then cut back.',
      'Hit the wall at kilometer 32 of the marathon because I skipped the gels in training.',
      'Marathon training plan, week ten: one long run, one tempo run and three easy days.',
      'Tapering before the marathon feels wrong, but the training is done: one short, easy run a day is enough.',
      'Ran the long run at marathon pace today and held it for 25 kilometers.',
      'New shoes two weeks before the marathon are a risk: do the last long run of the training in them first.',
      'My first marathon went badly, so this time every long training run has water and gels.',
    ],
    later: 'Marathon training this week: one long run at marathon pace and two easy days before the next run.',
  },
];

// Each is about another thing.
export const TAG_SINGLES = [
  'The central bank held interest rates steady and hinted at cuts next year.',
  'The new telescope images show a galaxy thirteen billion light years away.',
  'We moved the team from Jenkins to GitHub Actions and the builds are twice as fast.',
  'This espresso machine makes a better flat white than the cafe downstairs.',
  'Learned the F chord on the guitar today after three weeks of sore fingers.',
  'The tomato plants on the balcony finally have their first green fruits.',
  'Our cat pushed the monitor off the desk again while I was on a call.',
  'Hiked up to the viewpoint above the fjord at sunrise and met nobody on the trail.',
  'The API began answering 429 after five hundred calls, so we added a backoff with jitter.',
  'Painted the hallway a dark green and now the whole apartment looks smaller.',
  'The ferry to the island was canceled because of the storm, so we stayed another night.',
  "My grandmother's recipe for plum jam uses half the sugar and a lot of patience.",
  'The chess club meets on Thursdays, and I still lose to the twelve year old.',
  'Replaced the bike chain and the gears stopped skipping on the hill.',
  "The museum's new exhibition on Viking ships has a full hull you can walk around.",
  'Dark mode done right needs a second color palette with proper contrast.',
  'The dentist says I grind my teeth at night and need a guard.',
  'A fox has moved into the garden shed and the neighbors have named it Gustav.',
  "TypeScript's satisfies operator finally lets me keep literal types in a config object.",
  'The train to Bergen takes seven hours and every one of them has a view.',
  'Sold the old piano to a school, and the movers needed four people for the stairs.',
  'The election debate was mostly about housing prices and almost nothing about schools.',
  'Knitted my first sock and it fits a foot that no human has.',
  'The solar panels on the cabin roof made more power in March than we used.',
  'Watched the documentary about deep sea vents: life without any sunlight at all.',
  'Our landlord wants to raise the rent by nine percent from January.',
  'The printer only works when nobody needs it. Today it printed forty blank pages.',
  'Bought a second-hand film camera and shot the first roll at the harbor.',
  'The kids built a snow fort with a tunnel and refused to come in for dinner.',
  'Olive oil prices doubled this year, so the restaurant changed half its menu.',
];

// A new post about another thing: it must get no tag.
export const TAG_LATER_SINGLE = 'The city opened a new tram line to the airport, and the first ride was free.';

// A tag that a test makes by hand of the first three posts of this topic. `gets`: how many untagged bookmarks "Tag the untagged" then tags.
export const TAG_BY_HAND = { topic: 2, gets: 5 };

// What the fake X shows, the newest bookmark first: a single, then a post of a topic, in turn.
export const TAG_POSTS: string[] = TAG_SINGLES.flatMap((single, i) => {
  const topic = TAG_TOPICS[i % TAG_TOPICS.length]!;
  const post = topic.posts[Math.floor(i / TAG_TOPICS.length)];
  return post === undefined ? [single] : [single, post];
});
