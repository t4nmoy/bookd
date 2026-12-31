// The made-up set for the floor of search by meaning. No real post is in this file.

export interface TunePost {
  text: string;
  // null: the post fits no query.
  topic: string | null;
  lang: string;
  // A long post has one paragraph about its topic near its end. It is measured by itself.
  long?: boolean;
}

export interface TuneQuery {
  query: string;
  topic: string | null;
  kind: 'question' | 'phrase' | 'word' | 'nothing';
}

// A search for one post that the user remembers, in the user's own words.
export interface TuneFind {
  query: string;
  // The text of the post that must come first.
  post: string;
}

const TOPICS: Record<string, { posts: string[]; queries: [string, string, string] }> = {
  databases: {
    posts: [
      'Added a covering index and our slowest report went from 9s to 200ms. Should have checked EXPLAIN months ago.',
      'PSA: if your Postgres table has 400 million rows and no partitioning, vacuum will ruin your weekend.',
      'Hot take: most teams reaching for a distributed database just need a bigger box and a read replica.',
      "TIL you can use a partial index to only cover the rows where status = 'pending'. Tiny index, huge win.",
      'Our migration locked the users table for 11 minutes in production. Always add columns as nullable first.',
      'SQLite in WAL mode handles way more write traffic than people assume. We run a whole product on one file.',
      'N+1 strikes again. One page was firing 312 SELECTs. Fixed with a single join.',
      'Connection pooling saved us. 2,000 clients, 40 actual connections, zero timeouts since.',
      'Wrote up how we shard by tenant id and why we regret picking the hash too early. Link in bio.',
      'Finally understood MVCC after drawing the tuple versions on paper. Dead rows everywhere.',
    ],
    queries: ['how do I make my database queries faster', 'query performance', 'database'],
  },
  'web front end': {
    posts: [
      'Rewrote our dashboard in plain web components. Bundle went from 900kB to 110kB and nobody noticed a missing feature.',
      'CSS grid with subgrid finally makes card layouts sane. No more magic numbers for aligning footers.',
      'The amount of JavaScript we ship to render a blog post is honestly embarrassing.',
      'Hydration errors are the new null pointer exception. Server says one thing, client says another.',
      'container queries > media queries for anything that lives in a sidebar. Fight me.',
      'Spent the day chasing a layout shift caused by a font swap. font-display: optional fixed it.',
      'React server components clicked for me once I stopped thinking of them as components.',
      'Accessibility tip: if your button is a div, it is not a button. Use the real element.',
      'Dark mode done right is not inverting colors. Make a second palette with proper contrast.',
      'Our design system has 14 kinds of button. I am deleting 11 of them this sprint.',
    ],
    queries: ['what is the best way to build a web user interface', 'frontend frameworks', 'CSS'],
  },
  'machine learning': {
    posts: [
      'Fine-tuned a small model on 2,000 support tickets and it beats the giant one on our eval. Data quality > parameter count.',
      'Attention is just a learned lookup table with soft keys. That sentence took me three years to believe.',
      'Our embeddings drifted after the tokenizer update and retrieval quality fell off a cliff. Pin your versions.',
      'The loss curve looked perfect and the outputs were garbage. Always read samples, not just metrics.',
      'Quantizing to 4 bits cut memory by 70% and we lost about one point of accuracy. Worth it.',
      "LLMs do not 'know' things, they predict tokens. The distinction matters when you build products on them.",
      'Gradient clipping fixed the exploding updates. Should have been the first thing I tried.',
      'RAG is 90% search and 10% generation. Most teams spend their time on the wrong 10%.',
      'Trained on a single GPU for six days. The electricity bill is now part of my hyperparameter search.',
      'Overfitting is when your model memorizes the answers to the practice exam and fails the real one.',
    ],
    queries: ['how are large language models trained', 'neural networks', 'AI'],
  },
  'build pipelines': {
    posts: [
      'Cut our CI from 38 minutes to 9 by caching dependencies and splitting tests across 6 runners.',
      'Friday deploys are fine if you can roll back in one click. If you cannot, fix that first.',
      'Flaky tests are a tax on every engineer, every day. Quarantine them or delete them.',
      'We ship to production 40 times a day now. The secret was feature flags, not courage.',
      'Canary releases caught a memory leak at 2% of traffic. Nobody outside the team ever knew.',
      'Our Docker image was 2.1GB. Multi-stage builds got it down to 180MB.',
      'The build was green and the release was broken. Green is not the same as working.',
      'Infrastructure as code means your mistakes are now reproducible.',
      'Moved our runners to spot instances and the monthly bill dropped by 60%.',
      "A merge queue ended the 'who broke main' conversations for good.",
    ],
    queries: ['how can we speed up our deployment pipeline', 'continuous integration', 'deployment'],
  },
  'programming languages': {
    posts: [
      'The borrow checker yelled at me for two days and then the program ran correctly the first time. Rust is weird.',
      "Go's error handling is ugly and I have never once been surprised by it in production. Maybe that's the point.",
      "TypeScript's type system is a programming language that happens to compile to nothing.",
      'Learned Elixir over the holidays. Pattern matching in function heads should be everywhere.',
      'Python is the second-best tool for every job, which is why it wins.',
      'Null was a billion dollar mistake and we keep paying interest on it.',
      'Wrote the same parser in Zig and C. The Zig version found two bugs in the C version.',
      'Generics finally made our Go code shorter instead of longer. Took a few years.',
      'Every Lisp programmer ends up writing a Lisp. It is the circle of life.',
      'Garbage collection pauses of 2ms. The JVM in 2026 is not the JVM you remember.',
    ],
    queries: ['which programming language should I learn next', 'type systems', 'Rust'],
  },
  'bread baking': {
    posts: [
      '72% hydration, overnight cold proof, and the crumb finally opened up. Only took 14 loaves.',
      'My starter is three years old and has a name. Do not judge me.',
      'Steam in the first 20 minutes is the whole secret to a crackly crust. Dutch oven or ice cubes.',
      'Fed the levain at 8, mixed at noon, shaped at 5. Bulk fermentation waits for nobody.',
      'Whole wheat flour drinks water like a sponge. Add 5% more than the recipe says.',
      'The windowpane test lied to me again. Under-kneaded, dense, still delicious with butter.',
      'Scoring pattern attempt number six: it looks like a leaf if you squint.',
      'Baked focaccia with way too much olive oil. No regrets.',
      'Why did nobody tell me fresh yeast smells this good?',
      'Sourdough discard crackers are the best thing to come out of this hobby.',
    ],
    queries: ['how do I bake bread at home', 'sourdough starter', 'baking'],
  },
  coffee: {
    posts: [
      'Dialed in the new beans at 18g in, 38g out, 27 seconds. Tastes like blueberries.',
      'A burr grinder matters more than the machine. I will die on this hill.',
      'Pour-over at 94 degrees with a 30 second bloom. Morning ritual complete.',
      'The cafe near work charges 6 euros for a flat white and I keep paying it.',
      'Cold brew concentrate lasts me the whole week. 1:5 ratio, 16 hours in the fridge.',
      'Light roasts are not sour, your extraction is just too short.',
      'Descaled the espresso machine for the first time in a year. I am ashamed.',
      'Milk steaming finally clicked: start the whirlpool early, stop stretching at 35 degrees.',
      'Decaf after 3pm changed my sleep more than any gadget.',
      'Bought an AeroPress for travel and now I use it at home more than anything else.',
    ],
    queries: ['how do I brew better coffee', 'espresso machine', 'coffee'],
  },
  running: {
    posts: [
      'First sub-50 10k this morning. The last two kilometers were pure stubbornness.',
      'Long run Sunday: 28k at easy pace, legs felt fine until the stairs at home.',
      'Zone 2 training is boring and it works. My heart rate at the same pace dropped 9 beats.',
      'New shoes with a carbon plate feel like cheating. I like cheating.',
      'Marathon taper week makes me feel slow, heavy, and convinced I forgot how to run.',
      'Shin splints again. Back to the foam roller and the walk of shame.',
      'Track intervals: 8 x 400m. The seventh one always lies about being the last.',
      'Ran in the rain for an hour and it was the best part of my week.',
      'Signed up for my first trail ultra. 50k, 2,100m of climbing, zero experience.',
      'Negative splits are just patience with a stopwatch.',
    ],
    queries: ['how should I train for a marathon', 'running shoes', 'jogging'],
  },
  'mountain walks': {
    posts: [
      'Reached the ridge just as the clouds opened. Whole valley below in gold light.',
      'Six hours up, three hours down, knees filing a formal complaint.',
      'The hut had no electricity and the best soup I have ever eaten.',
      'Snow still on the pass in June. Turned around 200m below the summit, no regrets.',
      'Trail markers disappeared in the fog. Compass and patience got us back.',
      'Camped by the lake at 1,900m. Woke up to ice on the tent and a perfect reflection.',
      'New boots, old blisters. Should have broken them in before a 20k day.',
      'The fjord from above looks like someone spilled blue ink between the cliffs.',
      'Reindeer on the plateau this morning. They were not impressed by us.',
      'Packing list for a weekend in the hills: rain jacket, more socks than you think, chocolate.',
    ],
    queries: ['where can I go hiking with a view', 'mountain trail', 'hiking'],
  },
  'money and markets': {
    posts: [
      'The central bank held rates again. Markets priced in two cuts by summer.',
      'Inflation came in at 2.4%, lowest in three years. Bond yields barely moved.',
      'Index funds are boring and that is the entire point.',
      'Tech stocks lost 4% in a day and my feed is full of people calling it a crash.',
      'Dollar cost averaging: the strategy for people who admit they cannot time anything.',
      'Mortgage rates dropped below 4% and the housing listings doubled overnight.',
      'Earnings season: half the companies beat estimates and fell anyway.',
      'Your emergency fund is not an investment. It is insurance.',
      'The yield curve un-inverted and nobody knows if that is good news.',
      'Compound interest is the eighth wonder of the world and also why my credit card scares me.',
    ],
    queries: ['what is happening with interest rates and inflation', 'stock market', 'investing'],
  },
  space: {
    posts: [
      'The new telescope resolved a galaxy from 400 million years after the Big Bang. Look at those spiral arms.',
      'Booster landed on the barge for the 20th time. This will never feel normal.',
      "Saturn's rings are edge-on this year, so it looks like a naked ball through my little scope.",
      'The probe has been traveling for 48 years and still phones home at 160 bits per second.',
      'Aurora visible this far south tonight. Solar storm of the decade.',
      'They found water ice in a permanently shadowed crater near the lunar south pole.',
      'A neutron star is a city-sized object heavier than the sun. Physics is unhinged.',
      'Watched the station pass overhead with the kids. Four minutes of pure wonder.',
      "The exoplanet's atmosphere shows carbon dioxide and maybe methane. Maybe.",
      'Launch scrubbed at T-minus 40 seconds. Rockets are hard, valves are harder.',
    ],
    queries: ['what did astronomers discover recently', 'rocket launch', 'astronomy'],
  },
  'home garden': {
    posts: [
      'First ripe tomato of the season. It cost me roughly 40 euros in soil and pride.',
      'Slugs ate every single lettuce seedling overnight. This means war.',
      'Raised beds, drip irrigation, and a timer. The garden now waters itself while I sleep.',
      'Planted garlic in October, forgot about it, and just pulled 30 perfect bulbs.',
      'The zucchini plant produced 14 kilos. Neighbors now hide when they see me coming.',
      'Compost bin is finally steaming. Never thought I would be proud of rot.',
      'Basil hates cold nights. Lost the whole pot to one early frost.',
      'Bees all over the lavender this morning. Best thing I ever planted.',
      'Pruned the apple tree hard in winter and it thanked me with twice the blossom.',
      "Chili seedlings under a grow light in the living room. My partner calls it 'the lab'.",
    ],
    queries: ['how do I grow vegetables at home', 'tomato plants', 'gardening'],
  },
};

