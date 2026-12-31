import type { Locator, Page } from '@playwright/test';
import { LIBRARY_NAME, expect, test } from './fixtures';
import { makeOldLibrary, newTag, synced } from './helpers';
import { TAG_BY_HAND, TAG_LATER_SINGLE, TAG_POSTS, TAG_TOPICS } from './tag-posts';

const nav = (page: Page) => page.getByRole('navigation');
const rows = (page: Page) => page.locator('.row');
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const box = (page: Page) => page.getByRole('searchbox', { name: 'Search your bookmarks' });
const notice = (page: Page) => page.locator('.notice');
const card = (page: Page, name: string) => page.getByRole('region', { name: `Suggested tag ${name}`, exact: true });
// The further tags on a card and on the page of a proposal, and the two samples of a card.
const further = (page: Page, name: string) => card(page, name).getByRole('list', { name: 'Further tags' }).getByRole('listitem');
const lines = (page: Page, name: string) => card(page, name).locator('.proposal__sample');
const rowOf = (page: Page, text: string) => rows(page).filter({ hasText: text });

// The line of a list, of a tag or of the proposals in the sidebar, by its exact name.
const line = (page: Page, name: string) =>
  nav(page)
    .locator('.sidebar__item')
    .filter({ has: page.locator('.sidebar__label').getByText(name, { exact: true }) });
const countOf = (page: Page, name: string) => line(page, name).locator('.sidebar__count');

const [BREAD, POSTGRES, MARATHON] = TAG_TOPICS as [(typeof TAG_TOPICS)[number], (typeof TAG_TOPICS)[number], (typeof TAG_TOPICS)[number]];
// The further tag of the Postgres posts.
const PERFORMANCE = POSTGRES.extras[0]!;

