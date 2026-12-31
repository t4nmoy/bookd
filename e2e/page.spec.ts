import type { Locator, Page } from '@playwright/test';
import { LIBRARY_NAME, expect, test } from './fixtures';
import { newTag, panel, rowOf, rowsInPlace, suggest, synced, syncEverything } from './helpers';

const rows = (page: Page) => page.locator('.row');
const box = (page: Page) => page.getByRole('searchbox', { name: 'Search your bookmarks' });
const side = (page: Page) => page.locator('.side');
const tagLine = (page: Page, name: string) => page.locator('.sidebar__tag').filter({ hasText: name });

async function chooseTheme(page: Page, name: string) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeFocused();
}

// 1 is a color that nobody sees on the part under it.
async function contrast(part: Locator, property: 'border-left-color' | 'background-color', under: Locator): Promise<number> {
  const read = async (at: Locator, name: string) =>
    (await at.evaluate((e, name) => getComputedStyle(e).getPropertyValue(name), name)).match(/[\d.]+/g)!.map(Number);
  const below = await read(under, 'background-color');
  const [r, g, b, alpha = 1] = await read(part, property);
  const over = [r, g, b].map((n, at) => n! * alpha + below[at]! * (1 - alpha));
  const [dark, light] = [over, below]
    .map((color) => color.slice(0, 3).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)))
    .map(([r, g, b]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!)
    .sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

test('the theme menu changes the colors of the page, and the choice stays', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  const DARK = 'rgb(21, 27, 24)';
  const LIGHT = 'rgb(251, 252, 251)';
  const body = page.locator('body');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(body).toHaveCSS('background-color', LIGHT);
  await chooseTheme(page, 'Dark');
  await expect(body).toHaveCSS('background-color', DARK);
  await page.reload();
  await synced(page, 3);
  await expect(body).toHaveCSS('background-color', DARK);

  await page.emulateMedia({ colorScheme: 'dark' });
  await chooseTheme(page, 'Light');
  await expect(body).toHaveCSS('background-color', LIGHT);
  await chooseTheme(page, 'System');
  await expect(body).toHaveCSS('background-color', DARK);
});

test('the "Search in" menu stays open for a second choice, and one click in the search box ends it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  const field = (await box(page).boundingBox())!;
  await page.getByRole('button', { name: 'Search in' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Words in the post' }).click();
  // Right on the box of the line.
  const meaning = page.getByRole('menuitemcheckbox', { name: 'Similar meaning' });
  await meaning.click({ position: { x: 18, y: 16 } });
  await expect(meaning).toHaveAttribute('aria-checked', 'false');
  await expect(meaning.locator('input')).not.toBeChecked();
  await page.mouse.click(field.x + 60, field.y + field.height / 2);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(box(page)).toBeFocused();
  await page.keyboard.type('rate');
  await expect(box(page)).toHaveValue('rate');
  await expect(page.getByRole('button', { name: 'Search in (some are off)' })).toBeVisible();
});

test('a line of a menu and a field of a dialog have the pointing hand, and one that takes no click has the arrow', async ({
  fakeX,
  openDashboard,
}) => {
  fakeX.setPosts(3, ['photo']);
  const page = await openDashboard();
  await synced(page, 3);
  const hand = (part: Locator) => expect(part).toHaveCSS('cursor', 'pointer');
  const arrow = (part: Locator) => expect(part).toHaveCSS('cursor', 'default');
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');

  await page.getByRole('button', { name: 'Search in' }).click();
  const way = (name: string) => page.getByRole('menuitemcheckbox', { name });
  await hand(way('Similar meaning'));
  await way('Words in the post').click();
  await way('Text in pictures').click();
  await arrow(way('Similar meaning'));
  await page.keyboard.press('Escape');

  await tagLine(page, 'Bread').hover();
  await page.getByRole('button', { name: 'Manage the tag Bread' }).click();
  const merge = page.getByRole('menuitem', { name: 'Merge into another tag' });
  await hand(merge);
  await merge.click();
  await hand(page.getByRole('combobox', { name: 'Merge into' }));
  await page.keyboard.press('Escape');

  await side(page)
    .getByRole('button', { name: /^Media/ })
    .click();
  await page.getByRole('button', { name: 'Download all' }).click();
  const kinds = page.getByRole('dialog').locator('.dialog__check');
  for (const part of [kinds.first(), kinds.first().locator('input')]) await hand(part);
  for (const part of [kinds.last(), kinds.last().locator('input')]) await arrow(part);
});

test('a collapsed sidebar stays collapsed, and a drag opens it for the drop', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await page.setViewportSize({ width: 1440, height: 900 });
  await synced(page, 4);
  await newTag(page, 'Bread');
  const width = async () => (await side(page).boundingBox())!.width;
  expect(await width()).toBe(240);
  await page.keyboard.press('[');
  await expect.poll(width).toBe(56);
  await page.reload();
  await expect(rowOf(page, 0)).toBeVisible();
  expect(await width()).toBe(56);

  await rowOf(page, 0).hover();
  await page.mouse.down();
  const strip = (await side(page).boundingBox())!;
  await page.mouse.move(strip.x + 28, strip.y + 300, { steps: 6 });
  await expect(tagLine(page, 'Bread')).toBeVisible();
  // The open sidebar lies over the list: the list keeps its place.
  await expect.poll(width).toBe(240);
  await tagLine(page, 'Bread').hover();
  await tagLine(page, 'Bread').hover();
  await expect(tagLine(page, 'Bread')).toHaveAttribute('data-drop', /.*/);
  await page.mouse.up();
  await expect.poll(width).toBe(56);
  await expect(rowOf(page, 0).locator('.tag')).toHaveText('Bread');
});

