// Made-up posts and queries for the end-to-end tests of search by meaning.
// Each query has at least one word that its post does not have, so only the meaning can find the post.
export const E2E_POSTS = [
  'My starter finally doubled overnight, so the first loaf goes into the oven tomorrow morning.',
  'Added a partial index on the orders table and the slow query dropped from four seconds to thirty milliseconds.',
  'Hiked up to the viewpoint above the fjord at sunrise and met nobody on the trail.',
  'The API began answering 429 after five hundred calls, so we added a backoff with jitter.',
  'Our cat pushed the monitor off the desk again while I was on a call.',
  'Finished the marathon in 3:42 and my legs do not work any more.',
  'The central bank held interest rates steady and hinted at cuts next year.',
  'The new telescope images show a galaxy thirteen billion light years away.',
  'We moved the team from Jenkins to GitHub Actions and the builds are twice as fast.',
  'This espresso machine makes a better flat white than the cafe downstairs.',
  'Learned the F chord on the guitar today after three weeks of sore fingers.',
  'The tomato plants on the balcony finally have their first green fruits.',
  'Sourdough bread tip: feed the starter twice a day when the kitchen is cold.',
];

// `post` is the index of the post that must come first.
export const E2E_QUERIES = [
  { query: 'the dough is ready to bake', post: 0 },
  { query: 'make a database faster', post: 1 },
  { query: 'a mountain hike at dawn', post: 2 },
  { query: 'we hit the rate limit of the API', post: 3 },
  { query: 'my cat broke something', post: 4 },
  { query: 'finishing a 42 km race', post: 5 },
  { query: 'what did the central bank decide', post: 6 },
  { query: 'astronomers photograph a faraway galaxy', post: 7 },
  { query: 'faster CI builds', post: 8 },
  { query: 'home espresso', post: 9 },
  { query: 'learning to play guitar', post: 10 },
  { query: 'vegetables growing on my balcony', post: 11 },
];