const SMALL_TALK = [
  'good morning everyone',
  'lol',
  'this.',
  'Thank you all for the kind messages today, it means a lot.',
  'Mondays, am I right?',
  'I have no words.',
  'Happy birthday to my favorite person!',
  'Just landed. Long day.',
  'ok that made me laugh way too hard',
  'Anyone else awake?',
  'Thread 🧵',
  'So true.',
  'New profile picture, who dis',
  'What a game last night!',
  'Counting down the days until the holidays.',
  "I can't believe it's already December.",
  'Big news coming soon. Stay tuned.',
  'Why is my neighbor drilling at 7am on a Sunday',
  'Reminder to drink some water.',
  "That's it. That's the post.",
];

const OTHER_LANGUAGES: [lang: string, topic: string, text: string][] = [
  ['no', 'bread baking', 'Bakte surdeigsbrød i dag, og skorpen ble helt perfekt.'],
  ['no', 'mountain walks', 'Gikk opp til toppen før soloppgang, og utsikten over fjorden var utrolig.'],
  ['no', 'money and markets', 'Sentralbanken holdt renten uendret, og kronen svekket seg litt.'],
  ['es', 'databases', 'Añadí un índice a la tabla y la consulta ahora tarda diez milisegundos.'],
  ['es', 'running', 'Mi primer maratón en menos de cuatro horas, no siento las piernas.'],
  ['es', 'coffee', 'El café de especialidad de esta tostadora sabe a frutos rojos.'],
  ['de', 'build pipelines', 'Unsere Pipeline braucht nur noch acht Minuten, seit die Tests parallel laufen.'],
  ['de', 'home garden', 'Die Tomaten auf dem Balkon sind endlich reif.'],
  ['de', 'space', 'Das neue Teleskop zeigt Galaxien aus der Frühzeit des Universums.'],
  ['ja', 'machine learning', '新しいモデルを小さなデータで微調整したら精度が上がった。'],
  ['ja', 'running', '今朝は十キロ走った。足が痛い。'],
  ['ja', 'coffee', 'このコーヒー豆はとても香りがいい。'],
  ['ar', 'programming languages', 'تعلمت لغة برمجة جديدة هذا الأسبوع وأحببتها كثيرا.'],
  ['ar', 'bread baking', 'خبزت خبزا في البيت لأول مرة وكانت النتيجة رائعة.'],
  ['ar', 'money and markets', 'أسعار الفائدة ارتفعت مرة أخرى هذا الشهر.'],
];

