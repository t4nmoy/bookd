// Measures the limits of tag proposals and automatic tags (src/lib/tags/limits.ts) on made-up posts, with the copy of the model in .cache/models/.
// It embeds what the product embeds and then calls the product's own functions.
//   npm run tune:tags                     prints the tables
//   node tools/tag-limits.ts --check      prints only faults; exit 1 when the limits give a mixed group or a wrong automatic tag on the made-up posts,
//                                         when a word pair is on the wrong side of sameThing, when a group of tools/tag-rule-posts.ts does not get its tags,
//                                         or when the posts of e2e/tag-posts.ts do not give what the end-to-end tests expect
// The long posts of tools/meaning-posts.ts are left out: they are made of the same kind of filler text, to test the search.
import { TAG_BY_HAND, TAG_LATER_SINGLE, TAG_POSTS, TAG_TOPICS } from '../e2e/tag-posts.ts';
import { TEXT_MODEL } from '../src/lib/embed/model.ts';
import { type TagCenter, tagCenter, tagsFor } from '../src/lib/tags/auto.ts';
import { tagsOfGroups } from '../src/lib/tags/group-tags.ts';
import { groupVectors } from '../src/lib/tags/groups.ts';
import { TAG_LIMITS } from '../src/lib/tags/limits.ts';
import { hashtagKeys, textKeys, typicalWords, wordKey } from '../src/lib/tags/names.ts';
import { canBeGrouped } from '../src/lib/tags/propose.ts';
import { averageOf, centerOf, centered, dot } from '../src/lib/tags/vectors.ts';
import { wordVectors } from '../src/lib/tags/words.ts';
import { type EmbeddedPost, e2eAuthor, loadEmbedder, loadWordEmbedder, tuneAuthor } from './embed-posts.ts';
import { TUNE_POSTS } from './meaning-posts.ts';
import { RULE_GROUPS } from './tag-rule-posts.ts';

const check = process.argv.includes('--check');
const say = (line = '') => {
  if (!check) console.log(line);
};
const faults: string[] = [];
const fault = (line: string) => {
  faults.push(line);
  say(`  FAULT: ${line}`);
};
const two = (value: number) => value.toFixed(2);
const percent = (share: number) => `${Math.round(100 * share)}%`;
const noPause = async () => {};
// The same as addAutoTags allows for one bookmark.
const MOST_AUTO_TAGS = 3;
// How far from its limit a post of the end-to-end tests must be: the browser's vectors differ a little from Node's.
const ROOM = 0.05;

const embed = await loadEmbedder();
const vectorsOf = wordVectors(await loadWordEmbedder());

// A library: every post has a vector; `lang` says which posts can be in a proposal.
interface Library {
  posts: (EmbeddedPost & { lang: string })[];
  // The vectors with the average of the library taken away.
  vectors: Float32Array[];
}
function libraryOf(posts: (EmbeddedPost & { lang: string })[]): Library {
  const average = averageOf(posts.map((post) => post.vector));
  return { posts, vectors: posts.map((post) => centered(post.vector, average)) };
}
// A group with its tags. `members` and the members of a further tag are places in the library.
interface Group {
  members: number[];
  main: string;
  keepsWord: boolean;
  extras: { word: string; members: number[] }[];
  // The typical words that the tags were chosen from, and the center of the group.
  words: string[];
  center: Float32Array;
}
async function groupsOf(library: Library): Promise<Group[]> {
  const places = library.posts.flatMap((post, i) => (canBeGrouped(post.lang, post.text, TAG_LIMITS.minWords) ? [i] : []));
  const candidates = places.map((i) => ({ vector: library.vectors[i]!, text: library.posts[i]!.text }));
  const groups = await groupVectors(
    candidates.map((candidate) => candidate.vector),
    TAG_LIMITS,
    noPause,
  );
  const hashtags = new Set(library.posts.flatMap((post) => hashtagKeys(post.text)));
  const tags = await tagsOfGroups(candidates, groups, hashtags, vectorsOf, TAG_LIMITS);
  const words = typicalWords(
    candidates.map((candidate) => candidate.text),
    groups,
    TAG_LIMITS.wordsTried,
  );
  return groups.map((group, at) => ({
    members: group.map((member) => places[member]!),
    main: tags[at]!.main,
    keepsWord: tags[at]!.mainSaid,
    extras: tags[at]!.extras.map((extra) => ({ word: extra.word, members: extra.members.map((member) => places[member]!) })),
    words: words[at]!,
    center: centerOf(group.map((member) => candidates[member]!.vector)),
  }));
}
const tagsText = (group: Pick<Group, 'main' | 'extras'>) =>
  group.main === ''
    ? 'no shared word'
    : [`"${group.main}"`, ...group.extras.map((extra) => `"${extra.word}" on ${extra.members.length}`)].join(' + ');
