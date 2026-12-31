// Measures the limits of search by meaning on made-up posts, with the copy of the model in .cache/models/.
// It embeds what the product embeds: meaningText of a post, cut by chunkText, with the pooling of TEXT_MODEL.
//   npm run tune:floor                      prints the tables
//   node tools/meaning-floor.ts --check     prints only faults; exit 1 when src/lib/search/floor.ts does not hold the chosen numbers
import path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';
import { E2E_POSTS, E2E_QUERIES } from '../e2e/meaning-posts.ts';
import { meaningText } from '../src/lib/db/main-text.ts';
import { chunkText } from '../src/lib/embed/chunk.ts';
import { QUERY_INSTRUCTION, TEXT_MODEL } from '../src/lib/embed/model.ts';
import type { Limits, ListLimits } from '../src/lib/search/floor.ts';
import { MEANING_LIMITS, countKept, lowestKept, worthAsking } from '../src/lib/search/floor.ts';
import type { TunePost, TuneQuery } from './meaning-posts.ts';
import { TUNE_FINDS, TUNE_POSTS, TUNE_QUERIES } from './meaning-posts.ts';

const check = process.argv.includes('--check');
const say = (line = '') => {
  if (!check) console.log(line);
};

env.localModelPath = `${path.resolve(import.meta.dirname, '../.cache/models')}/`;
env.allowRemoteModels = false;
env.allowLocalModels = true;
const extractor = await pipeline('feature-extraction', TEXT_MODEL.repo, { dtype: TEXT_MODEL.dtype });

async function embed(text: string): Promise<Float32Array> {
  const output = await extractor(text, { pooling: TEXT_MODEL.pooling, normalize: true });
  return Float32Array.from(output.data as Float32Array);
}
const countTokens = (piece: string) => extractor.tokenizer.encode(piece, { add_special_tokens: false }).length;
const dot = (a: Float32Array, b: Float32Array) => a.reduce((sum, value, i) => sum + value * b[i]!, 0);

// A made-up author for each post, because the product embeds the author with the text.
const FIRST = ['Mara', 'Jonas', 'Priya', 'Tomasz', 'Aiko', 'Lucas', 'Ingrid', 'Omar', 'Chloe', 'Dmitri', 'Sofia', 'Kwame'];
const LAST = ['Lindqvist', 'Okafor', 'Tanaka', 'Moreau', 'Novak', 'Haddad', 'Berg', 'Castillo', 'Ivanov', 'Mensah'];
function withAuthor(text: string, name: string, handle: string): string {
  const author = { id: '', name, handle, avatarUrl: '' };
  return meaningText({ id: '', author, text, createdAt: 0, lang: 'en', quoted: null, links: [], media: [], article: null });
}
const tuneText = (text: string, i: number) => {
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[(i * 7) % LAST.length]!;
  return withAuthor(text, `${first} ${last}`, `${first.toLowerCase()}_${last.toLowerCase()}${i % 90}`);
};
// The authors that the fake X of the end-to-end tests gives its posts.
const e2eText = (text: string, n: number) => withAuthor(text, `Made Up Author ${n % 3}`, `madeup_author${n % 3}`);

interface Doc {
  chunks: Float32Array[];
}
async function docOf(text: string): Promise<Doc> {
  const chunks: Float32Array[] = [];
  for (const chunk of chunkText(text, countTokens)) chunks.push(await embed(chunk));
  return { chunks };
}
// A post has the score of its best chunk.
function scoreOf(query: Float32Array, doc: Doc): { score: number; chunk: number } {
  let best = { score: -1, chunk: 0 };
  doc.chunks.forEach((vector, chunk) => {
    const score = dot(query, vector);
    if (score > best.score) best = { score, chunk };
  });
  return best;
}

type Post = TunePost & { doc: Doc };
type Query = TuneQuery & { vector: Float32Array };
const posts: Post[] = [];
for (const [i, post] of TUNE_POSTS.entries()) posts.push({ ...post, doc: await docOf(tuneText(post.text, i)) });
const askFor = (query: string) => embed(QUERY_INSTRUCTION + query);
const queries: Query[] = [];
for (const query of TUNE_QUERIES) queries.push({ ...query, vector: await askFor(query.query) });

// Every post is in the ranking, as in the product. The long posts and the posts in other languages also have their own tables.
const english = posts.filter((post) => post.lang === 'en' && !post.long);
const longs = posts.filter((post) => post.long);
const others = posts.filter((post) => post.lang !== 'en');
const topical = queries.filter((query) => query.kind !== 'nothing');
const nothing = queries.filter((query) => query.kind === 'nothing');
const asked = nothing.filter((query) => worthAsking(query.query));