// A long post: sentences about something that fits no query, and one paragraph about a topic near the end.
const LONG: { topic: string; filler: string[]; paragraph: string }[] = [
  {
    topic: 'bread baking',
    filler: [
      'We got the keys to the new apartment on a Tuesday and the elevator was broken from the first hour.',
      'The movers carried the sofa up four floors and one of them asked me twice whether I really needed it.',
      'Every box was labeled in my handwriting, which means that nobody, including me, could read a single label.',
      'The landlord forgot to mention that the bathroom window does not close and the hallway light has a mind of its own.',
      'I spent an evening on the phone with the internet provider, who insisted that my address does not exist.',
      'My sister came over with a drill, a spirit level and very strong opinions about where shelves should go.',
      'The old tenants left a piano behind, and nobody knows how it got up the stairs or how it will ever leave.',
      'We painted the bedroom in a color called quiet morning, which on the wall looks exactly like gray.',
      'The neighbors downstairs introduced themselves by knocking on the ceiling with a broom at ten in the evening.',
      'I counted eleven trips to the hardware store in one week, and the staff now greet me by name.',
      'The wardrobe came in forty-three pieces with a manual that seems to describe a different wardrobe.',
      'On Saturday the heating finally worked, and we celebrated by sitting on the floor with takeaway noodles.',
    ],
    paragraph:
      'In the middle of all this I baked for the first time in the new kitchen. The dough rose slowly because the apartment is cold, so I left it in the fridge overnight. The loaf came out with a dark crust and an open crumb, and the whole stairwell smelled of fresh bread.',
  },
  {
    topic: 'databases',
    filler: [
      'My cousin got married in a small town by the sea, and the whole family traveled there in three cars.',
      'The ceremony was in a garden behind the church, and it started forty minutes late because the rings were in the wrong car.',
      'My uncle gave a speech that lasted longer than the dinner and included a story about a goat.',
      'The band played every song a little too fast, and the dance floor was full from the first minute anyway.',
      'Somebody released white doves, and one of them refused to leave and sat on the cake table all evening.',
      'The bride changed into trainers after the first dance and nobody saw her sit down again.',
      'My grandmother danced with every single guest and corrected their steps while she did it.',
      'The photographer climbed on a chair, then on a table, and then asked whether there was a ladder.',
      'At midnight they served soup, which I am told is a tradition, and it was the best part of the meal.',
      'The children fell asleep under the tables one by one, wrapped in the jackets of their parents.',
      'We walked back to the hotel along the beach, carrying our shoes and half of the flowers.',
      'In the morning everybody met again for breakfast and told the same stories as if they were new.',
    ],
    paragraph:
      'The night before the wedding, the booking system at work went down and I sat with my laptop in the hotel lobby for two hours. A missing index made every lookup scan the whole orders table, and the slow queries piled up until the database stopped answering. One CREATE INDEX later the page loaded in a blink.',
  },
  {
    topic: 'running',
    filler: [
      'The interviews were spread over five days, each one in a different building of the same company.',
      'On Monday I talked to a recruiter who read my own CV to me slowly, line by line.',
      'The second round was a case study about a shop that sells umbrellas in a town where it never rains.',
      'I wore the same jacket every day and hoped that nobody would compare notes.',
      'One manager asked where I see myself in five years, and I heard myself say something about lakes.',
      'The office had a slide between two floors, and nobody I met had ever used it.',
      'At lunch a future colleague explained the coffee machine to me for twenty minutes.',
      'The panel on Wednesday had seven people, and four of them never said a word.',
      'I was asked to draw the organization on a whiteboard, and my boxes got smaller and smaller toward the right.',
      'Somebody had prepared a quiz about the history of the company, with prizes.',
      'The last conversation was with the founder, who mostly wanted to talk about sailing.',
      'On Friday evening they called and said that they needed another week to decide.',
    ],
    paragraph:
      'To clear my head I went running along the canal at six every morning. Ten kilometers at an easy pace, with a few fast strides at the end, and on Wednesday a set of hill repeats. By Thursday my legs were heavy, but my heart rate was calm and I slept well.',
  },
  {
    topic: 'money and markets',
    filler: [
      'Our club started the season with a new coach and the oldest squad in the league.',
      'The first home match ended nil nil, and the highlight was a dog that ran onto the pitch.',
      'In September we lost four times in a row, and the coach began to wear a different coat for luck.',
      'The goalkeeper saved two penalties in one game and then let in a shot from the halfway line.',
      'Our striker scored with his knee, his shoulder and once, it seemed, with his ear.',
      'The away supporters filled half a bus and sang for ninety minutes in the rain.',
      'Somebody painted the old stand in the wrong shade of blue, and the club decided to keep it.',
      'The derby in November was postponed twice because the pitch was under water.',
      'A boy from the youth team came on in the last minute and won the game with his first touch.',
      'The chairman promised a new scoreboard, and the old one answered by showing the wrong score all evening.',
      'By the winter break we were ninth, which the local paper called a quiet miracle.',
      'The spring fixtures came out, and every difficult match was away on a Tuesday night.',
    ],
    paragraph:
      'Meanwhile the central bank raised its interest rate again, and my mortgage payment went up with it. I moved some savings into an index fund, set up a monthly transfer, and stopped looking at the stock prices every day. Inflation ate the rest.',
  },
  {
    topic: 'space',
    filler: [
      'We rented an old estate car with a sticky gearbox and a radio that only found one station.',
      'The first day we drove four hundred kilometers and argued about the map for three hundred of them.',
      'Lunch was at a gas station that sold surprisingly good sandwiches and nothing else.',
      'My friend insisted on stopping at every roadside stall, so the boot slowly filled with honey and peaches.',
      'A flat tire cost us an afternoon and introduced us to a farmer with a very large jack.',
      'The motel had a pool, which was empty, and a sign that said the pool was closed.',
      'We sang along to the same six songs until neither of us could stand them any more.',
      'In one village the road was closed for a parade of tractors, and we stayed to watch.',
      'The car began to make a noise like a kettle, and we agreed not to talk about it.',
      'Somewhere after the border the landscape turned flat and yellow and the sky got very big.',
      'We ate dinner on the bonnet most evenings, because the picnic table was always taken by wasps.',
      'On the last day we returned the car with eleven new scratches and a full tank.',
    ],
    paragraph:
      'On the third night there was no cloud and no town for fifty kilometers. We lay on the roof of the car and looked at the Milky Way, counted two satellites, and argued about one very bright planet that turned out to be Jupiter. Through the binoculars we could even see its four moons.',
  },
  {
    topic: 'machine learning',
    filler: [
      'I signed up for swimming lessons at thirty-five, in a class where the next oldest pupil was nine.',
      'The teacher had a whistle, a clipboard and no patience for people who hold the side of the pool.',
      'In the first week I learned to put my face in the water, which sounds small and was not.',
      'My goggles leaked from the first minute, so I saw the whole course through a thin layer of chlorine.',
      'Floating on my back felt impossible until, one evening, it suddenly was not.',
      'The children overtook me in every lane and were very polite about it.',
      'I practiced the arm movement on the kitchen floor, to the great interest of the dog.',
      'Breathing to the left worked, breathing to the right ended in a cough every single time.',
      'After a month I swam one whole length without touching the bottom and nobody clapped.',
      'The changing room had a hair dryer that sounded like a plane and produced cold air.',
      'I bought a swimming cap in a color that the shop called coral and my friends called a warning.',
      'In the last lesson we jumped in from the edge, and I came up laughing.',
    ],
    paragraph:
      'At work that month we were training a small language model on our own documents. The first version memorized the training set and failed every new question, so we added more data, lowered the learning rate and stopped the training earlier. The second neural network was smaller and answered better.',
  },
];