test('nothing is cut off or past the edge of the window at any width', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  await newTag(page, 'A tag with a rather long name that has no place on one line');
  await rowOf(page, 0).getByRole('button', { name: 'Tag this bookmark' }).click();
  await page.getByRole('option').first().click();
  await page.keyboard.press('Escape');
  await rowOf(page, 0).locator('.row__open').click();
  await expect(panel(page)).toBeVisible();

  const past = () =>
    page.evaluate(() => {
      const seen = [
        ...document.querySelectorAll<HTMLElement>(
          '.side, .main, .panel, .side button, .main button, .panel button, .panel a, .row, .find, .listhead',
        ),
      ];
      const wrong = seen.filter((part) => {
        const place = part.getBoundingClientRect();
        return place.width > 0 && (place.left < -1 || place.right > innerWidth + 1);
      });
      if (document.documentElement.scrollWidth > innerWidth) wrong.push(document.documentElement);
      return wrong.map((part) => part.className || part.tagName);
    });
  // With this sidebar on the page, and at rest.
  const shape = async (name: string) => {
    await expect(side(page)).toHaveAttribute('data-shape', name);
    await side(page).evaluate((part) => Promise.all(part.getAnimations().map((animation) => animation.finished)));
  };
  for (const width of [2560, 1440, 1000, 860, 600]) {
    const [first, other] = width >= 1000 ? ['full', 'strip'] : ['strip', 'over'];
    await page.setViewportSize({ width, height: 800 });
    await shape(first);
    expect(await past(), `${width} px`).toEqual([]);
    await page.keyboard.press('[');
    await shape(other);
    expect(await past(), `${width} px, the other sidebar`).toEqual([]);
    await page.keyboard.press('[');
    await shape(first);
  }
  // One column: the post is in the place of the list until "Back".
  await expect(page.locator('.list')).toBeHidden();
  await panel(page).getByRole('button', { name: 'Back' }).click();
  await expect(rowOf(page, 0)).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test('the post closes with ✕ beside the list, and with "Back" in the place of the list', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  const [close, back] = ['Close the post', 'Back'].map((name) => panel(page).getByRole('button', { name }));
  await rowOf(page, 3).locator('.row__open').click();
  await expect(close!).toBeVisible();
  await expect(back!).toBeHidden();
  const list = await page.locator('.main').boundingBox();
  await close!.click();
  await expect(page.getByText('Choose a bookmark to read it here.')).toBeVisible();
  await expect(page.locator('.row--open')).toHaveCount(0);
  await expect(rowOf(page, 3).locator('.row__open')).toBeFocused();
  expect(await page.locator('.main').boundingBox()).toEqual(list);

  await page.keyboard.press('Enter');
  await expect(close!).toBeVisible();
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(back!).toBeVisible();
  await expect(close!).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(rowOf(page, 3)).toBeVisible();
});