const rank = (vector: Float32Array) =>
  posts.map((post) => ({ post, score: scoreOf(vector, post.doc).score })).sort((a, b) => b.score - a.score);
const rankings = new Map(queries.map((query) => [query, rank(query.vector)]));
const finds: { query: string; list: ReturnType<typeof rank>; place: number; score: number }[] = [];
for (const find of TUNE_FINDS) {
  const list = rank(await askFor(find.query));
  const place = list.findIndex((entry) => entry.post.text === find.post) + 1;
  finds.push({ query: find.query, list, place, score: list[place - 1]!.score });
}
const two = (value: number) => value.toFixed(2);
const three = (value: number) => value.toFixed(3);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

say(
  `Model ${TEXT_MODEL.id}, pooling ${TEXT_MODEL.pooling}. ${english.length} English posts, ${longs.length} long posts, ${others.length} posts in other languages.`,
);
say(
  `${topical.length} queries with a topic, ${finds.length} searches for one known post, ${nothing.length} queries that fit nothing (${asked.length} of them are asked by the product).`,
);

say('\n1. Scores (lowest, 5%, middle, 95%, highest)');
const spread = (scores: number[]) => {
  const sorted = [...scores].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]!;
  return [sorted[0]!, at(0.05), at(0.5), at(0.95), sorted.at(-1)!].map(three).join('  ');
};
let pairs = 0;
let wins = 0;
for (const kind of ['question', 'phrase', 'word'] as const) {
  const right: number[] = [];
  const wrong: number[] = [];
  for (const query of topical.filter((q) => q.kind === kind)) {
    const list = rankings.get(query)!;
    for (const { post, score } of list) (post.topic === query.topic ? right : wrong).push(score);
    for (const a of list)
      for (const b of list)
        if (a.post.topic === query.topic && b.post.topic !== query.topic) {
          pairs += 1;
          if (a.score > b.score) wins += 1;
        }
  }
  say(`  ${kind.padEnd(9)} posts of the topic   ${spread(right)}`);
  say(`  ${''.padEnd(9)} other posts          ${spread(wrong)}`);
}
say(`  A post of the topic is over another post in ${two((100 * wins) / pairs)}% of the pairs.`);
say(
  `  The 5 best posts of a topic query are of its topic in ${two(
    100 *
      mean(
        topical.map(
          (query) =>
            rankings
              .get(query)!
              .slice(0, 5)
              .filter((entry) => entry.post.topic === query.topic).length / 5,
        ),
      ),
  )}% of the places.`,
);
say(`  known post         ${spread(finds.map((find) => find.score))}`);
say(
  `  The known post is first in ${finds.filter((find) => find.place === 1).length} of ${finds.length} searches, in the first 3 in ${finds.filter((find) => find.place <= 3).length}, in the first 5 in ${finds.filter((find) => find.place <= 5).length}. Worst place: ${Math.max(...finds.map((find) => find.place))}.`,
);
say('  The best score of each query that fits nothing:');
for (const query of nothing) {
  const best = rankings.get(query)![0]!;
  say(`    ${three(best.score)}  ${JSON.stringify(query.query).padEnd(22)} ${worthAsking(query.query) ? '' : '(not asked)'}`);
}

// keep: how many of the scores of one search stay. The scores are those of every post, best first.
function measure(keep: (scores: number[]) => number, of: Query[] = topical) {
  let right = 0;
  let kept = 0;
  let keptRight = 0;
  for (const query of of) {
    const list = rankings.get(query)!;
    const count = keep(list.map((entry) => entry.score));
    kept += count;
    keptRight += list.slice(0, count).filter((entry) => entry.post.topic === query.topic).length;
    right += list.filter((entry) => entry.post.topic === query.topic).length;
  }
  const foundKept = finds.filter((find) => find.place <= keep(find.list.map((entry) => entry.score))).length;
  const nothingKept = asked.map((query) => keep(rankings.get(query)!.map((entry) => entry.score)));
  return {
    recall: keptRight / right,
    precision: kept === 0 ? 1 : keptRight / kept,
    each: kept / of.length,
    foundKept,
    nothingHits: nothingKept.reduce((sum, count) => sum + count, 0),
  };
}