function longPost({ filler, paragraph }: { filler: string[]; paragraph: string }): string {
  // Three rounds of the sentences in another order each time, the paragraph, and one more round.
  const round = (shift: number) => filler.map((_sentence, i) => filler[(i * 5 + shift) % filler.length]).join(' ');
  return [round(0), round(1), round(2), paragraph, round(3)].join('\n\n');
}

export const TUNE_POSTS: TunePost[] = [
  ...Object.entries(TOPICS).flatMap(([topic, { posts }]) => posts.map((text) => ({ text, topic, lang: 'en' }))),
  ...SMALL_TALK.map((text) => ({ text, topic: null, lang: 'en' })),
  ...LONG.map((long) => ({ text: longPost(long), topic: long.topic, lang: 'en', long: true })),
  ...OTHER_LANGUAGES.map(([lang, topic, text]) => ({ text, topic, lang })),
];

const KINDS = ['question', 'phrase', 'word'] as const;
const NOTHING = ['asdf qwer', 'zxqv plomk', 'the', 'a', '12345', '!!!', '(', 'lorem ipsum dolor', 'https://t.co/abc', '🙂'];

export const TUNE_QUERIES: TuneQuery[] = [
  ...Object.entries(TOPICS).flatMap(([topic, { queries }]) => queries.map((query, i) => ({ query, topic, kind: KINDS[i]! }))),
  ...NOTHING.map((query) => ({ query, topic: null, kind: 'nothing' as const })),
];