test('a click on another list shows that list with no open post, also where the post is in its place', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12);
  const page = await openDashboard();
  await synced(page, 12);
  const goTo = (list: string) => page.getByRole('navigation').getByRole('button', { name: list }).click();
  await rowOf(page, 3).locator('.row__open').click();
  await expect(panel(page)).toContainText('Made-up post 3 about');
  await goTo('Untagged');
  await expect(page.getByText('Choose a bookmark to read it here.')).toBeVisible();
  await expect(rowOf(page, 3)).toBeVisible();
  await expect(page.locator('.row--open')).toHaveCount(0);

  await page.setViewportSize({ width: 600, height: 800 });
  await rowOf(page, 3).locator('.row__open').click();
  await expect(page.locator('.list')).toBeHidden();
  await goTo('All bookmarks');
  await expect(rowOf(page, 0)).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test('the hint of a button comes under it, and goes with the mouse or with a click', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await rowOf(page, 1).locator('.row__open').click();
  const hint = page.locator('.tip');
  const [remove, close] = ['Remove from library', 'Close the post'].map((name) => panel(page).getByRole('button', { name }));
  await remove!.hover();
  await expect(hint).toHaveText('Remove from library');
  await close!.hover();
  await expect(hint).toHaveText('Close the post');
  const [button, text] = [(await close!.boundingBox())!, (await hint.boundingBox())!];
  expect(text.y).toBeGreaterThanOrEqual(button.y + button.height);
  await box(page).hover();
  await expect(hint).toHaveCount(0);
  await close!.hover();
  await expect(hint).toHaveCount(1);
  await close!.click();
  await expect(panel(page)).toHaveCount(0);
  await expect(hint).toHaveCount(0);
});

test('a post on a card has the space of a row in it, the same space above and below it and a gap to the next, and the pictures of a row start at one line', async ({
  fakeX,
  openDashboard,
}) => {
  fakeX.setPosts(12, ['two-photos']);
  const page = await openDashboard();
  await synced(page, 12);
  await suggest(page, 'dashboard density', 12);
  const top = async (part: string) => (await rowOf(page, 0).locator(part).boundingBox())!.y;
  expect(await top('.thumb')).toBe(await top('.avatar'));
  const spaceIn = (part: Locator) => part.evaluate((box) => getComputedStyle(box).padding);
  const inRow = await spaceIn(rowOf(page, 0));

  await page.getByRole('button', { name: /^Suggested tags/ }).click();
  await expect(page.locator('.proposal__sample')).toHaveCount(2);
  expect(await spaceIn(page.locator('.proposal__sample').first())).toBe(inRow);
  const [above, below, between] = await page.locator('.proposal').evaluate((card) => {
    const words = (selector: string, n = 0) => {
      const range = document.createRange();
      range.selectNodeContents(card.querySelectorAll(selector)[n]!);
      return range.getBoundingClientRect();
    };
    const [post, next] = Array.from(card.querySelectorAll('.proposal__sample'), (box) => box.getBoundingClientRect());
    return [post!.top - words('.proposal__name span').bottom, words('.proposal__which', 1).top - post!.bottom, next!.top - post!.bottom];
  });
  expect(Math.abs(above - below)).toBeLessThan(2);
  expect(between).toBeGreaterThan(1);
});

test('a wide window gives its room to the list and the post, not to an empty border', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  await rowOf(page, 0).locator('.row__open').click();
  await expect(panel(page)).toBeVisible();
  const widthOf = async (part: string) => (await page.locator(part).boundingBox())!.width;
  let before = 0;
  for (const width of [1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 });
    const [list, post, column] = [await widthOf('.main'), await widthOf('.panel'), await widthOf('.panel__column')];
    expect(list, `the list at ${width} px`).toBeGreaterThan(before);
    expect(list, `the list at ${width} px`).toBeLessThan(post);
    expect(column / post, `the post at ${width} px`).toBeGreaterThan(0.55);
    before = list;
  }
});