async function manage(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `Manage the tag ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

// What the library holds, with the text of a bookmark in the place of its ID and the name of a tag in the place of its ID.
async function tagsInLibrary(page: Page, dump: (page: Page) => Promise<{ library: string }>) {
  const stores = JSON.parse((await dump(page)).library) as {
    bookmarks: { id: string; text: string }[];
    tags: { id: string; name: string; word?: string }[];
    bookmarkTags: { bookmarkId: string; tagId: string; auto?: true }[];
    tagRejections: { bookmarkId: string; tagId: string }[];
  };
  const textOf = new Map(stores.bookmarks.map((bookmark) => [bookmark.id, bookmark.text]));
  const nameOf = new Map(stores.tags.map((tag) => [tag.id, tag.name]));
  const pairs = (rows: { bookmarkId: string; tagId: string }[], name: string) =>
    rows
      .filter((row) => nameOf.get(row.tagId) === name)
      .map((row) => textOf.get(row.bookmarkId)!)
      .sort();
  return {
    tags: stores.tags.map((tag) => `${tag.name}:${tag.word ?? '-'}`).sort(),
    with: (name: string) => pairs(stores.bookmarkTags, name),
    refused: (name: string) => pairs(stores.tagRejections, name),
    byHand: stores.bookmarkTags.filter((row) => row.auto !== true).length,
  };
}

// What goes wrong in the page during a test.
function problems(page: Page): string[] {
  const seen: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') seen.push(message.text());
  });
  page.on('pageerror', (error) => seen.push(String(error)));
  return seen;
}

// Waits until every made-up post is in the library and has its vector, and until the first proposals are there.
async function library(page: Page, vectorIds: () => Promise<string[]>) {
  await synced(page, TAG_POSTS.length);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 60_000 }).toBe(TAG_POSTS.length);
  await expect(countOf(page, 'Suggested tags')).toHaveText(String(TAG_TOPICS.length), { timeout: 30_000 });
}

test('the first sync brings suggested tags; "Accept" makes a tag, and a dropped proposal does not come back', async ({
  fakeX,
  openDashboard,
  vectorIds,
}) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);

  await line(page, 'Suggested tags').click();
  await expect(title(page)).toHaveText('Suggested tags');
  await expect(page.locator('.listhead__count')).toHaveText('3');
  // The name of a proposal is one word of its bookmarks: the test browser has no built-in model.
  for (const topic of TAG_TOPICS) await expect(card(page, topic.main).getByText('8 bookmarks', { exact: true })).toBeVisible();
  await expect(page.getByText('30 untagged bookmarks are in none of these groups.')).toBeVisible();
  // Four Postgres posts say #performance: a further tag for those four. Four say #sql: that word means the same as "postgres", so it is no tag.
  await expect(further(page, POSTGRES.main)).toHaveText([`${PERFORMANCE.word}${PERFORMANCE.count} of 8 bookmarks`]);
  await expect(card(page, BREAD.main).getByRole('list', { name: 'Further tags' })).toHaveCount(0);
  await expect(card(page, MARATHON.main).getByRole('list', { name: 'Further tags' })).toHaveCount(0);
  // The two bookmarks that a proposal shows are of its subject: the most typical one and the least typical one.
  const samples = await lines(page, POSTGRES.main).allTextContents();
  expect(samples).toHaveLength(2);
  expect(samples[0]).toContain('Most typical');
  expect(samples[1]).toContain('Least typical');
  for (const sample of samples) expect(POSTGRES.posts.some((post) => sample.includes(post))).toBe(true);
  await card(page, POSTGRES.main).getByRole('button', { name: 'Show all 8' }).click();
  await expect(title(page)).toHaveText(POSTGRES.main);
  await expect(rows(page)).toHaveCount(8);
  await expect(rows(page).locator('.tag')).toHaveCount(PERFORMANCE.count);
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Suggested tags');

  await page.getByRole('button', { name: `Accept the suggested tag ${BREAD.main}`, exact: true }).click();
  await expect(countOf(page, BREAD.main)).toHaveText('8');
  await expect(countOf(page, 'Suggested tags')).toHaveText('2');
  await expect(countOf(page, 'Untagged')).toHaveText(String(TAG_POSTS.length - 8));
  await line(page, BREAD.main).click();
  await expect(title(page)).toHaveText(BREAD.main);
  await expect(page.getByText('8 bookmarks', { exact: true })).toBeVisible();
  // Bookd put the tag there: a dashed outline and an ✕.
  await expect(rows(page).first().locator('.tag--auto')).toContainText(BREAD.main);
  await expect(
    rows(page)
      .first()
      .getByRole('button', { name: `Remove the tag ${BREAD.main}` }),
  ).toBeVisible();

  await line(page, 'Suggested tags').click();
  await page.getByRole('button', { name: `Drop the suggested tag ${POSTGRES.main}`, exact: true }).click();
  await expect(countOf(page, 'Suggested tags')).toHaveText('1');
  await expect(nav(page).getByText(POSTGRES.main, { exact: true })).toHaveCount(0);

  // A new run: the group that was dropped is not proposed again.
  await line(page, 'Untagged').click();
  await page.getByRole('button', { name: 'Suggest tags' }).click();
  await expect(title(page)).toHaveText('Suggested tags', { timeout: 30_000 });
  await expect(card(page, MARATHON.main)).toBeVisible();
  await expect(card(page, POSTGRES.main)).toHaveCount(0);
  await expect(countOf(page, 'Suggested tags')).toHaveText('1');
  await page.getByRole('button', { name: `Drop the suggested tag ${MARATHON.main}`, exact: true }).click();
  await expect(title(page)).toHaveText('Untagged');
  await page.getByRole('button', { name: 'Suggest tags' }).click();
  await expect(notice(page)).toHaveText('Bookd found no new group of bookmarks that belong together.', { timeout: 30_000 });
  expect(seen).toEqual([]);
});

test('a suggested tag gets its name on the card, and "Accept" right after the typing takes it', async ({
  fakeX,
  openDashboard,
  vectorIds,
}) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  await line(page, 'Suggested tags').click();
  const rename = (name: string) => page.getByRole('button', { name: `Rename the suggested tag ${name}`, exact: true });
  const top = async (part: Locator) => (await part.boundingBox())!.y;
  const accept = card(page, POSTGRES.main).getByRole('button', { name: /^Accept/ });
  // The cards grow when their two samples come.
  await expect(page.locator('.proposal__sample')).toHaveCount(2 * TAG_TOPICS.length);
  const before = await top(accept);
  await rename(PERFORMANCE.word).click();
  await expect(page.getByRole('textbox', { name: `New name of the suggested tag ${PERFORMANCE.word}` })).toBeFocused();
  await page.keyboard.type('Speed');
  await page.keyboard.press('Enter');
  await expect(rename('Speed')).toBeFocused();

  await rename(POSTGRES.main).click();
  // The field is as high as the name: nothing under it moves.
  expect(await top(accept)).toBe(before);
  await page.keyboard.type('Databases');
  await accept.click({ delay: 150 });
  await expect(countOf(page, 'Databases')).toHaveText('8');
  await expect(countOf(page, 'Speed')).toHaveText(String(PERFORMANCE.count));

  await card(page, BREAD.main).getByRole('button', { name: 'Show all 8' }).click();
  await rename(BREAD.main).click();
  await page.keyboard.type('Baking');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText(BREAD.main);
  await rename(BREAD.main).click();
  await page.keyboard.type('Baking');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Baking');
});

test('a further tag goes on the bookmarks that say its word, and what the user takes off on the card stays off', async ({
  fakeX,
  openDashboard,
  vectorIds,
  dump,
}) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);
  await line(page, 'Suggested tags').click();
  await card(page, POSTGRES.main).getByRole('button', { name: 'Show all 8' }).click();
  await expect(rows(page)).toHaveCount(8);

  // The first post says #performance. The fifth one has no hashtag.
  const [withWord, plain] = [POSTGRES.posts[0]!, POSTGRES.posts[4]!];
  await expect(rowOf(page, withWord).locator('.tag')).toHaveText(PERFORMANCE.word);
  await expect(rowOf(page, plain).locator('.tag')).toHaveCount(0);
  await rowOf(page, withWord)
    .getByRole('button', { name: `Take the tag ${PERFORMANCE.word} off this bookmark` })
    .click();
  await expect(further(page, POSTGRES.main)).toHaveText([`${PERFORMANCE.word}3 of 8 bookmarks`]);
  await expect(rowOf(page, withWord).locator('.tag')).toHaveCount(0);
  await rowOf(page, plain).hover();
  await rowOf(page, plain).getByRole('button', { name: 'Take out of the group' }).click();
  await expect(rows(page)).toHaveCount(7);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rowOf(page, plain)).toBeVisible();
  // The tag that was taken off before stays off.
  await expect(further(page, POSTGRES.main)).toHaveText([`${PERFORMANCE.word}3 of 8 bookmarks`]);
  await rowOf(page, plain).hover();
  await rowOf(page, plain).getByRole('button', { name: 'Take out of the group' }).click();
  await expect(rows(page)).toHaveCount(7);
  await card(page, POSTGRES.main).getByRole('button', { name: 'Suggested tags' }).click();
  await expect(card(page, POSTGRES.main).getByText('7 bookmarks', { exact: true })).toBeVisible();
  await expect(page.getByText('31 untagged bookmarks are in none of these groups.')).toBeVisible();

  // A new run makes the two other proposals new and leaves the one that the user changed as it is.
  await line(page, 'Untagged').click();
  await page.getByRole('button', { name: 'Suggest tags' }).click();
  await expect(title(page)).toHaveText('Suggested tags', { timeout: 30_000 });
  await expect(countOf(page, 'Suggested tags')).toHaveText('3');
  await expect(card(page, POSTGRES.main).getByText('7 bookmarks', { exact: true })).toBeVisible();
  await expect(further(page, POSTGRES.main)).toHaveText([`${PERFORMANCE.word}3 of 7 bookmarks`]);

  await page.getByRole('button', { name: `Accept the suggested tag ${POSTGRES.main}`, exact: true }).click();
  await expect(countOf(page, POSTGRES.main)).toHaveText('7');
  await expect(countOf(page, PERFORMANCE.word)).toHaveText('3');
  await expect(countOf(page, 'Untagged')).toHaveText(String(TAG_POSTS.length - 7));
  // The bookmark that left the group is close to the new tag and says its word. "Tag the untagged" still gives it no tag.
  await line(page, 'Untagged').click();
  await page.getByRole('button', { name: 'Tag the untagged' }).click();
  await expect(notice(page)).toHaveText('No untagged bookmark is close enough to one of your tags.', { timeout: 30_000 });
  await expect(countOf(page, POSTGRES.main)).toHaveText('7');

  const got = await tagsInLibrary(page, dump);
  expect(got.tags).toEqual([`${PERFORMANCE.word}:${PERFORMANCE.word}`, `${POSTGRES.main}:${POSTGRES.main}`]);
  expect(got.with(POSTGRES.main)).toEqual(POSTGRES.posts.filter((post) => post !== plain).sort());
  expect(got.with(PERFORMANCE.word)).toEqual(POSTGRES.posts.filter((post) => post.includes('#performance') && post !== withWord).sort());
  expect(got.refused(POSTGRES.main)).toEqual([plain]);
  expect(got.refused(PERFORMANCE.word)).toEqual([withWord, plain].sort());
  expect(got.byHand).toBe(0);
  expect(seen).toEqual([]);
  expect(fakeX.strangers).toEqual([]);
});

test('an open proposal keeps "Accept" in view, marks the open post, and the keys move through it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(60);
  let page = await openDashboard();
  await synced(page, 60);
  await page.evaluate(async (name) => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await done(indexedDB.open(name));
    const bookmarkIds = await done(db.transaction('bookmarks').objectStore('bookmarks').getAllKeys());
    await done(
      db
        .transaction('proposals', 'readwrite')
        .objectStore('proposals')
        .put({ id: 'p1', name: 'business', nameFrom: 'user', bookmarkIds, state: 'open' }),
    );
    db.close();
  }, LIBRARY_NAME);
  page = await openDashboard();
  await line(page, 'Suggested tags').click();
  await page.getByRole('button', { name: 'Show all 60' }).click();
  await expect(title(page)).toHaveText('business');
  const current = page.locator('.row--open');
  await rows(page).nth(1).click();
  await expect(current).toHaveCount(1);
  const place = () => current.locator('xpath=..').getAttribute('data-index');
  expect(await place()).toBe('1');
  for (let step = 0; step < 12; step += 1) await page.keyboard.press('j');
  await expect.poll(place).toBe('13');
  await expect(current).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByRole('button', { name: 'Accept the suggested tag business' })).toBeInViewport({ ratio: 1 });
  // "Take out" covers no text of the post.
  await current.hover();
  const [row, out] = [
    (await current.boundingBox())!,
    (await current.getByRole('button', { name: 'Take out of the group' }).boundingBox())!,
  ];
  const text = (await current.locator('.row__text').boundingBox())!;
  expect(out.y).toBeGreaterThanOrEqual(row.y);
  expect(out.y + out.height).toBeLessThanOrEqual(text.y + 1);
  await page.keyboard.press('Escape');
  await expect(current).toHaveCount(0);
  await expect(title(page)).toHaveText('business');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Suggested tags');
  await expect(page.getByRole('button', { name: 'Show all 60' })).toBeFocused();
});

test('a new bookmark gets a further tag only when it says the word of that tag', async ({ fakeX, openDashboard, vectorIds }) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);
  await line(page, 'Suggested tags').click();
  await page.getByRole('button', { name: `Accept the suggested tag ${POSTGRES.main}`, exact: true }).click();
  await expect(countOf(page, POSTGRES.main)).toHaveText('8');
  await expect(countOf(page, PERFORMANCE.word)).toHaveText(String(PERFORMANCE.count));
  await line(page, 'All bookmarks').click();

  // Two new posts of the subject. Both are close to the two tags; only the second one says #performance.
  fakeX.addText(POSTGRES.later);
  fakeX.addText(POSTGRES.laterWithWord!);
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await synced(page, TAG_POSTS.length + 2);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(TAG_POSTS.length + 2);
  const plain = rows(page).filter({ hasText: POSTGRES.later });
  const withWord = rows(page).filter({ hasText: POSTGRES.laterWithWord! });
  await expect(withWord.locator('.tag--auto')).toHaveCount(2, { timeout: 30_000 });
  await expect(plain.locator('.tag--auto')).toHaveCount(1);
  await expect(plain.locator('.tag--auto')).toContainText(POSTGRES.main);
  await expect(countOf(page, POSTGRES.main)).toHaveText('10');
  await expect(countOf(page, PERFORMANCE.word)).toHaveText(String(PERFORMANCE.count + 1));
  expect(seen).toEqual([]);
});

test('a tag with a long name is split into short tags after a look at them', async ({ fakeX, openDashboard, vectorIds, dump }) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);
  await line(page, 'Suggested tags').click();
  await page.getByRole('button', { name: `Accept the suggested tag ${POSTGRES.main}`, exact: true }).click();
  await expect(countOf(page, PERFORMANCE.word)).toHaveText(String(PERFORMANCE.count));
  await line(page, 'All bookmarks').click();

  // A tag as the version before made it: one long name for the whole group, and no tag for a part of it.
  await manage(page, PERFORMANCE.word, 'Delete');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete tag' }).click();
  await expect(line(page, PERFORMANCE.word)).toHaveCount(0);
  await manage(page, POSTGRES.main, 'Rename');
  await page.getByRole('textbox', { name: `New name of the tag ${POSTGRES.main}` }).fill('index postgres query');
  await page.keyboard.press('Enter');
  await expect(countOf(page, 'index postgres query')).toHaveText('8');

  await line(page, 'index postgres query').click();
  await expect(title(page)).toHaveText('index postgres query');
  await manage(page, 'index postgres query', 'Split into short tags');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Split the tag "index postgres query" into short tags');
  await expect(question).toContainText(`"${POSTGRES.main}" goes on all 8 bookmarks of this tag.`, { timeout: 30_000 });
  await expect(question).toContainText(`"${PERFORMANCE.word}" goes only on the ${PERFORMANCE.count} bookmarks that say it.`);
  await expect(question).toContainText('Then Bookd deletes "index postgres query".');
  // Nothing is written yet.
  expect((await tagsInLibrary(page, dump)).tags).toEqual([`index postgres query:${POSTGRES.main}`]);
  await question.getByRole('button', { name: 'Split', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // The open list is the list of the main tag now.
  await expect(title(page)).toHaveText(POSTGRES.main);
  await expect(countOf(page, POSTGRES.main)).toHaveText('8');
  await expect(countOf(page, PERFORMANCE.word)).toHaveText(String(PERFORMANCE.count));
  await expect(line(page, 'index postgres query')).toHaveCount(0);
  const got = await tagsInLibrary(page, dump);
  expect(got.tags).toEqual([`${PERFORMANCE.word}:${PERFORMANCE.word}`, `${POSTGRES.main}:${POSTGRES.main}`]);
  expect(got.with(POSTGRES.main)).toEqual([...POSTGRES.posts].sort());
  expect(got.with(PERFORMANCE.word)).toEqual(POSTGRES.posts.filter((post) => post.includes('#performance')).sort());
  // A name of one word has no "Split".
  await page.getByRole('button', { name: `Manage the tag ${POSTGRES.main}`, exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Rename', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Split into short tags' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(seen).toEqual([]);
  expect(fakeX.strangers).toEqual([]);
});

test('a new bookmark gets the tag that it is close to, and an ✕ on it holds', async ({ fakeX, openDashboard, vectorIds }) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);
  await line(page, 'Suggested tags').click();
  await page.getByRole('button', { name: `Accept the suggested tag ${BREAD.main}`, exact: true }).click();
  await expect(countOf(page, BREAD.main)).toHaveText('8');
  await line(page, 'All bookmarks').click();

  // One new post about the subject of the tag, and one about another thing.
  fakeX.addText(BREAD.later);
  fakeX.addText(TAG_LATER_SINGLE);
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await synced(page, TAG_POSTS.length + 2);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(TAG_POSTS.length + 2);
  const later = rows(page).filter({ hasText: BREAD.later });
  const other = rows(page).filter({ hasText: TAG_LATER_SINGLE });
  await expect(later.locator('.tag--auto')).toContainText(BREAD.main, { timeout: 30_000 });
  await expect(countOf(page, BREAD.main)).toHaveText('9');
  await expect(other.locator('.tag')).toHaveCount(0);

  await later.getByRole('button', { name: `Remove the tag ${BREAD.main}` }).click();
  await expect(later.locator('.tag')).toHaveCount(0);
  await expect(countOf(page, BREAD.main)).toHaveText('8');
  // Bookd remembers the ✕: "Tag the untagged" does not put the tag back.
  await line(page, 'Untagged').click();
  await page.getByRole('button', { name: 'Tag the untagged' }).click();
  await expect(notice(page)).toHaveText('No untagged bookmark is close enough to one of your tags.', { timeout: 30_000 });
  await expect(countOf(page, BREAD.main)).toHaveText('8');
  expect(seen).toEqual([]);
});

test('"Tag the untagged" gives a tag of three bookmarks to the others of its subject', async ({
  fakeX,
  openDashboard,
  vectorIds,
  dump,
}) => {
  test.setTimeout(180_000);
  fakeX.setTexts(TAG_POSTS);
  const page = await openDashboard();
  const seen = problems(page);
  await library(page, vectorIds);

  const topic = TAG_TOPICS[TAG_BY_HAND.topic]!;
  await newTag(page, 'Running');
  // The list draws only the rows in view, so a search brings each post to the top.
  for (const post of topic.posts.slice(0, 3)) {
    await box(page).fill(post.slice(0, 30));
    const row = rows(page).filter({ hasText: post });
    await row.getByRole('button', { name: 'Tag this bookmark' }).click();
    await page.getByRole('option', { name: 'Running', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(row.locator('.tag').getByText('Running', { exact: true })).toBeVisible();
  }
  await box(page).fill('');
  await expect(countOf(page, 'Running')).toHaveText('3');

  await line(page, 'Untagged').click();
  await page.getByRole('button', { name: 'Tag the untagged' }).click();
  await expect(notice(page)).toHaveText(`${TAG_BY_HAND.gets} bookmarks got a tag.`, { timeout: 30_000 });
  await expect(countOf(page, 'Running')).toHaveText(String(3 + TAG_BY_HAND.gets));

  // Who got the tag: bookmarks of the subject only, each marked as automatic; the three by hand have no mark.
  const { bookmarks, bookmarkTags } = JSON.parse((await dump(page)).library) as {
    bookmarks: { id: string; text: string }[];
    bookmarkTags: { bookmarkId: string; auto?: true }[];
  };
  const textOf = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark.text]));
  const byHand = bookmarkTags.filter((row) => row.auto !== true).map((row) => textOf.get(row.bookmarkId));
  const byBookd = bookmarkTags.filter((row) => row.auto === true).map((row) => textOf.get(row.bookmarkId));
  expect(byHand.sort()).toEqual(topic.posts.slice(0, 3).sort());
  expect(byBookd).toHaveLength(TAG_BY_HAND.gets);
  for (const text of byBookd) expect(topic.posts).toContain(text);
  expect(seen).toEqual([]);
});

test('a library of the version before keeps its tags as tags of the user', async ({ fakeX, openDashboard, context, dump }) => {
  await makeOldLibrary(context, 3);
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 4);
  const old = rows(page).filter({ hasText: 'A made-up post that an older version saved' });
  await expect(old.locator('.tag')).toHaveText('Old tag');
  await expect(old.locator('.tag--auto')).toHaveCount(0);
  await expect(countOf(page, 'Old tag')).toHaveText('1');
  await expect(countOf(page, 'Untagged')).toHaveText('3');
  // The new store is there, and empty: four bookmarks are too few for proposals.
  const stores = JSON.parse((await dump(page)).library) as Record<string, unknown[]>;
  expect(stores.proposals).toEqual([]);
});
