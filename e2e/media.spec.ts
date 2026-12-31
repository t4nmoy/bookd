import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { newTag, panel, picturesRead, rowsInPlace, synced } from './helpers';

declare const chrome: any;

const tiles = (page: Page) => page.locator('.tile');
const openMedia = (page: Page) => page.locator('.sidebar__label', { hasText: 'Media' }).click();
const places = (page: Page) => tiles(page).evaluateAll((all) => all.map((tile) => JSON.stringify(tile.getBoundingClientRect())));

// Chrome's window for a folder cannot be used in a test: a folder that only this extension sees takes its place.
const stubFolder = (page: Page) =>
  page.evaluate(() => {
    (window as any).showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('Media', { create: true });
  });
const savedFiles = (page: Page) =>
  page.evaluate(async () => {
    const folder: any = await (await navigator.storage.getDirectory()).getDirectoryHandle('Media');
    const files: Record<string, number> = {};
    for await (const [name, handle] of folder.entries()) files[name] = (await handle.getFile()).size;
    return files;
  });
async function downloadAll(page: Page, videos: boolean) {
  await page.getByRole('button', { name: 'Download all' }).click();
  await page.getByRole('checkbox', { name: /video/ }).setChecked(videos);
  await page.getByRole('button', { name: 'Choose a folder' }).click();
}

const viewer = (page: Page) => page.locator('.viewer');

test('shows the media over the whole width, and an open picture leaves the others in their places', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(30, ['two-photos', 'plain', 'video', 'gif', 'photo', 'photo', 'photo']);
  const page = await openDashboard();
  await synced(page, 30);
  await openMedia(page);
  await expect(tiles(page)).toHaveCount(7);
  await expect(page.locator('.tile__kind')).toHaveText(['Video', 'GIF']);
  const list = await page.locator('.main').boundingBox();
  expect(list!.x + list!.width).toBe(page.viewportSize()!.width);

  const before = await places(page);
  await tiles(page).nth(1).click();
  await expect(viewer(page).getByText('2 of 2')).toBeVisible();
  await expect(panel(page)).toBeVisible();
  expect(await viewer(page).boundingBox()).toEqual(list);
  expect((await page.locator('.viewer__frame').boundingBox())!.width).toBeGreaterThan(1.5 * JSON.parse(before[1]!).width);
  expect(await places(page)).toEqual(before);

  await page.keyboard.press('ArrowRight');
  await expect(tiles(page).nth(2)).toHaveAttribute('aria-current', 'true');
  await expect(viewer(page).locator('video')).toBeVisible();
  await viewer(page).getByRole('button', { name: 'Previous picture' }).click();
  await expect(viewer(page).getByText('2 of 2')).toBeVisible();
  await page.locator('.viewer__frame').click();
  const large = page.getByRole('dialog', { name: 'Pictures' });
  await expect(large).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
  await panel(page)
    .locator('.panel__body')
    .click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowRight');
  await expect(viewer(page).locator('video')).toBeVisible();
  const frame = await tiles(page)
    .nth(2)
    .evaluate((tile) => getComputedStyle(tile, '::after').boxShadow);
  await panel(page).getByRole('button', { name: 'Close the post' }).click();
  await expect(viewer(page)).toHaveCount(0);
  expect(await places(page)).toEqual(before);
  await expect(tiles(page).nth(2)).toBeFocused();
  expect(
    await tiles(page)
      .nth(2)
      .evaluate((tile) => getComputedStyle(tile, '::after').boxShadow),
  ).toBe(frame);

  await page.getByRole('button', { name: /^Videos/ }).click();
  await expect(tiles(page)).toHaveCount(2);
});

test('the post beside an open picture has room for its buttons and its undo in every window', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6, ['two-photos', 'plain', 'video']);
  const page = await openDashboard();
  await synced(page, 6);
  await newTag(page, 'Bread');
  await openMedia(page);
  for (const width of [1440, 1000, 760, 700, 500]) {
    await page.setViewportSize({ width, height: 700 });
    await tiles(page).first().click();
    await panel(page).getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('option', { name: 'Bread' }).click();
    await page.keyboard.press('Escape');
    await expect(panel(page).getByRole('button', { name: 'Move to' })).toBeVisible();
    expect(
      await panel(page)
        .locator('.panel__tools')
        .evaluate((tools) => tools.scrollWidth - tools.clientWidth),
    ).toBe(0);
    const frame = (await page.locator('.viewer__frame').boundingBox())!;
    expect(frame.width).toBeGreaterThan(width / 4);
    expect(frame.y + frame.height).toBeLessThan((await viewer(page).locator('.mediatools').boundingBox())!.y);
    await viewer(page).getByRole('button', { name: 'Undo' }).click();
    await expect(panel(page).getByRole('button', { name: 'Move to' })).toHaveCount(0);
    await panel(page)
      .getByRole('button', { name: width < 680 ? 'Back' : 'Close the post' })
      .click();
    await expect(viewer(page)).toHaveCount(0);
  }
});