test('the list starts at the same place with the same line in every view, also an empty one', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  await rowsInPlace(page);
  const top = (list = '.list') =>
    page.locator(list).evaluate((element) => `${element.getBoundingClientRect().y} ${getComputedStyle(element).borderTop}`);
  await page.setViewportSize({ width: 1920, height: 900 });
  const all = await top();
  await page.locator('.sidebar__label', { hasText: 'With notes' }).click();
  expect(await top('.list__empty')).toBe(all);
  await page.locator('.sidebar__label', { hasText: 'Untagged' }).click();
  await expect(page.getByRole('button', { name: 'Suggest tags' })).toBeVisible();
  expect(await top()).toBe(all);
  // A narrow list has no room for the buttons beside the title: they go under it, and the title stays in its place.
  const title = async () => (await page.locator('.listhead__name').boundingBox())!;
  await page.setViewportSize({ width: 1000, height: 900 });
  const { y, height } = await title();
  expect((await page.getByRole('button', { name: 'Suggest tags' }).boundingBox())!.y).toBeGreaterThanOrEqual(y + height);
  await page.locator('.sidebar__label', { hasText: 'All bookmarks' }).click();
  await expect(page.getByRole('button', { name: 'Suggest tags' })).toHaveCount(0);
  expect((await title()).y).toBe(y);
});

test('the search box has the same place and width in every view, and the title has one size', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  const inEveryWindow = async () => {
    const places: Record<number, unknown> = {};
    for (const width of [2560, 1440, 1000, 690, 500]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('.app')).toHaveAttribute('data-sidebar', width < 1000 ? 'strip' : 'open');
      const title = await page.locator('.listhead__title').evaluate((title) => getComputedStyle(title).fontSize);
      places[width] = { box: await page.locator('.find').boundingBox(), title };
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    return places;
  };
  const beside = await inEveryWindow();
  await page.locator('.sidebar__label', { hasText: 'Media' }).click();
  await expect(page.locator('.tile').first()).toBeVisible();
  expect(await inEveryWindow()).toEqual(beside);
});

test('the picture of a row ends where its text ends, between a least and a most height', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6, ['link', 'photo', 'article']);
  const page = await openDashboard();
  await synced(page, 6);
  const measured = () =>
    page.locator('.row:has(.thumb)').evaluateAll((all) =>
      all.map((row) => {
        const part = (query: string) => row.querySelector(query)!.getBoundingClientRect();
        const end = [...row.querySelectorAll('.row__open, .row__foot')].at(-1)!.getBoundingClientRect().bottom;
        return {
          text: Math.round(end - part('.row__main').top),
          picture: Math.round(part('.thumb').height),
          width: part('.thumb').width,
          row: Math.round(row.getBoundingClientRect().height),
        };
      }),
    );
  const seen = new Set<string>();
  // A found bookmark also shows the place of the match: its text is higher than the picture gets.
  for (const [window, query, width, least, most] of [
    [690, '', 64, 64, 94],
    [1280, '', 72, 64, 94],
    [1720, '', 108, 76, 116],
    [2560, '', 148, 84, 116],
    [1280, 'description', 72, 64, 94],
  ] as const) {
    await page.setViewportSize({ width: window, height: 900 });
    await box(page).fill(query);
    await expect(page.locator('.row__why')).toHaveCount(query === '' ? 0 : 1);
    await expect.poll(async () => (await measured())[0]?.width).toBe(width);
    for (const { text, picture, row } of await measured()) {
      expect(picture).toBe(Math.min(Math.max(text, least), most));
      expect(row).toBe(Math.max(text, least) + 20);
      seen.add(text < least ? 'short' : text > most ? 'high' : 'between');
    }
  }
  expect([...seen].sort()).toEqual(['between', 'high', 'short']);
});

