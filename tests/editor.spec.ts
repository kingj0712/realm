import { expect, test, type Page } from '@playwright/test';
import { Device, FakeRealmServer } from './fakeHa';
import { dashboard } from './realmScreen';

// Whole paths through the editor, from one part of it to the next, as a person goes them.
// Each part is tried on its own in start, canvas and panel.spec.ts.

interface Item {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
}
const KEY = 'realm:layout:overview';

const errors: string[] = [];
const listen = (page: Page) => {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|net::/.test(m.text())) errors.push(m.text());
  });
};
test.beforeEach(() => {
  errors.length = 0;
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function open(page: Page, items?: Item[]) {
  listen(page);
  await page.addInitScript(
    ([key, given]) => {
      if (sessionStorage.getItem('fresh')) return;
      sessionStorage.setItem('fresh', 'yes');
      localStorage.clear();
      if (!given) return;
      const tabs = [
        { id: 't', name: 'Home', items: given, alarmEntities: [] },
        { id: 'u', name: 'Garage', items: [], alarmEntities: [] },
      ];
      localStorage.setItem(key as string, JSON.stringify({ version: 5, activeTabId: 't', tabs }));
    },
    [KEY, items] as const,
  );
  await page.goto('/#/');
  if (items) await page.locator('[data-testid="edit-start"]').click();
}

const pane = (id: string, x: number, y: number, w: number, h: number, more: Partial<Item> = {}): Item => ({
  id,
  type: 'ValueTile',
  x,
  y,
  w,
  h,
  props: { entityId: 'sensor.outdoor_temperature', label: id },
  ...more,
});
const header = (id: string, y: number): Item =>
  pane(id, 0, y, 12, 2, { type: 'HeaderTile', props: { text: id } });

// Everything that is saved but which tab is open.
const saved = (page: Page) =>
  page.evaluate((key) => JSON.stringify(JSON.parse(localStorage.getItem(key)!).tabs), KEY);
const itemsOf = async (page: Page, tab = 0): Promise<Item[]> => JSON.parse(await saved(page))[tab].items;

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search your home' });
const settings = (page: Page) => page.locator('[data-testid="pane-panel"]');
const over = (page: Page, id: string) => page.locator(`[data-hold="${id}"]`);
const boxOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
type Box = { x: number; y: number; width: number; height: number };
const touches = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('from an empty page to a finished one, and every step back and forth again', async ({ page }) => {
  test.slow();
  await open(page);
  await page.getByRole('button', { name: 'Start empty' }).click();
  // The house is there at once, with the keyboard in it.
  await expect(search(page)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Add the first pane' })).toBeVisible();

  // What was saved after every step, to compare with on the way back.
  const states = [await saved(page)];
  const step = async (what: string, run: () => Promise<unknown>) => {
    await run();
    await expect.poll(() => saved(page), { message: what }).not.toBe(states.at(-1));
    states.push(await saved(page));
  };

  await search(page).fill('sump pump');
  await step('a device', () => page.getByRole('button', { name: 'Add Sump pump', exact: true }).click());
  const [pump] = await itemsOf(page);
  await page.locator('[data-testid="open-settings"]').click();
  await step('another look', () => settings(page).getByRole('button', { name: 'Dial, Pit level' }).click());
  await step('a limit', () => settings(page).getByLabel('Warn above').fill('14'));
  await step('a size', () => settings(page).getByRole('button', { name: 'Large', exact: true }).click());
  await step('a name', () => settings(page).getByLabel('Name', { exact: true }).fill('Pump'));
  expect((await itemsOf(page))[0]).toMatchObject({
    id: pump.id,
    type: 'GaugeTile',
    w: 6,
    h: 8,
    props: { entityId: 'sensor.sump_pit_level', label: 'Pump' },
  });

  await settings(page).getByRole('button', { name: 'Add', exact: true }).click();
  await search(page).fill('kitchen');
  await step('a room', () =>
    page.locator('.panel--add .hrow--area').getByRole('button', { name: 'Add Kitchen' }).click(),
  );
  // The header is selected and stands for its section.
  const kitchen = (await itemsOf(page)).find((it) => it.type === 'HeaderTile')!;
  await page.locator('.panel--add').getByRole('button', { name: 'Close', exact: true }).click();
  const bar = page.locator('.pane-bar');
  await step('a copy of the section', () => bar.getByRole('button', { name: 'Duplicate' }).click());
  await over(page, kitchen.id).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await step('the section under its copy', () => page.keyboard.press('ArrowDown'));
  await step('a pane gone', async () => {
    await over(page, pump.id).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
  });
  await expect(page.locator('.toast__title')).toHaveText('Deleted Pump');

  const [undo, redo] = [page.locator('[data-testid="edit-undo"]'), page.locator('[data-testid="edit-redo"]')];
  for (const state of states.slice(0, -1).reverse()) {
    await undo.click();
    await expect.poll(() => saved(page)).toBe(state);
  }
  await expect(undo).toBeDisabled();
  for (const state of states.slice(1)) {
    await redo.click();
    await expect.poll(() => saved(page)).toBe(state);
  }
  await expect(redo).toBeDisabled();

  // It is the same page after a reload, and nobody is editing.
  await page.reload();
  await expect(page.locator('.grid-tile')).toHaveCount((await itemsOf(page)).length);
  await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
  expect(await saved(page)).toBe(states.at(-1));
});

test('a dashboard made from the house is edited like any other', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Build from my home' }).click();
  await page.locator('[data-testid="start-create"]').click();
  await page.locator('.tab-bar__label', { hasText: 'Upstairs' }).click();
  await page.locator('[data-testid="edit-start"]').click();
  const at = (await page.locator('.tab-bar__label').allTextContents()).indexOf('Upstairs');
  const before = await saved(page);

  // Another look and back leaves nothing behind.
  const number = (await itemsOf(page, at)).find((it) => it.type !== 'HeaderTile')!;
  await over(page, number.id).click();
  const looks = settings(page).locator('.look-card__press');
  const own = await looks.evaluateAll((all) =>
    all.findIndex((el) => el.getAttribute('aria-pressed') === 'true'),
  );
  await looks.nth(own === 0 ? 1 : 0).click();
  await expect.poll(() => saved(page)).not.toBe(before);
  await looks.nth(own).click();
  await expect.poll(() => saved(page)).toBe(before);
});

test('a gap that is too small for what it would like gets a smaller size of it', async ({ page }) => {
  const items = [header('Tanks', 0), pane('a', 0, 2, 9, 4), header('Other', 6), pane('b', 0, 8, 12, 4)];
  await open(page, items);
  await page.locator('[data-testid="edit-add-tile"]').click();
  await search(page).fill('propane');
  const row = page
    .locator('.panel--add .hrow--device', { hasText: 'Propane tank' })
    .locator('[data-row-main]');
  const from = (await row.boundingBox())!;
  const beside = await boxOf(page, '[data-tile-id="a"]');
  await page.mouse.move(from.x + 60, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 14);
  // Over the pane there is no room for it, beside the pane there is.
  await page.mouse.move(beside.x + 300, beside.y + 50, { steps: 6 });
  await expect(page.locator('.drag-chip__words')).not.toHaveText('Small');
  await page.mouse.move(beside.x + beside.width + 170, beside.y + 50, { steps: 6 });
  await expect(page.locator('.drag-chip__words')).toHaveText('Small');
  await page.mouse.up();
  await expect
    .poll(async () => (await itemsOf(page)).find((it) => it.type === 'TankTile'))
    .toMatchObject({ x: 9, y: 2, w: 3, h: 4 });
});

test('a message covers neither the panel nor the dock, and a menu lies over it', async ({ page }) => {
  await open(page, [header('Home', 0), pane('a', 0, 2, 3, 4), pane('b', 3, 2, 3, 4)]);
  const toast = page.locator('.toast');
  await over(page, 'a').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await expect(toast).toBeVisible();
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    expect(touches(await boxOf(page, '.toast'), await boxOf(page, '.edit-dock')), `dock at ${width}`).toBe(
      false,
    );
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.locator('[data-testid="edit-add-tile"]').click();
  // The panel slides in.
  await expect
    .poll(async () => touches(await boxOf(page, '.toast'), await boxOf(page, '.panel--add')))
    .toBe(false);
  expect(touches(await boxOf(page, '.toast'), await boxOf(page, '.edit-dock'))).toBe(false);

  await page.locator('[data-testid="edit-more"]').click();
  const items = page.locator('.ed-popover .ed-item');
  await expect(items.first()).toBeVisible();
  const onTop = await items.evaluateAll((all) =>
    all.every((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const top = (el.getRootNode() as ShadowRoot).elementFromPoint(x + width / 2, y + height / 2);
      return top !== null && el.contains(top);
    }),
  );
  expect(onTop).toBe(true);
});

test('with a finger: from the settings back to the house without the keyboard of the tablet', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const page = await context.newPage();
  await open(page, [header('Home', 0), pane('a', 0, 2, 3, 4)]);
  await page.locator('[data-testid="edit-add-tile"]').tap();
  // Nobody typed yet, so nothing is typed into.
  await expect(search(page)).toBeVisible();
  await expect(search(page)).not.toBeFocused();
  await search(page).fill('softener');
  await page.getByRole('button', { name: 'Add Water softener', exact: true }).tap();
  await page.locator('[data-testid="open-settings"]').tap();
  await expect(settings(page)).toBeVisible();
  await settings(page).getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(settings(page)).toHaveCount(0);
  await expect(search(page)).not.toBeFocused();
  await expect(search(page)).toHaveValue('softener');
  await context.close();
});

test('another device changes the dashboard while the settings are open: nothing moves under the hand', async ({
  browser,
}) => {
  const server = new FakeRealmServer();
  server.storeFromElsewhere(dashboard(['Home']));
  const desk = await Device.open(browser, server);
  const wall = await Device.open(browser, server);
  await desk.expectTabs(['Home']);
  await desk.edit();
  const { page } = desk;
  await page.locator('[data-hold="home-temp"]').click();
  const name = settings(page).getByLabel('Name', { exact: true });
  await expect(name).toHaveValue('Outside');

  await desk.disconnect();
  await name.fill('Garden');
  await wall.edit();
  await wall.renameOpenTab('Theirs');
  await expect(wall.status).toHaveText('Saved');
  const before = await boxOf(page, '[data-tile-id="home-temp"]');
  await desk.reconnect();
  await expect(desk.bar).toContainText('Your changes are not saved yet');

  // No window in the middle of a word, the field keeps the keyboard, the page its place.
  await expect(desk.dialog).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.pressSequentially(' shed');
  expect(await boxOf(page, '[data-tile-id="home-temp"]')).toEqual(before);
  await expect(page.locator('[data-tile-id="home-temp"]')).toContainText('Garden shed');

  // Done is the moment to ask, and what was typed is one of the two answers.
  await desk.done();
  await expect(desk.dialog).toContainText('Home: 1 pane changed');
  await desk.dialog.getByRole('button', { name: /^Keep mine/ }).click();
  await expect(desk.dialog).toHaveCount(0);
  await wall.done();
  await expect(wall.page.locator('[data-tile-id="home-temp"]')).toContainText('Garden shed');
  expect([...desk.errors, ...wall.errors]).toEqual([]);
  await desk.close();
  await wall.close();
});

// Where the keyboard is, by its name. The page itself is "nothing": every letter is a
// shortcut there, and the next Tab starts over at the top.
const focusOn = (page: Page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body || el.tagName === 'REALM-PANEL') return 'nothing';
    const at = el as HTMLElement;
    return at.dataset.hold ?? at.getAttribute('aria-label') ?? at.textContent;
  });