const { band, most } = MEANING_LIMITS;
const FLOORS = Array.from({ length: 16 }, (_, i) => Math.round((0.5 + i * 0.01) * 100) / 100);
const BANDS = [0.04, 0.06, 0.08, 0.1, 0.15, 1];
// The floor by itself: it is the only limit in a library that is too small to have a crowd.
const byFloor = (limits: ListLimits) => (scores: number[]) => countKept(scores, limits);
// What the product keeps: the limits of the library on the score of every post, then the limits of the list.
const byAll = (limits: Limits) => (scores: number[]) => {
  const lowest = lowestKept(scores, limits);
  return countKept(
    scores.filter((score) => score >= lowest),
    limits,
  );
};
const cells = FLOORS.flatMap((floor) =>
  BANDS.map((width) => ({ floor, band: width, most, ...measure(byFloor({ floor, band: width, most })) })),
);
say(
  `\n2. The floor by itself. Each floor and band, with ${most} hits at most: recall / precision of the topic queries, hits for each query | known posts kept | hits of the queries that fit nothing`,
);
say(`  floor  ${BANDS.map((width) => `band ${two(width)}`.padEnd(27)).join('')}`);
for (const floor of FLOORS) {
  const row = cells.filter((cell) => cell.floor === floor);
  say(
    `  ${two(floor)}   ${row.map((cell) => `${two(cell.recall)}/${two(cell.precision)} ${cell.each.toFixed(1).padStart(4)} |${String(cell.foundKept).padStart(3)} |${String(cell.nothingHits).padStart(3)}`.padEnd(27)).join('')}`,
  );
}

// A query that fits nothing must not get a list: one hit for every three such queries at most. The lowest floor that gives this
// keeps the most right posts.
const allowed = Math.floor(asked.length / 3);
const chosen = cells.find((cell) => cell.band === band && cell.nothingHits <= allowed);
say(
  `\n3. The chosen floor, with the band ${two(band)}: the lowest floor at which the ${asked.length} queries that fit nothing keep ${allowed} hits or fewer together.`,
);
if (chosen) {
  say(
    `  floor ${two(chosen.floor)}: recall ${two(chosen.recall)}, precision ${two(chosen.precision)}, ${chosen.each.toFixed(1)} hits for each topic query, ${chosen.foundKept} of ${finds.length} known posts kept, ${chosen.nothingHits} hits for the queries that fit nothing`,
  );
  for (const kind of ['question', 'phrase', 'word'] as const) {
    const part = measure(
      byFloor(chosen),
      topical.filter((query) => query.kind === kind),
    );
    say(`    ${kind.padEnd(9)} recall ${two(part.recall)}, precision ${two(part.precision)}, ${part.each.toFixed(1)} hits for each query`);
  }
  const lost = finds.filter(
    (find) =>
      find.place >
      countKept(
        find.list.map((entry) => entry.score),
        chosen,
      ),
  );
  for (const find of lost) say(`    lost: ${JSON.stringify(find.query)} (place ${find.place}, score ${three(find.score)})`);
} else {
  say('  No floor of the table fits the rule.');
}
const used: Limits = { ...MEANING_LIMITS, floor: chosen?.floor ?? MEANING_LIMITS.floor };
const keptOf = byAll(used);

const { crowd, base, rate } = MEANING_LIMITS;
const spreads = (count: number) => base + rate * Math.log(count);
say(
  `\n4. The whole rule on these ${posts.length} posts. A library of ${crowd} bookmarks or more also asks a hit to stand out from the crowd of its search:`,
);
say(
  `   ${two(base)} + ${two(rate)} × ln(bookmarks) spreads over the middle score. That is ${spreads(posts.length).toFixed(1)} spreads here, ${spreads(1000).toFixed(1)} for 1,000 bookmarks and ${spreads(10_000).toFixed(1)} for 10,000.`,
);
say('   base and rate are not measured here: this set is too small.');
const whole = measure(keptOf);
say(
  `  recall ${two(whole.recall)}, precision ${two(whole.precision)}, ${whole.each.toFixed(1)} hits for each topic query, ${whole.foundKept} of ${finds.length} known posts kept, ${whole.nothingHits} hits for the queries that fit nothing`,
);
for (const kind of ['question', 'phrase', 'word'] as const) {
  const part = measure(
    keptOf,
    topical.filter((query) => query.kind === kind),
  );
  say(`    ${kind.padEnd(9)} recall ${two(part.recall)}, precision ${two(part.precision)}, ${part.each.toFixed(1)} hits for each query`);
}
for (const find of finds.filter((entry) => entry.place > keptOf(entry.list.map((row) => row.score)))) {
  say(`    lost: ${JSON.stringify(find.query)} (place ${find.place}, score ${three(find.score)})`);
}
say('  Other values of base:');
for (const other of [-0.4, -0.2, 0, 0.2, 0.4]) {
  const part = measure(byAll({ ...used, base: other }));
  say(
    `    ${two(other)}: recall ${two(part.recall)}, precision ${two(part.precision)}, ${part.each.toFixed(1)} hits for each topic query, ${part.foundKept} known posts kept, ${part.nothingHits} hits for the queries that fit nothing`,
  );
}