// The same text for the tags that a file of posts expects.
const wantedText = (wanted: { main: string; extras: { word: string; count: number }[] }) =>
  tagsText({
    main: wanted.main,
    extras: wanted.extras.map((extra) => ({ word: extra.word, members: Array.from({ length: extra.count }, () => 0) })),
  });
// The group that is exactly these places of its library.
const groupOf = (groups: Group[], places: number[]) => {
  const wanted = [...places].sort((a, b) => a - b).join();
  return groups.find((candidate) => [...candidate.members].sort((a, b) => a - b).join() === wanted);
};
const centerFor = (library: Library, tagId: string, members: number[]): TagCenter | null =>
  tagCenter(
    tagId,
    members.map((i) => library.vectors[i]!),
    TAG_LIMITS,
  );

say(`Model ${TEXT_MODEL.id}. Limits: ${JSON.stringify(TAG_LIMITS)}`);

// The made-up posts of the search tool: the topic of each post is known.
const tunePosts = TUNE_POSTS.map((post, n) => ({ ...post, n })).filter((post) => !post.long);
const tune = libraryOf(
  await Promise.all(tunePosts.map(async (post) => ({ ...(await embed(post.text, tuneAuthor(post.n))), lang: post.lang }))),
);
const topicOf = (i: number) => (tunePosts[i]!.lang === 'en' ? tunePosts[i]!.topic : null);
const topics = [...new Set(tunePosts.map((_, i) => topicOf(i)).filter((topic) => topic !== null))];

say(
  `\n1. Groups of ${tunePosts.length} made-up posts in ${topics.length} topics (posts in other languages and small talk are in the library)`,
);
const tuneGroups = await groupsOf(tune);
for (const group of tuneGroups) {
  const counts = new Map<string, number>();
  for (const i of group.members) counts.set(String(topicOf(i)), (counts.get(String(topicOf(i))) ?? 0) + 1);
  const [topic, count] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
  const share = count / group.members.length;
  say(`  ${String(group.members.length).padStart(3)} posts, ${percent(share)} of "${topic}", tags: ${tagsText(group)}`);
  if (topic === 'null' || share < 0.75) fault(`a group of ${group.members.length} made-up posts is ${percent(share)} of "${topic}"`);
}
if (tuneGroups.length === 0) say('  none');

say('\n2. Automatic tags: a tag of the first posts of each topic, and every other post of the library against all the tags');
say('  posts in a tag | right tags | wrong tags | right posts found');
for (const size of [3, 5, 8]) {
  const tagged = new Set<number>();
  const centers: TagCenter[] = [];
  for (const topic of topics) {
    const members = tunePosts.flatMap((_, i) => (topicOf(i) === topic ? [i] : [])).slice(0, size);
    members.forEach((i) => tagged.add(i));
    const center = centerFor(tune, topic, members);
    if (center) centers.push(center);
  }
  let right = 0;
  let wrong = 0;
  let possible = 0;
  tunePosts.forEach((_, i) => {
    if (tagged.has(i)) return;
    if (topicOf(i) !== null) possible += 1;
    for (const tagId of tagsFor(tune.vectors[i]!, centers, MOST_AUTO_TAGS)) {
      if (tagId === topicOf(i)) right += 1;
      else wrong += 1;
    }
  });
  say(`  ${String(size).padStart(14)} | ${String(right).padStart(10)} | ${String(wrong).padStart(10)} | ${percent(right / possible)}`);
  if (size === 5 && wrong > 1) fault(`tags of 5 made-up posts gave ${wrong} wrong automatic tags`);
}

// The posts of the end-to-end tests.
say(`\n3. The ${TAG_POSTS.length} posts of the end-to-end tests`);
const e2ePosts = async (texts: string[]) =>
  Promise.all(texts.map(async (text, n) => ({ ...(await embed(text, e2eAuthor(n))), lang: 'en' })));
const e2e = libraryOf(await e2ePosts(TAG_POSTS));
const placesOf = (topic: number) => TAG_TOPICS[topic]!.posts.map((post) => TAG_POSTS.indexOf(post));
if (e2e.posts.length < TAG_LIMITS.minLibrary) fault(`the end-to-end tests have ${e2e.posts.length} posts, under the smallest library`);