test('the list leaves room for a scrollbar, and the parts over it end in the same line', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  await expect(page.locator('.thumb').first()).toBeVisible();
  const toEdge = (part: string) =>
    page.evaluate((query) => {
      const list = document.querySelector('.list')!.getBoundingClientRect();
      return Math.round(list.right - document.querySelector(query)!.getBoundingClientRect().right);
    }, part);
  // A scrollbar over the page is 16 px wide under the pointer.
  expect(await toEdge('.row')).toBe(16);
  expect(await toEdge('.thumb')).toBe(24);
  expect(await toEdge('.find')).toBe(24);
  expect(await toEdge('.row__quick')).toBe(24);
  // The text of the last button ends in the line of the dates, not its box.
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.locator('.sidebar__label', { hasText: 'Untagged' }).click();
  await expect(page.getByRole('button', { name: 'Suggest tags' })).toBeVisible();
  expect(await toEdge('.listhead__tools button:last-child')).toBe(13);
  await page.locator('.sidebar__label', { hasText: 'Media' }).click();
  await expect(page.locator('.tile').first()).toBeVisible();
  expect(await toEdge('.listhead__actions button')).toBe(13);
});

test('the page stops at 2,560 px and is in the middle of a wider window', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  const place = async (part: string) => {
    const { x, width } = (await page.locator(part).boundingBox())!;
    return [Math.round(x), Math.round(width)];
  };
  await page.setViewportSize({ width: 2560, height: 1000 });
  expect(await place('.app')).toEqual([0, 2560]);
  const [, list] = await place('.main');
  await page.setViewportSize({ width: 3440, height: 1000 });
  expect(await place('.app')).toEqual([440, 2560]);
  expect(await place('.main')).toEqual([440 + 288, list]);
});

test('a drag of a border changes the width of a part up to its limit, and the page keeps it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos', 'article', 'link']);
  const page = await openDashboard();
  await synced(page, 12);
  const widthOf = async (part: string) => Math.round((await page.locator(part).boundingBox())!.width);
  const widths = async () => [await widthOf('.side'), await widthOf('.main'), await widthOf('.panel')];
  const drag = async (name: string, by: number) => {
    const place = (await page.getByRole('separator', { name }).boundingBox())!;
    await page.mouse.move(place.x + 4, 400);
    await page.mouse.down();
    await page.mouse.move(place.x + 4 + by, 400, { steps: 8 });
    await page.mouse.up();
  };
  await page.setViewportSize({ width: 1640, height: 900 });
  expect(await widths()).toEqual([240, 560, 840]);
  await drag('Width of the list', 140);
  expect(await widths()).toEqual([240, 700, 700]);
  await drag('Width of the sidebar', 60);
  expect(await widthOf('.side')).toBe(300);

  // The proportions stay in a window of another size, and after a reload.
  await page.setViewportSize({ width: 2300, height: 900 });
  expect(await widths()).toEqual([300, 1000, 1000]);
  await page.reload();
  await expect(rowOf(page, 0)).toBeVisible();
  expect(await widths()).toEqual([300, 1000, 1000]);

  await page.setViewportSize({ width: 1640, height: 900 });
  await drag('Width of the sidebar', 900);
  await drag('Width of the list', 900);
  expect(await widths()).toEqual([360, 768, 512]);
  // The smallest window with an open sidebar: nothing leaves the page.
  await page.setViewportSize({ width: 1000, height: 900 });
  expect(await widths()).toEqual([240, 360, 400]);
  await page.setViewportSize({ width: 1640, height: 900 });
  await drag('Width of the sidebar', -900);
  await drag('Width of the list', -900);
  expect(await widths()).toEqual([200, 360, 1080]);

  await page.getByRole('separator', { name: 'Width of the sidebar' }).dblclick();
  await page.getByRole('separator', { name: 'Width of the list' }).dblclick();
  expect(await widths()).toEqual([240, 560, 840]);
});

test('"Undo" takes the last change of tags back, by the button and by the keys', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  await rowsInPlace(page);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  await rowOf(page, 0).dragTo(tagLine(page, 'Bread'));
  await expect(rowOf(page, 0).locator('.tag')).toHaveText('Bread');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rowOf(page, 0).locator('.tag')).toHaveCount(0);

  await rowOf(page, 1).dragTo(tagLine(page, 'Bread'));
  await tagLine(page, 'Bread')
    .getByRole('button', { name: /^Bread/ })
    .click();
  await rowOf(page, 1).dragTo(tagLine(page, 'Pasta'));
  await expect(rows(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rowOf(page, 1).locator('.tag')).toHaveText('Bread');
  await expect(tagLine(page, 'Pasta').locator('.sidebar__count')).toHaveText('0');
});