// The number is the place of the post in the list of its topic, from 0.
const FINDS: [topic: string, post: number, query: string][] = [
  ['databases', 0, 'speeding up a slow report with an index'],
  ['databases', 6, 'too many small queries on one page'],
  ['web front end', 5, 'page jumps when the font loads'],
  ['web front end', 9, 'too many button variants in the component library'],
  ['machine learning', 0, 'smaller model beat the big one after training on our own data'],
  ['machine learning', 9, 'model learns the training examples by heart'],
  ['build pipelines', 2, 'tests that fail at random'],
  ['build pipelines', 5, 'shrinking a container image'],
  ['programming languages', 0, 'the compiler complained about ownership but then the code just worked'],
  ['programming languages', 5, 'null references were a costly mistake'],
  ['bread baking', 2, 'how to get a crispy crust'],
  ['bread baking', 9, 'what to do with leftover starter'],
  ['coffee', 1, 'grinder is more important than the espresso maker'],
  ['coffee', 8, 'no caffeine in the afternoon helps sleeping'],
  ['running', 2, 'slow easy runs lowered my pulse'],
  ['running', 5, 'pain in the lower legs from running'],
  ['mountain walks', 5, 'sleeping in a tent next to a mountain lake'],
  ['mountain walks', 4, 'got lost in bad visibility and used a compass'],
  ['money and markets', 4, 'invest the same amount every month'],
  ['money and markets', 5, 'cheaper home loans and more houses for sale'],
  ['space', 5, 'frozen water found on the moon'],
  ['space', 3, 'old spacecraft still sending data'],
  ['home garden', 1, 'snails destroyed my salad plants'],
  ['home garden', 2, 'automatic watering system for the vegetable beds'],
];

export const TUNE_FINDS: TuneFind[] = FINDS.map(([topic, post, query]) => ({ query, post: TOPICS[topic]!.posts[post]! }));