const e2eGroups = await groupsOf(e2e);
for (const group of e2eGroups) say(`  a group of ${group.members.length}, tags: ${tagsText(group)}`);
if (e2eGroups.length !== TAG_TOPICS.length)
  fault(`the posts of the end-to-end tests give ${e2eGroups.length} groups, not ${TAG_TOPICS.length}`);
const groupOfTopic = (t: number) => groupOf(e2eGroups, placesOf(t));
TAG_TOPICS.forEach((topic, t) => {
  const group = groupOfTopic(t);
  if (!group) fault(`no group is exactly the ${placesOf(t).length} posts of "${topic.main}"`);
  else if (tagsText(group) !== wantedText(topic))
    fault(`the group of "${topic.main}" has the tags ${tagsText(group)}; the end-to-end tests expect ${wantedText(topic)}`);
});

{
  const centers = TAG_TOPICS.map((topic, t) => centerFor(e2e, topic.main, placesOf(t))!);
  const inTopic = new Set(TAG_TOPICS.flatMap((_, t) => placesOf(t)));
  const nearest = Math.max(
    ...e2e.vectors.flatMap((vector, i) => (inTopic.has(i) ? [] : centers.map((center) => dot(vector, center.center)))),
  );
  say(`  the post of no topic that is nearest to a group is at ${two(nearest)} from its center`);
  if (nearest > TAG_LIMITS.join - 2 * ROOM) fault(`a post of no topic is at ${two(nearest)} from a group of the end-to-end tests`);
}

say('  A later post against the tag of its topic, in a library with that post');
for (const [t, topic] of TAG_TOPICS.entries()) {
  for (const [label, later] of [
    ['of the topic', topic.later],
    ['about another thing', TAG_LATER_SINGLE],
  ] as const) {
    const library = libraryOf(await e2ePosts([...TAG_POSTS, later]));
    const center = centerFor(library, topic.main, placesOf(t))!;
    const closeness = dot(library.vectors.at(-1)!, center.center);
    say(`    "${topic.main}": limit ${two(center.limit)}, the later post ${label} is at ${two(closeness)}`);
    if (label === 'of the topic')
      say(
        `      its own posts are at ${placesOf(t)
          .map((i) => two(dot(library.vectors[i]!, center.center)))
          .join(', ')}`,
      );
    if (label === 'of the topic' && closeness < center.limit + ROOM)
      fault(`the later post of "${topic.main}" is at ${two(closeness)}, with a limit of ${two(center.limit)}`);
    if (label !== 'of the topic' && closeness > center.limit - 2 * ROOM)
      fault(`the later post about another thing is at ${two(closeness)} from "${topic.main}"`);
  }
}

say('  "Tag the untagged" with a tag of the first three posts of a topic');
{
  const topic = TAG_TOPICS[TAG_BY_HAND.topic]!;
  const members = placesOf(TAG_BY_HAND.topic).slice(0, 3);
  const center = centerFor(e2e, topic.main, members)!;
  const got: number[] = [];
  e2e.posts.forEach((_, i) => {
    if (members.includes(i)) return;
    const closeness = dot(e2e.vectors[i]!, center.center);
    if (Math.abs(closeness - center.limit) < ROOM / 2)
      fault(`a post is at ${two(closeness)} from the tag made by hand, too near its limit of ${two(center.limit)}`);
    if (tagsFor(e2e.vectors[i]!, [center], MOST_AUTO_TAGS).length > 0) got.push(i);
  });
  const ofTopic = got.filter((i) => placesOf(TAG_BY_HAND.topic).includes(i)).length;
  const others = placesOf(TAG_BY_HAND.topic).filter((i) => !members.includes(i));
  say(`    the other posts of the topic are at ${others.map((i) => two(dot(e2e.vectors[i]!, center.center))).join(', ')}`);
  const rest = e2e.posts.flatMap((_, i) => (placesOf(TAG_BY_HAND.topic).includes(i) ? [] : [dot(e2e.vectors[i]!, center.center)]));
  say(`    the nearest post of another subject is at ${two(Math.max(...rest))}`);
  say(`    "${topic.main}": limit ${two(center.limit)}; ${got.length} posts get the tag, ${ofTopic} of them of the topic`);
  if (got.length !== TAG_BY_HAND.gets || ofTopic !== got.length) {
    fault(`the tag made by hand goes to ${got.length} posts (${ofTopic} of its topic); the end-to-end test expects ${TAG_BY_HAND.gets}`);
  }
}