test('the keys go through the list, tag a post and search', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(40);
  const page = await openDashboard();
  await synced(page, 40);
  await newTag(page, 'Bread');
  const place = () => page.locator('.row--open').evaluate((row) => row.closest('[data-bookmark]')!.getAttribute('data-bookmark'));
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowDown');
  // The open row is on the screen: the list went along.
  await expect(page.locator('.row--open')).toBeInViewport();
  const far = await place();
  await page.keyboard.press('k');
  await expect.poll(place).not.toBe(far);
  await page.keyboard.press('t');
  await page.getByRole('option', { name: 'Bread' }).click();
  await page.keyboard.press('Escape');
  await expect(panel(page).locator('.tag')).toHaveText('Bread');

  await page.keyboard.press('/');
  await expect(box(page)).toBeFocused();
  // A key that is a shortcut is a letter in the search box.
  await page.keyboard.type('sourdough jot');
  await expect(box(page)).toHaveValue('sourdough jot');
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Slash');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the list asks X for the small file of a picture, and says nothing about who asks', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3, ['two-photos', 'video']);
  const page = await openDashboard();
  await synced(page, 3);
  const picture = rowOf(page, 0).getByRole('img', { name: '2 pictures' }).locator('img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // The reader of the text in pictures asks for the size "medium".
  const ofPosts = fakeX.mediaRequests.filter((request) => !request.address.includes('/profile_images/') && request.size !== 'medium');
  expect(ofPosts.length).toBeGreaterThan(0);
  expect(ofPosts.map((request) => request.size)).toEqual(ofPosts.map(() => '360x360'));
  expect(fakeX.mediaRequests.flatMap((request) => request.told)).toEqual([]);
  // The film itself comes with the open post only.
  expect(fakeX.mediaRequests.filter((request) => request.address.startsWith('video.twimg.com/'))).toEqual([]);
});

test('with many tags only the tags scroll, and the lists and "New tag" stay', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const write = open.result.transaction('tags', 'readwrite');
          for (let n = 10; n < 60; n++) write.objectStore('tags').put({ id: `many-${n}`, name: `Tag ${n}`, color: n % 8 });
          write.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    LIBRARY_NAME,
  );
  await page.reload();
  const last = page.getByRole('button', { name: 'Tag 59 0', exact: true });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  const all = page.getByRole('button', { name: 'All bookmarks 3', exact: true });
  await expect(all).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByRole('button', { name: 'New tag', exact: true })).toBeInViewport({ ratio: 0.95 });
  // The lines of the tags are as wide as those of the lists, with room for the scrollbar beside them.
  const right = async (line: Locator) => line.evaluate((element) => element.getBoundingClientRect().right);
  expect(await right(last)).toBe(await right(all));

  // A window with no room for a list of tags: the whole sidebar scrolls, and the tags do not disappear.
  await page.setViewportSize({ width: 1200, height: 260 });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.95 });
});

test('the parts of the sidebar start in one line and end in one line', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await newTag(page, 'Bread');
  const edges = (parts: string[], edge: 'left' | 'right') =>
    page.evaluate(([parts, edge]) => parts.map((part) => Math.round(document.querySelector(part)!.getBoundingClientRect()[edge])), [
      parts,
      edge,
    ] as const);
  await expect.poll(() => page.locator('.side__logo').evaluate((logo: HTMLImageElement) => logo.naturalWidth)).toBeGreaterThan(0);
  expect(new Set(await edges(['.side__logo', '.sidebar__item > .lucide', '.sidebar__heading h2', '.syncline__icon'], 'left')).size).toBe(1);
  expect(await page.locator('.side__account').evaluate((name) => name.scrollWidth - name.clientWidth)).toBe(0);
  expect(
    new Set(
      await edges(['.side__head strong', '.side__account', '.sidebar__label', '.sidebar__tag .sidebar__label', '.syncline__text'], 'left'),
    ).size,
  ).toBe(1);
  const icons = ['.side__head .button--icon .lucide', '.sidebar__heading .lucide', '.syncline .button--icon:last-of-type .lucide'];
  expect(new Set(await edges([...icons, '.sidebar__count', '.sidebar__tag .sidebar__count'], 'right')).size).toBe(1);
});