test('the keyboard goes back to where it came from, and on from what is gone', async ({ page }) => {
  await open(page, [
    pane('one', 0, 0, 3, 4),
    pane('two', 3, 0, 3, 4),
    pane('gone', 6, 0, 3, 4, { props: { entityId: 'sensor.from_another_house', label: 'gone' } }),
  ]);
  const more = async (what: string) => {
    await page.locator('[data-testid="edit-more"]').focus();
    await page.keyboard.press('Enter');
    await page.locator(`[data-testid="edit-${what}"]`).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.ed-window')).toBeVisible();
  };
  for (const what of ['snapshots', 'alarms', 'remap', 'reset', 'templates']) {
    await more(what);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ed-window')).toHaveCount(0);
    expect([what, await focusOn(page)]).toEqual([what, 'More']);
  }

  // Rows that are taken out one after the other, with the same key.
  await more('alarms');
  await page.getByRole('button', { name: 'Add devices' }).press('Enter');
  for (const name of ['water', 'back door']) {
    const chooser = page.getByRole('dialog', { name: 'Add devices' });
    await chooser.getByRole('searchbox').fill(name);
    await chooser.locator('.hrow [data-row-main]').first().click();
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const watched = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).tabs[0].alarmEntities as string[], KEY);
  await expect.poll(async () => (await watched()).length).toBe(2);
  const crosses = page.getByRole('button', { name: /^Remove / });
  await crosses.first().focus();
  await page.keyboard.down('Enter');
  // Still held: one press is one row.
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await watched()).toHaveLength(1);
  await expect(crosses.first()).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await focusOn(page)).toBe('Add devices');
  await page.keyboard.press('Escape');

  await more('remap');
  const field = page.getByRole('button', { name: /^Instead of/ }).first();
  await field.press('Enter');
  await page
    .getByRole('dialog', { name: /^Instead of/ })
    .locator('.hrow [data-row-main]')
    .first()
    .click();
  await page.getByRole('button', { name: /^Take .* away$/ }).press('Enter');
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');

  await more('snapshots');
  await page.getByRole('textbox', { name: 'Name of the new snapshot' }).fill('Mine');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'More for Mine' }).press('Enter');
  await page.locator('.ed-popover').getByRole('button', { name: 'Delete' }).press('Enter');
  await page.getByRole('button', { name: 'Delete', exact: true }).press('Enter');
  await expect(page.locator('.snap-row__title', { hasText: 'Mine' })).toHaveCount(0);
  expect(await focusOn(page)).not.toBe('nothing');
  await page.keyboard.press('Escape');

  // What the dock waits for is over, and its button is gone.
  await over(page, 'one').click();
  await page.locator('[data-testid="pane-move"]').press('Enter');
  await page
    .locator('.ed-popover')
    .getByRole('button', { name: /^Swap with/ })
    .press('Enter');
  await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
  await expect.poll(() => focusOn(page)).toBe('one');
  await page.locator('[data-testid="pane-more"]').press('Enter');
  await page.locator('.ed-popover').getByRole('button', { name: 'Select more' }).press('Enter');
  await over(page, 'two').click();
  await expect(page.locator('.edit-dock__asks')).toHaveText('Press the panes to select. 2 selected');
  await page.getByRole('button', { name: 'Finish' }).press('Enter');
  await expect.poll(() => focusOn(page)).toBe('two');

  // The message goes with the button in it, and what it brought back is a tab.
  await page.getByRole('button', { name: 'Delete tab' }).press('Enter');
  // One tab is left, and that button is only there for two.
  expect(await focusOn(page)).toBe('Rename tab');
  await page.locator('.toast__action').press('Enter');
  await expect.poll(() => focusOn(page)).toBe('Home');
  await expect(page.locator('.tab-bar__label[aria-current="page"]')).toHaveText('Home');
});