say('\n5. The long posts, for the question of their topic');
for (const post of longs) {
  const query = topical.find((q) => q.topic === post.topic && q.kind === 'question')!;
  const list = rankings.get(query)!;
  const place = list.findIndex((entry) => entry.post === post) + 1;
  const { score, chunk } = scoreOf(query.vector, post.doc);
  say(
    `  ${post.topic!.padEnd(18)} place ${String(place).padStart(3)} of ${list.length}, score ${three(score)}, best chunk ${chunk + 1} of ${post.doc.chunks.length}, ${place <= keptOf(list.map((entry) => entry.score)) ? 'kept' : 'dropped'}`,
  );
}

say('\n6. The posts and queries of the end-to-end tests');
const faults: string[] = [];
const e2e: Doc[] = [];
for (const [n, text] of E2E_POSTS.entries()) e2e.push(await docOf(e2eText(text, n)));
const e2eRanking = async (query: string) => {
  const vector = await askFor(query);
  return e2e.map((doc, post) => ({ post, score: scoreOf(vector, doc).score })).sort((a, b) => b.score - a.score);
};
for (const { query, post } of E2E_QUERIES) {
  const list = await e2eRanking(query);
  const place = list.findIndex((entry) => entry.post === post) + 1;
  const score = list[place - 1]!.score;
  const next = list.find((entry) => entry.post !== post)!;
  const kept = keptOf(list.map((entry) => entry.score));
  const lowest = lowestKept(
    list.map((entry) => entry.score),
    used,
  );
  say(
    `  ${JSON.stringify(query).padEnd(42)} post ${String(post).padStart(2)}: place ${place}, score ${three(score)}, next post ${String(next.post).padStart(2)} at ${three(next.score)}, kept ${kept}`,
  );
  if (place !== 1) faults.push(`"${query}": post ${post} is at place ${place}, not first.`);
  else if (score < lowest + 0.03)
    faults.push(`"${query}": post ${post} has ${three(score)}, less than 0.03 over the lowest score that stays, ${three(lowest)}.`);
}
const both = await e2eRanking('bread starter');
const keptBoth = keptOf(both.map((entry) => entry.score));
say(
  `  "bread starter": ${both
    .slice(0, 4)
    .map((entry) => `post ${entry.post} ${three(entry.score)}`)
    .join(', ')}; kept ${keptBoth}`,
);
if ([both[0]!.post, both[1]!.post].sort((a, b) => a - b).join() !== '0,12')
  faults.push('"bread starter": the two best posts are not posts 12 and 0.');
if (keptBoth < 2) faults.push('"bread starter": post 0 or post 12 is dropped.');
const nothingE2e = await e2eRanking('zxqv plomk');
say(`  "zxqv plomk": best ${three(nothingE2e[0]!.score)}, kept ${keptOf(nothingE2e.map((entry) => entry.score))}`);
if (keptOf(nothingE2e.map((entry) => entry.score)) > 0) faults.push('"zxqv plomk" keeps a post of the end-to-end tests.');

say('\n7. The posts in other languages');
let strays = 0;
let ownStrays = 0;
const perLang = new Map<string, number[]>();
for (const query of topical) {
  const list = rankings.get(query)!;
  const kept = keptOf(list.map((entry) => entry.score));
  list.forEach(({ post, score }, at) => {
    if (post.lang === 'en') return;
    perLang.set(post.lang, [...(perLang.get(post.lang) ?? []), score]);
    if (at < kept) {
      strays += 1;
      if (post.topic === query.topic) ownStrays += 1;
    }
  });
}
say(
  `  ${strays} of ${topical.length * others.length} pairs of a topic query and such a post are kept. ${ownStrays} of them are about the topic of the query.`,
);
const strayBest = Math.max(...asked.flatMap((query) => others.map((post) => scoreOf(query.vector, post.doc).score)));
say(`  The best score of such a post for a query that fits nothing: ${strayBest.toFixed(4)}.`);
for (const [lang, scores] of perLang) say(`    ${lang}: scores ${spread(scores)}`);

if (!chosen) faults.push('No floor of the table fits the rule.');
else if (chosen.floor !== MEANING_LIMITS.floor) {
  faults.push(`MEANING_LIMITS has the floor ${two(MEANING_LIMITS.floor)}, and the chosen floor is ${two(chosen.floor)}.`);
}
if (check) {
  for (const fault of faults) console.log(fault);
  process.exit(faults.length > 0 ? 1 : 0);
}
say(faults.length > 0 ? `\nFaults:\n${faults.map((fault) => `  ${fault}`).join('\n')}` : '\nNo fault.');