test('the text that a search found starts in line with the post', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3, ['link']);
  const page = await openDashboard();
  await synced(page, 3);
  await box(page).fill('card title');
  await expect(page.locator('.row__found').first()).toBeVisible();
  const lefts = await rowOf(page, 0).evaluate((row) =>
    ['.row__name', '.row__text', '.row__found'].map((part) => {
      const letters = document.createRange();
      letters.selectNodeContents(row.querySelector(part)!);
      return Math.round(letters.getBoundingClientRect().left);
    }),
  );
  expect(new Set(lefts).size).toBe(1);
});

test('a narrow list shows its whole title', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12);
  const page = await openDashboard();
  await synced(page, 12);
  await page.getByText('Made-up post 0 about sourdough bread').click();
  await page.setViewportSize({ width: 690, height: 800 });
  const cut = (name: string) => page.getByRole('heading', { name }).evaluate((title) => title.scrollWidth - title.clientWidth);
  await expect.poll(() => cut('All bookmarks')).toBe(0);

  fakeX.setPosts(6);
  await page.setViewportSize({ width: 1000, height: 800 });
  await syncEverything(page);
  await page.getByRole('button', { name: /^No longer on X/ }).click();
  for (const width of [1000, 690]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole('button', { name: 'Remove all' })).toBeVisible();
    await expect.poll(() => cut('No longer on X')).toBe(0);
  }
});

test('a narrow window leaves room for names, buttons and messages', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12, ['two-photos']);
  const page = await openDashboard();
  await synced(page, 12);
  await suggest(page, 'dashboard density', 12);
  await rowOf(page, 0).click();
  await page.setViewportSize({ width: 690, height: 800 });
  const edge = (part: Locator, side: 'left' | 'right') =>
    part.evaluate((element, side) => Math.round(element.getBoundingClientRect()[side]), side);

  await expect
    .poll(() =>
      rowOf(page, 0)
        .locator('.row__name')
        .evaluate((name) => name.clientWidth),
    )
    .toBeGreaterThan(100);
  const icons = page.locator('.panel__tools .lucide').filter({ visible: true });
  const note = page.getByRole('textbox', { name: 'Your note' });
  expect([await edge(icons.first(), 'left'), await edge(icons.last(), 'right')]).toEqual([
    await edge(note, 'left'),
    await edge(note, 'right'),
  ]);

  await page.getByRole('button', { name: /^Suggested tags/ }).click();
  const card = page.locator('.proposal');
  expect(await card.locator('.proposal__name span').evaluate((name) => name.scrollWidth - name.clientWidth)).toBe(0);
  const inside = (await edge(card, 'right')) - 12;
  expect(await edge(card.getByRole('button', { name: /^Drop/ }), 'right')).toBeLessThanOrEqual(inside);

  await card.getByRole('button', { name: 'Show all 12' }).click();
  await rowOf(page, 1).hover();
  await rowOf(page, 1)
    .getByRole('button', { name: /Take out/ })
    .click();
  const message = page.locator('.undo__text');
  await expect(message).toHaveText('Taken out of "dashboard density"');
  expect(await message.evaluate((text) => [text.scrollWidth - text.clientWidth, text.scrollHeight - text.clientHeight])).toEqual([0, 0]);
});

