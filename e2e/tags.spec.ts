import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { makeOldLibrary, newTag, panel, rowsInPlace, syncEverything, synced } from './helpers';

const nav = (page: Page) => page.getByRole('navigation');
const rows = (page: Page) => page.locator('.row');
const rowOf = (page: Page, n: number) => rows(page).filter({ hasText: `Made-up post ${n} about` });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const box = (page: Page) => page.getByRole('searchbox', { name: 'Search your bookmarks' });

// The line of a list or of a tag in the sidebar, by its exact name.
const line = (page: Page, name: string) =>
  nav(page)
    .locator('.sidebar__item')
    .filter({ has: page.locator('.sidebar__label').getByText(name, { exact: true }) });
const countOf = (page: Page, name: string) => line(page, name).locator('.sidebar__count');

async function tag(page: Page, n: number, name: string) {
  await rowOf(page, n).getByRole('button', { name: 'Tag this bookmark' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(rowOf(page, n).locator('.tag').getByText(name, { exact: true })).toBeVisible();
}

async function manage(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `Manage the tag ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test('a new tag takes a bookmark, and its list is searched by itself', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12);
  const page = await openDashboard();
  const refused: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') refused.push(message.text());
  });
  page.on('pageerror', (error) => refused.push(String(error)));
  await synced(page, 12);
  await expect(countOf(page, 'Untagged')).toHaveText('12');

  await newTag(page, 'Bread');
  // The focus is back on the button that opened the dialog.
  await expect(page.getByRole('button', { name: 'New tag', exact: true })).toBeFocused();
  await tag(page, 0, 'Bread');
  await expect(countOf(page, 'Bread')).toHaveText('1');
  await expect(countOf(page, 'Untagged')).toHaveText('11');

  await line(page, 'Bread').click();
  await expect(title(page)).toHaveText('Bread');
  await expect(page.getByText('1 bookmark', { exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Made-up post 0 about sourdough bread');

  // Post 1 has the word, and it is not in this list.
  await box(page).fill('postgres');
  await expect(page.getByText(/^No bookmark (matches this search|has these words)\.$/)).toBeVisible();
  await line(page, 'All bookmarks').click();
  await expect(rows(page).first()).toContainText('postgres');
  await box(page).fill('');

  await line(page, 'Untagged').click();
  await expect(page.getByText('11 bookmarks', { exact: true })).toBeVisible();
  await expect(rowOf(page, 0)).toHaveCount(0);
  // The menus and the dialogs come from a library: the page must not refuse a part of it.
  expect(refused.filter((text) => /Content Security Policy|Refused to/i.test(text))).toEqual([]);
});

test('"Move to" and a drag take a bookmark from one tag to another', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(8);
  const page = await openDashboard();
  await synced(page, 8);
  await rowsInPlace(page);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  await tag(page, 0, 'Bread');
  await tag(page, 1, 'Bread');

  await line(page, 'Bread').click();
  await expect(rows(page)).toHaveCount(2);
  await rowOf(page, 0).getByRole('button', { name: 'Move to' }).click();
  await page.getByRole('option', { name: 'Pasta', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(countOf(page, 'Bread')).toHaveText('1');
  await expect(countOf(page, 'Pasta')).toHaveText('1');

  await rowOf(page, 1).dragTo(line(page, 'Pasta'));
  await expect(countOf(page, 'Pasta')).toHaveText('2');
  await expect(countOf(page, 'Bread')).toHaveText('0');
  await expect(page.getByText('No bookmark has this tag yet.', { exact: false })).toBeVisible();

  // In a list that is not the list of a tag, a drop only adds the tag.
  await line(page, 'Pasta').click();
  await expect(rows(page)).toHaveCount(2);
  await line(page, 'All bookmarks').click();
  await rowOf(page, 1).dragTo(line(page, 'Bread'));
  await expect(countOf(page, 'Bread')).toHaveText('1');
  await expect(countOf(page, 'Pasta')).toHaveText('2');
  await expect(rowOf(page, 1).locator('.tag')).toHaveText(['Bread', 'Pasta']);
});

test('a drag shows a small sign that leaves the tag under the pointer free', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  await rowsInPlace(page);
  await newTag(page, 'Bread');
  await page.evaluate(() => {
    const signs: unknown[] = [];
    Object.assign(window, { signs });
    DataTransfer.prototype.setDragImage = (picture, x, y) => {
      const { left, top } = picture.getBoundingClientRect();
      const sign = picture.firstElementChild!.getBoundingClientRect();
      signs.push({ text: picture.textContent, width: sign.width, right: sign.left - left - x, below: sign.top - top - y });
    };
  });
  const lastSign = () => page.evaluate(() => (window as unknown as { signs: { text: string; width: number; right: number; below: number }[] }).signs.at(-1)!);

  await rowOf(page, 0).dragTo(line(page, 'Bread'));
  await expect(countOf(page, 'Bread')).toHaveText('1');
  const { text, width, right, below } = await lastSign();
  expect(text).toBe('1 bookmark');
  expect(width).toBeLessThan(140);
  // A line of the sidebar is 32 px high, and the pointer is on its middle.
  expect(Math.min(right, below)).toBeGreaterThanOrEqual(16);

  await rowOf(page, 1).click({ modifiers: ['ControlOrMeta'] });
  await rowOf(page, 2).click({ modifiers: ['ControlOrMeta'] });
  await rowOf(page, 1).dragTo(line(page, 'Bread'));
  await expect(countOf(page, 'Bread')).toHaveText('3');
  expect((await lastSign()).text).toBe('2 bookmarks');
  await expect(page.locator('.dragged')).toHaveCount(0);
});

test('"Move to" works in "All bookmarks" for a bookmark with one tag, and the tag menu stays in its place', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  const row = rowOf(page, 1);
  const move = row.getByRole('button', { name: 'Move to' });
  await expect(move).toHaveCount(0);

  await row.getByRole('button', { name: 'Tag this bookmark' }).click();
  const menu = page.getByRole('dialog');
  const toggle = (name: string) => page.getByRole('option', { name, exact: true }).click();
  const place = async () => {
    const { x, y } = (await menu.boundingBox())!;
    return { x: Math.round(x), y: Math.round(y) };
  };
  await expect(menu).toBeVisible();
  const before = await place();
  await toggle('Bread');
  await expect(row.locator('.tag')).toHaveText(['Bread']);
  expect(await place()).toEqual(before);
  await toggle('Pasta');
  await expect(row.locator('.tag')).toHaveText(['Bread', 'Pasta']);
  expect(await place()).toEqual(before);
  await toggle('Pasta');
  await expect(row.locator('.tag')).toHaveText(['Bread']);
  await page.keyboard.press('Escape');

  await row.hover();
  await move.click();
  await page.getByRole('option', { name: 'Pasta', exact: true }).click();
  await expect(row.locator('.tag')).toHaveText(['Pasta']);
  await expect(countOf(page, 'Bread')).toHaveText('0');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row.locator('.tag')).toHaveText(['Bread']);

  await row.locator('.row__open').click();
  await panel(page).getByRole('button', { name: 'Move to' }).click();
  await page.getByRole('option', { name: 'Pasta', exact: true }).click();
  await expect(row.locator('.tag')).toHaveText(['Pasta']);
});

test('a row of "Untagged" stays while its tag menu is open, and the next row gets the focus after it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  await line(page, 'Untagged').click();
  await expect(rows(page)).toHaveCount(6);
  const after = rowOf(page, 2).locator('xpath=ancestor::div[@data-bookmark]/following-sibling::div[1]');
  const next = await after.getAttribute('data-bookmark');

  await rowOf(page, 2).getByRole('button', { name: 'Tag this bookmark' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('option', { name: 'Bread', exact: true }).click();
  // The head counts the untagged bookmarks: the tag is saved, and the row is still here for a second tag.
  await expect(page.locator('.listhead__count')).toHaveText('5');
  await expect(rowOf(page, 2).locator('.tag')).toHaveText(['Bread']);
  await page.getByRole('option', { name: 'Pasta', exact: true }).click();
  await expect(rowOf(page, 2).locator('.tag')).toHaveText(['Bread', 'Pasta']);

  await page.keyboard.press('Escape');
  await expect(rowOf(page, 2)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(5);
  await expect(page.locator(`.list__item[data-bookmark="${next}"] .row__open`)).toBeFocused();
  await expect(countOf(page, 'Pasta')).toHaveText('1');
});

test('a press on the tag button of a row that goes on to a tag of the menu and lets go there adds the tag', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  await rowsInPlace(page);
  await newTag(page, 'Bread');
  const middle = async (part: Locator) => {
    const box = (await part.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.mouse.move(...(await middle(rowOf(page, 1).getByRole('button', { name: 'Tag this bookmark' }))));
  await page.mouse.down();
  const bread = page.getByRole('option', { name: 'Bread', exact: true });
  await expect(bread).toBeVisible();
  // A release right after the press is part of the click that opened the menu. So the pointer waits, as a person does.
  await page.waitForTimeout(400);
  await page.mouse.move(...(await middle(bread)), { steps: 8 });
  await page.mouse.up();
  await expect(rowOf(page, 1).locator('.tag')).toHaveText(['Bread']);
  // While the menu is open, the rest of the page is hidden from queries by role.
  await page.keyboard.press('Escape');
  await expect(countOf(page, 'Bread')).toHaveText('1');
});

test('a click on a tag ends the name of a new one, and still opens the tag', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  await page.getByRole('button', { name: 'New tag', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name of the new tag' }).fill('Apples');
  // As long as a person presses. The new line is above "Bread", and the field goes away.
  await line(page, 'Bread').click({ delay: 150 });
  await expect(title(page)).toHaveText('Bread');
  await expect(page.locator('.sidebar__tag .sidebar__label')).toHaveText(['Apples', 'Bread', 'Pasta']);
  await expect(page.getByRole('textbox', { name: 'Name of the new tag' })).toHaveCount(0);
});

test('the tag menu finds a tag and makes one with the keys alone', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(4);
  const page = await openDashboard();
  await synced(page, 4);
  for (const name of ['Bread', 'Business', 'Pasta']) await newTag(page, name);
  await rowOf(page, 1).getByRole('button', { name: 'Tag this bookmark' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Find or create a tag' })).toBeFocused();
  await page.keyboard.type('bus');
  await expect(page.getByRole('option')).toHaveText(['Business', 'Create "bus"']);
  await page.keyboard.press('Enter');
  await expect(rowOf(page, 1).locator('.tag')).toHaveText(['Business']);
  await expect(page.getByRole('option')).toHaveText(['Bread', 'Business', 'Pasta']);
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect(rowOf(page, 1).locator('.tag')).toHaveText(['Business', 'Pricing']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(rowOf(page, 1).getByRole('button', { name: 'Tag this bookmark' })).toBeFocused();
  await expect(countOf(page, 'Pricing')).toHaveText('1');
});

test('a key right after "Escape" does not open the tag menu again', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  await newTag(page, 'Bread');
  await rowOf(page, 0).locator('.row__open').click();
  const escapeAnd = async (key: string) => {
    await page.keyboard.press('t');
    await expect(page.getByRole('combobox')).toBeFocused();
    // Both keys at once: the menu takes a moment to close.
    await Promise.all([page.keyboard.press('Escape'), page.keyboard.press(key)]);
    await expect(page.locator('.tagmenu')).toHaveCount(0);
  };
  await escapeAnd('x');
  await escapeAnd('/');
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');
});

test('the field of a tag menu that opens upwards stays in its place while the list gets shorter', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(20);
  const page = await openDashboard();
  await synced(page, 20);
  for (const name of ['Bread', 'Business', 'Pasta']) await newTag(page, name);
  await rowsInPlace(page);
  const last = rows(page).nth(await rows(page).evaluateAll((all) => all.filter((row) => row.getBoundingClientRect().bottom < innerHeight).length - 1));
  await last.hover();
  await last.getByRole('button', { name: 'Tag this bookmark' }).click();
  const field = page.getByRole('combobox', { name: 'Find or create a tag' });
  await expect(field).toBeFocused();
  await page.waitForTimeout(250);
  const top = async () => Math.round((await field.boundingBox())!.y);
  const before = await top();
  expect(before).toBeLessThan((await last.boundingBox())!.y);
  await page.keyboard.type('bus');
  await expect(page.getByRole('option')).toHaveCount(2);
  // The menu goes to its new place a frame after its list gets shorter.
  await page.waitForTimeout(150);
  expect(await top()).toBe(before);
});

test('the bar tags and removes the selected bookmarks', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setPosts(8);
  const page = await openDashboard();
  await synced(page, 8);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(8);
  await newTag(page, 'Bread');

  await rowOf(page, 0).getByRole('checkbox').click();
  await rowOf(page, 2).click({ modifiers: ['Shift'] });
  await expect(page.getByText('3 selected')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Add tag' }).click();
  await page.getByRole('option', { name: 'Bread', exact: true }).click();
  await expect(countOf(page, 'Bread')).toHaveText('3');
  await expect(countOf(page, 'Untagged')).toHaveText('5');

  await page.getByRole('button', { name: 'Remove from library' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Remove 3 bookmarks from your library?');
  await expect(question).toContainText('A post that is still bookmarked on X comes back at a later sync, as a new bookmark.');
  await question.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('5 bookmarks', { exact: true })).toBeVisible();
  await expect(page.locator('.selbar')).toHaveCount(0);
  await expect(countOf(page, 'Bread')).toHaveText('0');
  await expect(rowOf(page, 1)).toHaveCount(0);
  await expect.poll(async () => (await vectorIds()).length).toBe(5);
});

test('the bar of a selection is one line on a laptop, its actions stay together, and its ends stand in the lines of the list', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(12);
  const page = await openDashboard();
  await synced(page, 12);
  await newTag(page, 'Bread');
  const bar = page.locator('.selbar');
  const selectAll = async () => {
    await rows(page).first().getByRole('checkbox').click();
    await bar.getByRole('button', { name: 'Select all' }).click();
    await expect(bar.getByText('12 selected')).toBeVisible();
  };
  await selectAll();
  await bar.getByRole('button', { name: 'Add tag' }).click();
  await page.getByRole('option', { name: 'Bread', exact: true }).click();
  await page.keyboard.press('Escape');
  await line(page, 'Bread').click();
  await expect(title(page)).toHaveText('Bread');
  await selectAll();
  const heights = (parts: Locator) =>
    parts.evaluateAll((parts) => new Set(parts.map((part) => part.getBoundingClientRect()).map(({ y, height }) => Math.round(y + height / 2))).size);
  const actions = bar.getByRole('button', { name: /^(Add tag|Remove tag|Move to|Remove from library)$/ });
  await expect(actions).toHaveCount(4);
  for (const width of [900, 690, 400]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await heights(actions)).toBe(1);
  }
  for (const width of [2560, 1440, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await heights(bar.locator('button, .selbar__count'))).toBe(1);
    const ends = await page.evaluate(() => {
      const box = (part: string) => document.querySelector(part)!.getBoundingClientRect();
      const [first, last] = [box('.selbar button:first-of-type .lucide'), box('.selbar .button--remove .lucide')];
      return [first.left - box('.listhead__title').left, last.right - box('.find').right];
    });
    expect(ends).toEqual([0, 0]);
  }
  await page.mouse.move(0, 0);
  await bar.getByRole('button', { name: 'Move to' }).hover();
  await expect(page.locator('.tip')).toHaveText('Move to another tag');
});

test('the profile picture of a row turns into a checkbox, and the rows stay in their places', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(8);
  const page = await openDashboard();
  await synced(page, 8);
  const face = (n: number) => rowOf(page, n).locator('.avatar');
  const check = (n: number) => rowOf(page, n).getByRole('checkbox');
  const opacity = (n: number) => check(n).evaluate((box) => getComputedStyle(box).opacity);
  const places = () => page.locator('.row').evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top));
  await rowsInPlace(page);
  const before = await places();

  await rowOf(page, 0).hover();
  await expect(face(0)).toBeHidden();
  expect(await opacity(0)).toBe('1');
  await expect(face(1)).toBeVisible();
  expect(await opacity(1)).toBe('0');

  // A click on the edge of the picture is a click on the checkbox.
  const corner = (await face(0).boundingBox())!;
  await page.mouse.click(corner.x + 3, corner.y + 16);
  await expect(check(0)).toBeChecked();
  await expect(panel(page)).toHaveCount(0);
  await expect(face(1)).toBeHidden();
  expect(await opacity(1)).toBe('1');
  expect(await places()).toEqual(before);

  // The tag button of one row would tag this row only.
  await rowOf(page, 1).hover();
  await expect(rowOf(page, 1).getByRole('button', { name: 'Tag this bookmark' })).toHaveCount(0);

  await rowOf(page, 3).click();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByText('1 selected')).toBeVisible();
  await page.keyboard.press('x');
  await expect(page.getByText('2 selected')).toBeVisible();
  await rowOf(page, 5).click({ modifiers: ['Shift'] });
  await expect(page.getByText('4 selected')).toBeVisible();
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');

  await page.keyboard.press('Escape');
  await expect(page.locator('.selbar')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect(face(1)).toBeVisible();
});

test('rename, merge and delete keep the bookmarks', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await newTag(page, 'Bread');
  await newTag(page, 'Pasta');
  await tag(page, 0, 'Bread');
  await tag(page, 1, 'Pasta');

  await manage(page, 'Bread', 'Rename');
  const name = page.getByRole('textbox', { name: 'New name of the tag Bread' });
  await expect(name).toHaveValue('Bread');
  await expect(name).toBeFocused();
  await name.fill('pasta');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Another tag has this name. To join the two tags, use "Merge into another tag".');
  await name.fill('Sourdough');
  await page.keyboard.press('Enter');
  await expect(countOf(page, 'Sourdough')).toHaveText('1');
  await expect(line(page, 'Bread')).toHaveCount(0);
  await expect(rowOf(page, 0).locator('.tag')).toHaveText('Sourdough');
  // The focus is back on the button of the menu that opened the dialog.
  await expect(page.getByRole('button', { name: 'Manage the tag Sourdough' })).toBeFocused();

  await manage(page, 'Sourdough', 'Merge into another tag');
  await page.getByRole('combobox', { name: 'Merge into' }).click();
  await page.getByRole('option', { name: 'Pasta' }).click();
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(line(page, 'Sourdough')).toHaveCount(0);
  await expect(countOf(page, 'Pasta')).toHaveText('2');
  await expect(rowOf(page, 0).locator('.tag')).toHaveText('Pasta');

  await manage(page, 'Pasta', 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Delete the tag "Pasta"?');
  await expect(question).toContainText('2 bookmarks have this tag. They stay in your library.');
  await question.getByRole('button', { name: 'Delete tag' }).click();
  await expect(nav(page).locator('.sidebar__tag')).toHaveCount(0);
  await expect(countOf(page, 'Untagged')).toHaveText('6');
  await expect(countOf(page, 'All bookmarks')).toHaveText('6');
});

test('the tag to merge into is found by typing, and its menu closes without the dialog', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 3);
  for (const name of ['Bread', 'Pasta', 'Rice']) await newTag(page, name);
  await tag(page, 0, 'Bread');
  await manage(page, 'Bread', 'Merge into another tag');
  const dialog = page.getByRole('dialog', { name: 'Merge "Bread"' });
  const field = dialog.getByRole('combobox', { name: 'Merge into' });
  const find = page.getByRole('combobox', { name: 'Find a tag' });
  const merge = dialog.getByRole('button', { name: 'Merge' });
  await expect(field).toBeFocused();
  await expect(field).toHaveText('Choose a tag');
  await expect(merge).toBeDisabled();

  const box = (await field.boundingBox())!;
  await field.click();
  await expect(find).toBeFocused();
  await expect.poll(async () => Math.round((await page.locator('.tagmenu').boundingBox())!.width)).toBe(Math.round(box.width));
  await page.keyboard.press('Escape');
  await expect(find).toHaveCount(0);
  await expect(field).toBeFocused();
  // On the dialog, and beside it.
  for (const [x, y] of [[box.x, box.y - 40], [5, 5]] as const) {
    await field.click();
    await expect(find).toBeFocused();
    await page.mouse.click(x, y);
    await expect(find).toHaveCount(0);
    await expect(dialog).toBeVisible();
  }

  await field.click();
  await expect(find).toBeFocused();
  await page.keyboard.type('ri');
  await page.keyboard.press('Enter');
  await expect(field).toHaveText('Rice');
  const ribbon = (await field.locator('.ribbon').boundingBox())!;
  const arrow = (await field.locator('.lucide').boundingBox())!;
  expect(Math.abs(ribbon.x - box.x - (box.x + box.width - arrow.x - arrow.width))).toBeLessThanOrEqual(4);
  expect(Math.abs(arrow.y + arrow.height / 2 - box.y - box.height / 2)).toBeLessThanOrEqual(1);
  await merge.click();
  await expect(line(page, 'Bread')).toHaveCount(0);
  await expect(countOf(page, 'Rice')).toHaveText('1');
  await expect(countOf(page, 'Pasta')).toHaveText('0');
});

test.describe('with a screen reader', () => {
  test.use({ screenReader: true });

  test('a tag menu and the dialogs of a tag hide the page behind them', async ({ fakeX, openDashboard }) => {
    fakeX.setPosts(3);
    const page = await openDashboard();
    // Chrome shows a hidden part again when the focus is still in it, and says so.
    const shownAgain: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Blocked aria-hidden')) shownAgain.push(message.text());
    });
    await synced(page, 3);
    await rowsInPlace(page);
    for (const name of ['Rye bread', 'Pasta']) await newTag(page, name);

    const find = page.getByRole('combobox', { name: /^Find/ });
    const openAndClose = async (button: Locator) => {
      await button.click();
      await expect(find).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(find).toHaveCount(0);
    };
    const more = page.getByRole('button', { name: 'Manage the tag Rye bread' });
    await rowOf(page, 0).hover();
    await openAndClose(rowOf(page, 0).getByRole('button', { name: 'Tag this bookmark' }));
    for (const item of ['Split into short tags', 'Delete', 'Merge into another tag']) {
      await more.click();
      await page.locator('.menu').evaluate((menu) => Promise.all(menu.getAnimations().map(({ finished }) => finished)));
      await page.getByRole('menuitem', { name: item }).click();
      await expect(page.locator('.dialog :focus')).toBeVisible();
      if (item.startsWith('Merge')) await openAndClose(page.getByRole('combobox', { name: 'Merge into' }));
      await page.keyboard.press('Escape');
      await expect(more).toBeFocused();
    }
    expect(shownAgain).toEqual([]);
  });
});

test('a note and the tags stay after a full sync and after the page loads again', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await newTag(page, 'Bread');
  await tag(page, 1, 'Bread');
  await rowOf(page, 1).locator('.row__open').click();
  await panel(page).getByRole('textbox', { name: 'Your note' }).fill('Read this again.');
  await rowOf(page, 2).locator('.row__open').click();

  const before = fakeX.ownBookmarks().length;
  await syncEverything(page);
  // One page with the posts, the empty page after it, and the same request once more to be sure of the end.
  await expect.poll(() => fakeX.ownBookmarks().length, { timeout: 30_000 }).toBeGreaterThanOrEqual(before + 3);
  await synced(page, 6);
  await page.reload();
  await synced(page, 6);

  await expect(rowOf(page, 1).locator('.tag')).toHaveText('Bread');
  await expect(countOf(page, 'Bread')).toHaveText('1');
  await rowOf(page, 1).locator('.row__open').click();
  await expect(panel(page).getByRole('textbox', { name: 'Your note' })).toHaveValue('Read this again.');
  await expect(panel(page).getByRole('button', { name: 'Remove the tag Bread' })).toBeVisible();
});

test('"With notes" lists the bookmarks with their notes, and an open post stays when its note goes', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await line(page, 'With notes').click();
  await expect(page.locator('.main')).toContainText('No bookmark has a note yet.');
  await line(page, 'All bookmarks').click();
  const note = panel(page).getByRole('textbox', { name: 'Your note' });
  for (const n of [4, 2]) {
    await rowOf(page, n).locator('.row__open').click();
    await expect(panel(page)).toContainText(`Made-up post ${n} about`);
    await note.fill(`My note on ${n}`);
  }
  await expect(countOf(page, 'With notes')).toHaveText('2');

  await line(page, 'With notes').click();
  await expect(title(page)).toHaveText('With notes');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('Made-up post 2 about');
  await expect(rows(page).locator('.row__found')).toHaveText(['My note on 2', 'My note on 4']);
  await box(page).fill('post 4');
  await expect(rows(page)).toHaveCount(1);
  await box(page).fill('');

  await rowOf(page, 2).locator('.row__open').click();
  await note.fill('');
  await expect(rows(page)).toHaveCount(1);
  await expect(countOf(page, 'With notes')).toHaveText('1');
  await expect(note).toBeFocused();
  await note.fill('Again');
  await expect(rows(page).locator('.row__found')).toHaveText(['Again', 'My note on 4']);
  await line(page, 'All bookmarks').click();
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).locator('.row__found')).toHaveCount(0);
});

test('a search finds a bookmark by its note, also after a change of the note', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await rowOf(page, 3).locator('.row__open').click();
  const note = panel(page).getByRole('textbox', { name: 'Your note' });
  await note.fill('Use this for the pricing page.');
  const why = rowOf(page, 3).locator('.row__why');

  await box(page).fill('pricing pa');
  await expect(why.locator('.row__reason')).toHaveText('Your note');
  await expect(why.locator('.row__found')).toHaveText('Use this for the pricing page.');
  await expect(why.locator('mark')).toHaveText(['pricing', 'page']);

  const long = `${'many words '.repeat(907)}then zebra.`;
  await note.fill(long);
  await expect(why.filter({ hasText: 'Your note' })).toHaveCount(0);
  await box(page).fill('zebra');
  await expect(why).toContainText('then zebra.');
  await page.reload();
  await synced(page, 6);
  await box(page).fill('zebra');
  await expect(why).toContainText('then zebra.');
});

test('a removed bookmark comes back at the next sync as a new one', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setPosts(6);
  const page = await openDashboard();
  await synced(page, 6);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(6);
  await newTag(page, 'Bread');
  await tag(page, 0, 'Bread');
  await rowOf(page, 0).locator('.row__open').click();
  await panel(page).getByRole('textbox', { name: 'Your note' }).fill('mine');

  await panel(page).getByRole('button', { name: 'Remove from library' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('While the post is bookmarked on X, a later sync brings it back as a new bookmark.');
  await question.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(rowOf(page, 0)).toHaveCount(0);
  await expect(countOf(page, 'All bookmarks')).toHaveText('5');
  await expect(countOf(page, 'Bread')).toHaveText('0');
  await expect.poll(async () => (await vectorIds()).length).toBe(5);

  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await expect(rowOf(page, 0)).toBeVisible({ timeout: 30_000 });
  await expect(countOf(page, 'All bookmarks')).toHaveText('6');
  await expect(countOf(page, 'Bread')).toHaveText('0');
  await expect(rowOf(page, 0).locator('.tag')).toHaveCount(0);
  await rowOf(page, 0).locator('.row__open').click();
  await expect(panel(page).getByRole('textbox', { name: 'Your note' })).toHaveValue('');
  // The model reads it again.
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(6);
});

test('a library that an older version made keeps its bookmarks and takes tags', async ({ fakeX, openDashboard, context, vectorIds }) => {
  await makeOldLibrary(context, 2);
  fakeX.setPosts(3);
  const page = await openDashboard();
  await synced(page, 4);
  const old = rows(page).filter({ hasText: 'A made-up post that an older version saved' });
  await expect(old).toBeVisible();
  await expect.poll(async () => (await vectorIds()).sort(), { timeout: 30_000 }).toHaveLength(4);
  expect(await vectorIds()).toContain('777');

  await newTag(page, 'Bread');
  await old.getByRole('button', { name: 'Tag this bookmark' }).click();
  await page.getByRole('option', { name: 'Bread', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(old.locator('.tag')).toHaveText('Bread');
  await expect(countOf(page, 'Untagged')).toHaveText('3');
  await old.locator('.row__open').click();
  await expect(panel(page).getByRole('textbox', { name: 'Your note' })).toHaveValue('A note from before.');
  await box(page).fill('older version');
  await expect(rows(page).first()).toContainText('A made-up post that an older version saved');
  await box(page).fill('note from before');
  await expect(old.locator('.row__found')).toHaveText('A note from before.');
});