test('the media of any chosen tag show, and choosing moves neither the menu nor its button', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6, ['two-photos', 'plain', 'video']);
  const page = await openDashboard();
  await synced(page, 6);
  await rowsInPlace(page);
  for (const [row, tag] of ['Bread', 'Pasta'].entries()) {
    await newTag(page, tag);
    await page
      .locator('.row')
      .nth(row * 2)
      .dragTo(page.locator('.sidebar__tag', { hasText: tag }));
  }
  await openMedia(page);
  await expect(tiles(page)).toHaveCount(3);
  const filter = page.locator('.tagfilter .button--quiet');
  const lefts = async () => [(await filter.boundingBox())!.x, (await page.locator('.tagmenu').boundingBox())!.x];
  await filter.click();
  await expect(page.locator('.tagmenu')).toBeVisible();
  const before = await lefts();
  for (const [tag, count, label] of [
    ['Bread', 2, 'Bread'],
    ['Pasta', 3, 'Bread+1'],
    ['Bread', 1, 'Pasta'],
    ['Bread', 3, 'Pasta+1'],
  ] as const) {
    await page.getByRole('option', { name: tag }).click();
    await expect(tiles(page)).toHaveCount(count);
    await expect(filter).toHaveText(label);
    expect(await lefts()).toEqual(before);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.tagmenu')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await filter.hover();
  await expect(page.locator('.tip')).toHaveText('Pasta, Bread');
  await page.getByRole('button', { name: 'Show all tags' }).click();
  await expect(filter).toHaveText('All tags');
  await expect(tiles(page)).toHaveCount(3);
});