say('\n4. Short tags');
say(`  Two words are one thing at ${two(TAG_LIMITS.sameThing)} or more. The closeness of word pairs:`);
{
  const pairs: [kind: 'one' | 'two' | 'between', a: string, b: string][] = [
    ['one', 'programming', 'coding'],
    ['one', 'crypto', 'cryptocurrency'],
    ['one', 'fitness', 'workout'],
    ['one', 'cybersecurity', 'infosec'],
    ['between', 'marathon', 'running'],
    ['between', 'docker', 'kubernetes'],
    ['between', 'sourdough', 'baking'],
    ['between', 'kubernetes', 'k8s'],
    ['between', 'cybersecurity', 'security'],
    ['between', 'linux', 'homelab'],
    ['between', 'python', 'javascript'],
    ['two', 'infosec', 'linux'],
    ['two', 'react', 'css'],
    ['two', 'ai', 'llm'],
    ['two', 'postgres', 'performance'],
    ['two', 'agents', 'tools'],
  ];
  const vectors = await vectorsOf([...new Set(pairs.flatMap(([, a, b]) => [a, b]))]);
  const labels = { one: 'one thing', two: 'two things', between: 'not checked' };
  for (const [kind, a, b] of pairs) {
    const closeness = dot(vectors.get(a)!, vectors.get(b)!);
    say(`    ${two(closeness)}  ${a} / ${b}  (${labels[kind]})`);
    if (kind === 'one' && closeness < TAG_LIMITS.sameThing + ROOM)
      fault(`"${a}" and "${b}" are at ${two(closeness)}: too near the limit to count as one thing`);
    if (kind === 'two' && closeness > TAG_LIMITS.sameThing - 2 * ROOM)
      fault(`"${a}" and "${b}" are at ${two(closeness)}: too near the limit to count as two things`);
  }
}

// Prints how far each choice of the tags of a group is from its limit, and reports one that is too near. sameThing, noRoom: the hashtag words that give no tag.
async function choicesOf(library: Library, group: Group): Promise<{ sameThing: string[]; noRoom: string[]; share: number }> {
  const vectors = await vectorsOf(group.words);
  const ranked = group.words
    .map((word) => ({ word, closeness: dot(vectors.get(word)!, group.center) }))
    .sort((a, b) => b.closeness - a.closeness);
  say(
    `    "${group.main}": the words by their closeness to the group: ${ranked.map(({ word, closeness }) => `${word} ${two(closeness)}`).join(', ')}`,
  );
  if (ranked.length > 1 && ranked[0]!.closeness - ranked[1]!.closeness < ROOM)
    fault(`the main tag "${ranked[0]!.word}" is ${two(ranked[0]!.closeness - ranked[1]!.closeness)} before "${ranked[1]!.word}"`);
  const saidBy = (word: string) => group.members.filter((i) => textKeys(library.posts[i]!.text).has(wordKey(word))).length;
  const hashtags = new Set(library.posts.flatMap((post) => hashtagKeys(post.text)));
  const tags = [group.main];
  const sameThing: string[] = [];
  const noRoom: string[] = [];
  for (const word of group.words) {
    const said = saidBy(word);
    if (word === group.main || !hashtags.has(wordKey(word)) || said < TAG_LIMITS.minTagged) continue;
    const nearest = Math.max(...tags.map((tag) => dot(vectors.get(word)!, vectors.get(tag)!)));
    const same = nearest >= TAG_LIMITS.sameThing;
    const full = tags.length > TAG_LIMITS.mostExtras;
    const what = same
      ? 'it is the same thing'
      : full
        ? `it is one more than the ${TAG_LIMITS.mostExtras} further tags of a group`
        : 'it is a further tag';
    say(`      #${word}, in ${said} posts: at ${two(nearest)} from the nearest tag of the group, so ${what}`);
    if (Math.abs(nearest - TAG_LIMITS.sameThing) < ROOM)
      fault(`the word "${word}" is at ${two(nearest)} from a tag of "${group.main}", too near the limit of ${two(TAG_LIMITS.sameThing)}`);
    if (same) sameThing.push(word);
    else if (full) noRoom.push(word);
    else tags.push(word);
  }
  const share = saidBy(group.main) / group.members.length;
  say(`      ${percent(share)} of its posts say "${group.main}"`);
  return { sameThing, noRoom, share };
}