test('the note follows its text up to ten lines and then scrolls, and a drag of its corner changes nothing', async ({
  fakeX,
  openDashboard,
}) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await rowOf(page, 0).click();
  const note = page.getByRole('textbox', { name: 'Your note' });
  const size = async () => (await note.boundingBox())!;
  const empty = await size();
  await page.mouse.move(empty.x + empty.width - 4, empty.y + empty.height - 4);
  await page.mouse.down();
  await page.mouse.move(empty.x + empty.width - 4, empty.y + empty.height + 150, { steps: 5 });
  await page.mouse.up();
  expect(await size()).toEqual(empty);

  await note.fill(Array(8).fill('One line of the note').join('\n'));
  expect((await size()).height).toBeGreaterThan(empty.height + 60);
  await note.fill(Array(60).fill('One line of the note').join('\n'));
  for (const [height, most] of [
    [1600, 240],
    [900, 240],
    [500, 200],
  ] as const) {
    await page.setViewportSize({ width: 1440, height });
    expect((await size()).height).toBe(most);
  }
  await note.hover();
  await page.mouse.wheel(0, -5000);
  await expect.poll(() => note.evaluate((field) => field.scrollTop)).toBe(0);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => note.evaluate((field) => field.scrollTop)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await note.fill('');
  expect(await size()).toEqual(empty);
});

test('the fields for the name of a tag have the look of the note', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await rowOf(page, 0).click();
  const look = (part: Locator, names: string[]) =>
    part.evaluate(
      (element, names) => [
        getComputedStyle(element, '::placeholder').color,
        ...names.map((name) => getComputedStyle(element).getPropertyValue(name)),
      ],
      names,
    );
  const FIELD = ['border-color', 'box-shadow', 'outline-style', 'background-color'];
  const note = page.getByRole('textbox', { name: 'Your note' });
  await note.focus();
  await page.waitForTimeout(250);
  const noteField = await look(note, FIELD);
  await page.getByRole('button', { name: 'New tag', exact: true }).click();
  const name = page.getByRole('textbox', { name: 'Name of the new tag' });
  await expect(name).toBeFocused();
  await expect.poll(() => look(name, FIELD)).toEqual(noteField);
  await page.keyboard.press('Escape');
  await panel(page).getByRole('button', { name: 'Tag', exact: true }).click();
  const find = page.getByRole('combobox', { name: 'Find or create a tag' });
  await expect(find).toBeFocused();
  await expect.poll(() => look(find, FIELD)).toEqual(noteField);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`a plain button shows its edge in the ${colorScheme} theme`, async ({ fakeX, openDashboard }) => {
    fakeX.setPosts(12);
    const page = await openDashboard();
    await synced(page, 12);
    await suggest(page, 'dashboard density', 12);
    await page.emulateMedia({ colorScheme });
    await page.getByRole('button', { name: /^Suggested tags/ }).click();
    const drop = page.getByRole('button', { name: /^Drop/ });
    await expect.poll(() => contrast(drop, 'border-left-color', page.locator('.proposal'))).toBeGreaterThan(1.9);
    await page.getByRole('button', { name: 'Accept all' }).click();
    const cancel = page.getByRole('button', { name: 'Cancel' });
    await expect.poll(() => contrast(cancel, 'border-left-color', page.locator('.dialog'))).toBeGreaterThan(1.9);
  });

  test(`a post on a card shows that the mouse is on it and that it is open in the ${colorScheme} theme`, async ({
    fakeX,
    openDashboard,
  }) => {
    fakeX.setPosts(12);
    const page = await openDashboard();
    await synced(page, 12);
    await suggest(page, 'dashboard density', 12);
    await page.emulateMedia({ colorScheme });
    await page.getByRole('button', { name: /^Suggested tags/ }).click();
    const [first, last] = [page.locator('.proposal__sample').first(), page.locator('.proposal__sample').last()];
    const fill = (sample: Locator) => contrast(sample, 'background-color', page.locator('.proposal'));
    await expect.poll(() => fill(first)).toBe(1);
    await first.hover();
    await expect.poll(() => fill(first)).toBeGreaterThan(1.09);
    await first.click();
    await expect.poll(() => fill(first)).toBeGreaterThan(1.2);
    await last.hover();
    await expect.poll(() => fill(last)).toBeGreaterThan(1.09);
    expect(await fill(first)).toBeGreaterThan(1.2);
    await panel(page).getByRole('button', { name: 'Close the post' }).click();
    await expect.poll(() => fill(first)).toBe(1);
  });
}