test('the title and the filters stand beside the search box in every window of a laptop, and under it in a small one', async ({
  fakeX,
  openDashboard,
}) => {
  fakeX.setPosts(6, ['two-photos', 'plain', 'video']);
  const page = await openDashboard();
  await page.setViewportSize({ width: 1280, height: 700 });
  await synced(page, 6);
  await rowsInPlace(page);
  await newTag(page, 'Postgres performance tuning');
  await page
    .locator('.row')
    .first()
    .dragTo(page.locator('.sidebar__tag', { hasText: 'Postgres' }));
  const box = async (part: string) => (await page.locator(part).first().boundingBox())!;
  const middle = async (part: string) => box(part).then(({ y, height }) => y + height / 2);
  const under = (await box('.list')).y;
  const resize = async (width: number) => {
    await page.setViewportSize({ width, height: 700 });
    await expect(page.locator('.app')).toHaveAttribute('data-sidebar', width < 1000 ? 'strip' : 'open');
  };
  const download = page.getByRole('button', { name: 'Download all' });
  const kindsEndBeforeDownload = async () => {
    const kinds = await box('.choice');
    expect(kinds.x + kinds.width).toBeLessThan((await box('.listhead__actions')).x);
  };
  await openMedia(page);
  await expect(tiles(page).first()).toBeVisible();
  for (const { width, word, counts } of [
    { width: 2560, word: true, counts: true },
    { width: 1440, word: true, counts: true },
    { width: 1280, word: false, counts: true },
    { width: 1100, word: false, counts: false },
    { width: 900, word: false, counts: false },
  ]) {
    await resize(width);
    const search = await box('.find');
    const title = await box('.listhead__title');
    expect(title.x - (search.x + search.width), `the title at ${width} px`).toBe(24);
    for (const part of ['.listhead__title', '.tagfilter', '.choice', '.listhead__actions'])
      expect(await middle(part), `${part} at ${width} px`).toBe(await middle('.find'));
    expect((await box('.list')).y).toBe(61);
    await kindsEndBeforeDownload();
    await expect(download.getByText('Download all'), `the word at ${width} px`).toBeVisible({ visible: word });
    await expect(page.locator('.choice__count').first(), `the counts at ${width} px`).toBeVisible({ visible: counts });
  }
  await download.hover();
  await expect(page.locator('.tip')).toHaveText('Download all into a folder');

  await page.locator('.tagfilter .button--quiet').click();
  await page.getByRole('option', { name: 'Postgres' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Show all tags' })).toBeVisible();
  await expect(tiles(page)).toHaveCount(2);
  for (const width of [900, 1280, 1440]) {
    await resize(width);
    expect((await box('.list')).y, `with a long tag at ${width} px`).toBe(61);
    await kindsEndBeforeDownload();
  }

  await resize(760);
  expect((await box('.list')).y).toBe(under);
  expect((await box('.listhead__title')).x).toBe((await box('.find')).x);
});

test('the large view asks for the best file of a video, and for the smaller one when that does not play', async ({
  fakeX,
  openDashboard,
}) => {
  fakeX.setPosts(3, ['video']);
  const page = await openDashboard();
  await synced(page, 3);
  await openMedia(page);
  await tiles(page).first().click();
  const video = viewer(page).locator('video');
  await expect(video).toHaveAttribute('src', /MadeUpLarge\.mp4/);
  const asked = () => fakeX.mediaRequests.filter(({ address }) => address.startsWith('video.twimg.com/'));
  expect(asked()).toEqual([]);
  // The videos of the test have no picture: the player gives up on each file.
  await video.evaluate((player: HTMLVideoElement) => void player.play().catch(() => {}));
  await expect.poll(() => [...new Set(asked().map(({ address }) => address.split('/').at(-1)))]).toEqual(['MadeUpLarge.mp4', 'MadeUp.mp4']);
  expect(asked().flatMap(({ told }) => told)).toEqual([]);
});

test('the pictures that the user looks at stay on the page when the sidebar opens or closes', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(
    120,
    Array.from({ length: 120 }, () => 'photo' as const),
  );
  const page = await openDashboard();
  await page.setViewportSize({ width: 1200, height: 700 });
  await synced(page, 120);
  await openMedia(page);
  await expect(tiles(page).first()).toBeVisible();
  await page.locator('.list').evaluate((list) => list.scrollTo(0, 2500));
  const top = () =>
    page.locator('.list').evaluate((list) => {
      const line = list.getBoundingClientRect().top + 14;
      return [...list.querySelectorAll<HTMLElement>('.tile')].flatMap((tile) => {
        const { top, bottom } = tile.getBoundingClientRect();
        return top <= line && bottom > line ? [tile.dataset.media!] : [];
      });
    });
  await expect.poll(async () => (await top()).length).toBe(4);
  await page.waitForTimeout(200);
  for (const [shape, columns] of [
    ['strip', 5],
    ['open', 4],
    ['strip', 5],
    ['open', 4],
  ] as const) {
    const before = await top();
    await page.keyboard.press('[');
    await expect(page.locator('.app')).toHaveAttribute('data-sidebar', shape);
    await page.waitForTimeout(200);
    const after = await top();
    expect(after).toHaveLength(columns);
    expect(before.filter((key) => after.includes(key))).not.toEqual([]);
  }
});

test('downloads all media into a folder, and does not load a file again that the folder has', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'photo', 'video', 'plain', 'photo']);
  const page = await openDashboard();
  await synced(page, 12);
  await picturesRead(page);
  await openMedia(page);
  await expect(page.locator('.tile img[src^="blob:"]')).toHaveCount(5);
  fakeX.pictures.set('MadeUp1x0', 'gone');
  await stubFolder(page);
  const originals = () => fakeX.mediaRequests.filter(({ size }) => size === 'orig');

  await downloadAll(page, false);
  await expect(page.locator('.notebar p').first()).toHaveText('4 files are in "Media". X no longer has 1 of them: those are small copies.');
  const [line, search] = [await page.locator('.notebar').boundingBox(), await page.locator('.find').boundingBox()];
  expect([line!.x, line!.width]).toEqual([search!.x, search!.width]);
  const names = Object.entries(await savedFiles(page));
  expect(names.map(([name]) => name.replace(/_19\d+_/, '_ID_')).sort()).toEqual([
    'madeup_author0_ID_1.jpg',
    'madeup_author0_ID_2.jpg',
    'madeup_author1_ID_1.jpg',
    'madeup_author1_ID_1_small.webp',
  ]);
  expect(names.every(([, size]) => size > 0)).toBe(true);
  expect(originals()).toHaveLength(4);
  expect(originals().flatMap(({ told }) => told)).toEqual([]);

  await downloadAll(page, true);
  await expect(page.locator('.notebar p').first()).toHaveText('5 files are in "Media".');
  expect(originals()).toHaveLength(4);
  expect(Object.keys(await savedFiles(page)).filter((name) => name.endsWith('.mp4'))).toHaveLength(1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('.notebar')).toHaveCount(0);
  expect(fakeX.strangers).toEqual([]);
});

test('an opened picture gives its text and its file', async ({ fakeX, openDashboard, context }) => {
  fakeX.setPosts(3, ['photo', 'video']);
  fakeX.pictures.set('MadeUp0x0', 'words');
  const page = await openDashboard();
  await synced(page, 3);
  await picturesRead(page);
  await page.locator('.row').first().click();
  await panel(page).getByRole('button', { name: 'Copy text' }).click();
  await expect(panel(page).getByRole('button', { name: 'Copied' })).toBeVisible();

  const started = () =>
    context
      .serviceWorkers()[0]!
      .evaluate(() =>
        chrome.downloads.search({ orderBy: ['startTime'] }).then((all: any[]) => all.map(({ url, state }) => [url.split('?')[0], state])),
      );
  await panel(page).getByRole('button', { name: 'Download' }).click();
  await expect.poll(started).toEqual([[expect.stringMatching(/^blob:chrome-extension:/), 'complete']]);
  await page.locator('.row').nth(1).click();
  await panel(page).getByRole('button', { name: 'Download' }).click();
  await expect
    .poll(async () => (await started())[1])
    .toEqual([expect.stringMatching(/^https:\/\/video\.twimg\.com\/.+\.mp4$/), 'complete']);
});