say(`  ${RULE_GROUPS.length} made-up groups that use each rule, in a library with the posts of table 1`);
{
  const texts = RULE_GROUPS.flatMap((rule) => rule.posts);
  const library = libraryOf([
    ...tune.posts,
    ...(await Promise.all(texts.map(async (text, n) => ({ ...(await embed(text, tuneAuthor(500 + n))), lang: 'en' })))),
  ]);
  const groups = await groupsOf(library);
  let from = tune.posts.length;
  for (const rule of RULE_GROUPS) {
    const group = groupOf(
      groups,
      rule.posts.map((_, i) => from + i),
    );
    from += rule.posts.length;
    if (!group) {
      fault(`no group is exactly the ${rule.posts.length} posts of "${rule.main}"`);
      continue;
    }
    if (tagsText(group) !== wantedText(rule)) fault(`the group of "${rule.main}" has the tags ${tagsText(group)}, not ${wantedText(rule)}`);
    const { sameThing, noRoom, share } = await choicesOf(library, group);
    const keeps = group.keepsWord ? 'keeps' : 'does not keep';
    say(`      the most typical word is "${group.words[0]}"; the tag ${keeps} its word`);
    if (group.keepsWord !== rule.keepsWord) fault(`the tag "${rule.main}" ${keeps} its word: ${percent(share)} of its posts say it`);
    if (rule.mostTypical !== undefined && group.words[0] !== rule.mostTypical)
      fault(`the most typical word of "${rule.main}" is "${group.words[0]}", not "${rule.mostTypical}"`);
    if (sameThing.join() !== (rule.sameThing ?? []).join())
      fault(
        `in "${rule.main}", the words that are the same thing as a tag are [${sameThing.join(', ')}], not [${(rule.sameThing ?? []).join(', ')}]`,
      );
    if (noRoom.join() !== (rule.noRoom ?? []).join())
      fault(
        `in "${rule.main}", the words with no room for a further tag are [${noRoom.join(', ')}], not [${(rule.noRoom ?? []).join(', ')}]`,
      );
  }
}

say('  The tags of the groups of the end-to-end tests, and how far each choice is from its limit');
for (const [t, topic] of TAG_TOPICS.entries()) {
  const group = groupOfTopic(t);
  if (!group) continue;
  const { share } = await choicesOf(e2e, group);
  if (share < TAG_LIMITS.wordShare) fault(`only ${percent(share)} of the posts of "${topic.main}" say the word: the tag would not keep it`);
  if (!textKeys(topic.later).has(wordKey(topic.main)))
    fault(`the later post of "${topic.main}" does not say the word, so it would get no tag by itself`);
  for (const extra of topic.extras) {
    if (textKeys(topic.later).has(wordKey(extra.word)))
      fault(`the later post of "${topic.main}" says "${extra.word}": the end-to-end test expects that it does not get that tag`);
  }
  const [first] = group.extras;
  if (first === undefined || topic.laterWithWord === undefined) continue;
  // The two later posts against the further tag, in a library that has both.
  const library = libraryOf(await e2ePosts([...TAG_POSTS, topic.later, topic.laterWithWord]));
  const further = centerFor(library, first.word, first.members)!;
  const main = centerFor(library, topic.main, group.members)!;
  const [plain, withWord] = [library.vectors.at(-2)!, library.vectors.at(-1)!];
  say(
    `      "${first.word}": limit ${two(further.limit)}; the later post that says the word is at ${two(dot(withWord, further.center))}, and at ${two(dot(withWord, main.center))} from "${topic.main}" (limit ${two(main.limit)})`,
  );
  say(
    `      the later post that does not say it is at ${two(dot(plain, further.center))}: ${dot(plain, further.center) >= further.limit ? 'only the word keeps the tag away' : 'it is not close enough either'}`,
  );
  if (!textKeys(topic.laterWithWord).has(wordKey(first.word)) || !textKeys(topic.laterWithWord).has(wordKey(topic.main)))
    fault(`the second later post of "${topic.main}" does not say both words`);
  if (dot(withWord, further.center) < further.limit + ROOM)
    fault(`the later post that says "${first.word}" is at ${two(dot(withWord, further.center))}, with a limit of ${two(further.limit)}`);
  if (dot(withWord, main.center) < main.limit + ROOM)
    fault(
      `the later post that says "${first.word}" is at ${two(dot(withWord, main.center))} from "${topic.main}", with a limit of ${two(main.limit)}`,
    );
}

if (check) for (const line of faults) console.error(line);
say(faults.length === 0 ? '\nNo fault.' : `\n${faults.length} faults.`);
process.exit(faults.length === 0 ? 0 : 1);
