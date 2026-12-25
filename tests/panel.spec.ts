import { test, expect, type Locator, type Page } from '@playwright/test';

// The panel of edit mode as somebody uses it: from a device to a pane, what a look and a
// limit do, and the same without a mouse. What fits where and what a row says is worked
// out in src/edit/panel and src/edit/looks, and tried there.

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
// Basement is the name of a room of the sample house.
const PAGE = [header('Basement', 0), pane('one', 0, 2, 12, 4), header('Other', 6), pane('two', 0, 8, 12, 4)];

const errors: string[] = [];
async function open(page: Page, items: Item[] = PAGE, width = 1440, height = 900) {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  // React says here what is wrong with the page, a button in a button for one.
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|net::/.test(m.text())) errors.push(m.text());
  });
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.evaluate(
    ([key, items]) => {
      localStorage.clear();
      const tabs = [{ id: 't', name: 'Home', items, alarmEntities: [] }];
      localStorage.setItem(key as string, JSON.stringify({ version: 5, activeTabId: 't', tabs }));
    },
    [KEY, items] as const,
  );
  await page.reload();
  await page.locator('[data-testid="edit-start"]').click();
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
}
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const saved = (page: Page): Promise<Item[]> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).tabs[0].items, KEY);
const fresh = async (page: Page, items = PAGE) =>
  (await saved(page)).filter((it) => !items.some((old) => old.id === it.id));
const add = async (page: Page) => {
  await page.locator('[data-testid="edit-add-tile"]').click();
  await expect(search(page)).toBeFocused();
};
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search your home' });
const row = (page: Page, name: string) =>
  page.locator('.panel--add .hrow').filter({ has: page.getByText(name, { exact: true }) });
const settings = (page: Page) => page.locator('[data-testid="pane-panel"]');
const tile = (page: Page, id: string) => page.locator(`[data-tile-id="${id}"]`);
const middle = async (what: Locator): Promise<[number, number]> => {
  const box = (await what.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
async function drag(page: Page, from: Locator, to: [number, number]) {
  const [x, y] = await middle(from);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 8, y + 2);
  await page.mouse.move(...to, { steps: 8 });
}
// How many of them can be seen whole, and not cut off by a list or by the screen.
const seenOf = (what: Locator) =>
  what.evaluateAll(
    (all) =>
      all.filter((el) => {
        const { left, top, bottom } = el.getBoundingClientRect();
        const root = el.getRootNode() as ShadowRoot;
        return [top + 2, bottom - 2].every((y) => el.contains(root.elementFromPoint(left + 60, y)));
      }).length,
  );
const undo = (page: Page) => page.locator('[data-testid="edit-undo"]').click();

test('a device is dropped, gets another look, and a limit', async ({ page }) => {
  await open(page);
  await add(page);
  await search(page).fill('sump');
  const under = (await tile(page, 'Other').boundingBox())!;
  await drag(page, row(page, 'Sump pump').locator('[data-row-main]'), [300, under.y + 6]);
  // The panel is out of the way, and what is held says what it becomes.
  await expect(page.locator('.panel--add')).toBeHidden();
  await expect(page.locator('.drag-chip')).toContainText('Sump pump, Alarm');
  await expect(page.locator('.drag-chip')).toContainText('New row');
  await page.mouse.up();
  await expect(page.locator('.panel--add')).toBeVisible();
  let [made] = await fresh(page);
  expect(made).toMatchObject({ type: 'AlarmTile', y: 6, props: { label: 'Sump pump' } });

  // The card under the house has it, and the way to the rest.
  await page.locator('[data-testid="open-settings"]').click();
  // The dial is one of the pit level, which stands on the same device.
  await settings(page).getByRole('button', { name: 'Dial, Pit level' }).click();
  [made] = await fresh(page);
  expect(made).toMatchObject({
    type: 'GaugeTile',
    // It has its rows to itself, so it gets the size a dial is made for.
    w: 3,
    h: 8,
    props: { entityId: 'sensor.sump_pit_level', label: 'Sump pump', min: 0, max: 20 },
  });
  expect((await saved(page)).find((it) => it.id === 'Other')!.y).toBe(14);

  const above = settings(page).getByRole('textbox', { name: 'Warn above' });
  await above.pressSequentially('14');
  // Not a limit of 1 on the way to 14.
  expect((await fresh(page))[0].props.thresholds).toBeUndefined();
  await above.press('Enter');
  expect((await fresh(page))[0].props.thresholds).toEqual({ warn: { gt: 14 } });
  await expect(settings(page).locator('.ruler__says')).toHaveText('normal now');
  // The number of now stands under the title of the group, also at the low end of the ruler.
  const title = settings(page).getByRole('heading', { name: 'Limits' });
  const reading = settings(page).locator('.ruler__now');
  const [heading, now] = [(await title.boundingBox())!, (await reading.boundingBox())!];
  expect(now.y).toBeGreaterThanOrEqual(heading.y + heading.height);

  // Each of these is one step back.
  await undo(page);
  expect((await fresh(page))[0].props.thresholds).toBeUndefined();
  // One past the end of the dial takes the end along, and Undo brings both back.
  await above.fill('24');
  await above.press('Enter');
  expect((await fresh(page))[0].props).toMatchObject({ max: 30, thresholds: { warn: { gt: 24 } } });
  await expect(settings(page).getByRole('textbox', { name: 'Highest on the scale' })).toHaveValue('30');
  await undo(page);
  expect((await fresh(page))[0].props.max).toBe(20);
  expect((await fresh(page))[0].props.thresholds).toBeUndefined();
  await undo(page);
  expect((await fresh(page))[0]).toMatchObject({ type: 'AlarmTile', w: 3, h: 4 });
  await undo(page);
  expect(await saved(page)).toEqual(PAGE);
});

test('a room becomes a section, in one step', async ({ page }) => {
  await open(page);
  await add(page);
  const at = (await tile(page, 'Other').boundingBox())!;
  await drag(page, row(page, 'Kitchen').locator('[data-row-main]'), [400, at.y + 8]);
  await expect(page.locator('.drag-chip')).toContainText(/Kitchen, \d panes/);
  await expect(page.locator('.drag-chip')).toContainText('Before Other');
  await page.mouse.up();
  const made = await fresh(page);
  expect(made[0]).toMatchObject({ type: 'HeaderTile', y: 6, props: { text: 'Kitchen' } });
  expect(made.length).toBeGreaterThan(4);
  await expect(page.locator('.sel-card')).toContainText(`Section, ${made.length - 1} panes`);
  // What was left out is in the settings of the section.
  await page.locator('[data-testid="open-settings"]').click();
  const left = settings(page).getByRole('grid', { name: 'Also in this room' });
  const before = await left.getByRole('row').count();
  await left.getByRole('row').first().hover();
  await left.getByRole('button', { name: /^Add / }).first().click();
  await expect.poll(async () => (await fresh(page)).length).toBe(made.length + 1);
  await expect(left.getByRole('row')).toHaveCount(before - 1);
  await undo(page);
  await undo(page);
  expect(await saved(page)).toEqual(PAGE);
});

test('a reading goes into a pane that can show it, which keeps its look', async ({ page }) => {
  await open(page);
  await add(page);
  await search(page).fill('basement humidity');
  await drag(
    page,
    row(page, 'Basement Humidity').locator('[data-row-main]'),
    await middle(tile(page, 'two')),
  );
  await expect(page.locator('.drag-chip')).toContainText('Use here');
  await page.mouse.up();
  const two = (await saved(page)).find((it) => it.id === 'two')!;
  expect(two).toMatchObject({ type: 'ValueTile', w: 12, h: 4 });
  expect(two.props).toMatchObject({ entityId: 'sensor.basement_humidity' });
  // The name was about the thermometer.
  expect(two.props.label).toBeUndefined();
  expect(await fresh(page)).toEqual([]);
});

test('does not say the room again in the section of the room', async ({ page }) => {
  await open(page);
  await add(page);
  await search(page).fill('basement humidity');
  const button = page.getByRole('button', { name: 'Add Basement Humidity' });
  await tile(page, 'one').click();
  await page.keyboard.press('Escape');
  await button.click();
  expect((await fresh(page))[0].props.label).toBe('Humidity');
  await tile(page, 'two').click();
  await page.keyboard.press('Escape');
  await button.click();
  const labels = (await fresh(page)).map((it) => it.props.label);
  expect(labels).toEqual(['Humidity', undefined]);
});

test('without a mouse: search, open a room, add, and on to its settings', async ({ page }) => {
  await open(page);
  await page.keyboard.press('/');
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const first = page.locator('.panel--add .hrow [data-row-main]').first();
  await expect(first).toBeFocused();
  // The cellar is the last floor.
  const room = row(page, 'Basement').locator('[data-row-main]');
  const isThere = () => room.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el);
  for (let i = 0; i < 20 && !(await isThere()); i++) await page.keyboard.press('ArrowDown');
  await expect(room).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 'Oil tank')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'Basement Smoke').locator('[data-row-main]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await fresh(page)).map((it) => it.type)).toEqual(['AlarmTile']);
  // It has a tick now, and the keyboard is still in the list.
  await expect(row(page, 'Basement Smoke')).toContainText('on this page');
  await expect(row(page, 'Basement Smoke').locator('[data-row-main]')).toBeFocused();
  // An arrow in the list does not move the pane on the page.
  const [before] = await fresh(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  expect((await fresh(page))[0]).toEqual(before);
  await page.keyboard.press('ArrowUp');
  await expect(room).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 'Oil tank')).toHaveCount(0);
  await page.keyboard.press('Home');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search(page)).toBeFocused();

  // One step back at a time, and the focus always has a place.
  await page.keyboard.press('Escape');
  await expect(page.locator('.panel')).toHaveCount(0);
  const own = page.locator(`[data-hold="${before.id}"]`);
  await expect(own).toBeFocused();
  // Enter selects, and once more goes to the settings.
  await page.keyboard.press('Enter');
  await expect(settings(page)).toBeVisible();
  await expect(own).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(settings(page).getByRole('button', { name: /^What it shows/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(settings(page)).toHaveCount(0);
  await expect(own).toBeFocused();
});

test('the gallery asks what it should show, and a look can be dragged as well', async ({ page }) => {
  await open(page);
  await add(page);
  await page.getByRole('tab', { name: 'Gallery' }).click();
  await page.getByRole('searchbox', { name: 'Search the looks' }).fill('tank');
  await page.getByRole('button', { name: 'Tank', exact: true }).click();
  const find = page.getByRole('searchbox', { name: 'Search what a tank can show' });
  await find.fill('salt');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  expect(await fresh(page)).toMatchObject([
    { type: 'TankTile', props: { entityId: 'sensor.softener_salt' } },
  ]);
  await undo(page);

  // One step back is all the looks, with the keyboard on the one somebody came from.
  await find.click();
  await page.keyboard.press('Escape');
  await expect(find).toHaveValue('');
  await page.keyboard.press('Escape');
  const tank = page.getByRole('button', { name: 'Tank', exact: true });
  await expect(tank).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(find).toBeFocused();
  await expect(find).toHaveValue('');

  // One about the whole house is ready.
  await page.getByRole('button', { name: 'All looks' }).click();
  await expect(tank).toBeFocused();
  await page.getByRole('searchbox', { name: 'Search the looks' }).fill('clock');
  await page.getByRole('button', { name: 'Clock', exact: true }).click();
  await page.getByRole('button', { name: 'Add to the page' }).click();
  expect(await fresh(page)).toMatchObject([{ type: 'ClockTile' }]);
  await undo(page);

  // Dragged, it comes with the best guess in it.
  await page.getByRole('button', { name: 'All looks' }).click();
  await page.getByRole('searchbox', { name: 'Search the looks' }).fill('dial');
  const under = (await tile(page, 'Other').boundingBox())!;
  await drag(page, page.getByRole('button', { name: 'Dial', exact: true }), [300, under.y + 6]);
  await expect(page.locator('.drag-chip')).toContainText('Dial');
  await page.mouse.up();
  const [dial] = await fresh(page);
  expect(dial).toMatchObject({ type: 'GaugeTile', y: 6 });
  expect(dial.props.entityId).toMatch(/^sensor\./);
});

const READINGS = pane('list', 0, 0, 6, 8, {
  type: 'MultiMetricTile',
  props: {
    label: 'Boiler',
    metrics: [
      { entityId: 'sensor.boiler_supply_temp', label: 'Supply' },
      { entityId: 'sensor.boiler_return_temp', label: 'Return' },
      { entityId: 'sensor.boiler_pressure', label: 'Pressure', precision: 1 },
    ],
  },
});
const metrics = async (page: Page) =>
  (await saved(page))[0].props.metrics as Array<{ entityId: string; label: string; precision?: number }>;

test('the rows of a list: another order, one more, one less, one changed', async ({ page }) => {
  await open(page, [READINGS]);
  await tile(page, 'list').click();
  const names = async () => (await metrics(page)).map((row) => row.label);
  const grip = (name: string) => settings(page).getByRole('button', { name: new RegExp(`^Move ${name},`) });
  await grip('Supply').focus();
  await page.keyboard.press('ArrowDown');
  expect(await names()).toEqual(['Return', 'Supply', 'Pressure']);
  await expect(grip('Supply')).toBeFocused();

  const top = await middle(grip('Return'));
  await drag(page, grip('Pressure'), [top[0], top[1] - 4]);
  await page.mouse.up();
  expect(await names()).toEqual(['Pressure', 'Return', 'Supply']);

  await settings(page).getByRole('button', { name: 'Add a reading' }).click();
  const chooser = page.getByRole('dialog', { name: 'Add a reading' });
  await chooser.getByRole('searchbox').fill('oil');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  // It stays open, for the next one. Pressed again the same goes out again.
  await expect.poll(async () => (await metrics(page)).length).toBe(4);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await metrics(page)).length).toBe(3);
  await page.keyboard.press('Enter');
  await chooser.getByRole('button', { name: 'Done' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(settings(page)).toBeVisible();
  expect((await metrics(page))[3].entityId).toBe('sensor.fuel_oil_level');

  await settings(page)
    .getByRole('button', { name: /^Pressure/ })
    .click();
  const fields = settings(page).locator('.frow.is-open');
  await fields.getByLabel('Name').fill('System pressure');
  await fields.getByLabel('Decimals').fill('0');
  await fields.getByLabel('Warn below').fill('12');
  await fields.getByLabel('Warn below').blur();
  expect((await metrics(page))[0]).toEqual({
    entityId: 'sensor.boiler_pressure',
    label: 'System pressure',
    precision: 0,
    thresholds: { warn: { lt: 12 } },
  });
  await fields.getByRole('button', { name: 'Take it out' }).click();
  expect(await names()).toEqual(['Return', 'Supply', expect.any(String)]);
});

test('a row without a name, and a row that is none, are no reason not to draw a list', async ({ page }) => {
  const door = { entityId: 'binary_sensor.back_door', label: 'Back' };
  const list = pane('list', 0, 0, 3, 8, {
    type: 'StatusListTile',
    props: { label: 'Doors', entries: [door] },
  });
  // From an export that somebody has edited by hand.
  const table = pane('table', 3, 0, 6, 8, {
    type: 'AreaListTile',
    props: {
      label: 'Rooms',
      rows: [null, { label: 'Den', cells: [null, { type: 'toggle', entityId: 'light.den' }] }],
    },
  });
  await open(page, [list, table]);
  await expect(tile(page, 'table')).toContainText(/den/i);
  await tile(page, 'list').click();
  await settings(page).locator('.frow__main').first().click();
  await settings(page).getByRole('textbox', { name: 'Name' }).first().fill('');
  // The name of Home Assistant, as the empty field says.
  await expect(tile(page, 'list')).toContainText(/back door/i);
  await expect(tile(page, 'list')).not.toContainText(/cannot be shown/i);
  await tile(page, 'table').click();
  await expect(settings(page)).toContainText('Den');
  await page.reload();
  await expect(tile(page, 'table')).toContainText(/den/i);
  await expect(tile(page, 'list')).toContainText(/back door/i);
});

test('what was being typed is saved, also when the next thing is a drag', async ({ page }) => {
  await open(page);
  await tile(page, 'two').click();
  await settings(page).getByLabel('Warn above').fill('30');
  // Right away: the number still waits for a moment without a key.
  const to = (await tile(page, 'Other').boundingBox())!;
  await drag(page, tile(page, 'one'), [400, to.y + to.height - 4]);
  await page.mouse.up();
  const after = await saved(page);
  expect(after.find((it) => it.id === 'two')!.props.thresholds).toEqual({ warn: { gt: 30 } });
  expect(after.find((it) => it.id === 'one')!.y).not.toBe(2);

  // The same in the row of a list.
  await open(page, [READINGS]);
  await tile(page, 'list').click();
  const row = (name: string) => settings(page).locator('.frow', { hasText: name });
  await row('Pressure').locator('.frow__main').click();
  await settings(page).getByLabel('Decimals').fill('2');
  await drag(page, row('Pressure').locator('.frow__grip'), await middle(row('Supply')));
  await page.mouse.up();
  expect(await metrics(page)).toMatchObject([{ label: 'Pressure', precision: 2 }, {}, {}]);
});

test('another device for a pane, also one Home Assistant hides', async ({ page }) => {
  await open(page);
  await tile(page, 'two').click();
  const about = settings(page).getByRole('button', { name: /^What it shows/ });
  await about.click();
  const chooser = page.getByRole('dialog', { name: 'What it shows' });
  // Only what a number can show.
  await chooser.getByRole('searchbox').fill('porch light');
  await expect(chooser).toContainText('Nothing called "porch light" fits here. Show everything');
  await chooser.getByRole('button', { name: 'Show everything' }).click();
  await expect(chooser.getByRole('searchbox')).toBeFocused();
  await expect(chooser.locator('.hrow').first()).toContainText(/porch/i);
  // The raw level of the oil tank is hidden in the sample house, and somebody knows its id.
  await chooser.getByRole('searchbox').fill('sensor.fuel_oil_tank');
  await chooser.getByRole('button', { name: /Hidden in Home Assistant/ }).click();
  await expect(chooser).toHaveCount(0);
  await expect(about).toBeFocused();
  expect((await saved(page)).find((it) => it.id === 'two')!.props.entityId).toBe('sensor.fuel_oil_tank');
});

test('the device a pane has already is no other one: everything stays', async ({ page }) => {
  // As somebody made it in an older version, and one that asks before it acts.
  const button = pane('own', 0, 0, 3, 8, {
    type: 'ButtonTile',
    props: {
      entityId: 'cover.garage_door',
      label: 'Big door',
      icon: 'mdiGate',
      buttonLabel: 'Move',
      stateLabels: { open: { text: 'Up' } },
      action: { domain: 'cover', service: 'stop_cover' },
      confirmBeforeAction: true,
    },
  });
  const number = pane('limits', 3, 0, 3, 7, {
    props: { entityId: 'sensor.outdoor_temperature', label: 'Mine', thresholds: { alarm: { lt: 40 } } },
  });
  await open(page, [button, number]);
  for (const { id } of [button, number]) {
    await page.locator(`[data-hold="${id}"]`).click();
    await settings(page)
      .getByRole('button', { name: /^What it shows/ })
      .click();
    const now = page.locator('.picker__list .hrow').first();
    await expect(now).toHaveAttribute('aria-selected', 'true');
    await now.locator('[data-row-main]').click();
    await expect(page.locator('.picker__list')).toHaveCount(0);
  }
  expect(await saved(page)).toEqual([button, number]);
  await expect(page.locator('[data-testid="edit-undo"]')).toBeDisabled();
});

test('a button that always asked says so, and can be told not to', async ({ page }) => {
  // The checkbox of an older version.
  const button = pane('door', 0, 0, 3, 8, {
    type: 'ButtonTile',
    props: { entityId: 'light.pantry', label: 'Pantry', confirmBeforeAction: true },
  });
  await open(page, [button]);
  await tile(page, 'door').click();
  await settings(page).getByRole('button', { name: 'More', exact: true }).click();
  const asks = settings(page).getByRole('combobox', { name: 'Ask before it acts' });
  const chosen = () => asks.evaluate((el: HTMLSelectElement) => el.selectedOptions[0].text);
  expect(await chosen()).toBe('Always');
  const props = async () => (await saved(page))[0].props;
  await asks.selectOption({ label: 'When it is hard to take back' });
  expect(await props()).toEqual({ entityId: 'light.pantry', label: 'Pantry' });
  await asks.selectOption({ label: 'Always' });
  // Both, so that the older version asks as well when somebody goes back to it.
  expect(await props()).toMatchObject({ ask: 'always', confirmBeforeAction: true });
  await asks.selectOption({ label: 'Never' });
  expect(await props()).toMatchObject({ ask: 'never' });
  expect(await props()).not.toHaveProperty('confirmBeforeAction');
});

test('an action that is none stays in its field, with a word about it', async ({ page }) => {
  const button = pane('door', 0, 0, 3, 8, { type: 'ButtonTile', props: { entityId: 'light.pantry' } });
  await open(page, [button]);
  await tile(page, 'door').click();
  await settings(page).getByRole('button', { name: 'More', exact: true }).click();
  const field = settings(page).getByRole('textbox', { name: 'What the button does' });
  await field.fill('toggle the garage');
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('toggle the garage');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(settings(page)).toContainText('Not saved yet. An action has a dot in it');
  expect(await saved(page)).toEqual([button]);
  await field.fill('cover.toggle');
  await page.keyboard.press('Tab');
  await expect(settings(page)).not.toContainText('Not saved yet');
  expect((await saved(page))[0].props.service).toEqual({ domain: 'cover', service: 'toggle' });
});

test('what a row says ends at one edge, with a plus after it or without', async ({ page }) => {
  await open(page);
  await add(page);
  const ends = await page.locator('.panel--add .hrow').evaluateAll((rows) =>
    rows.flatMap((row) => {
      const now = row.querySelector('.now');
      return now && !row.querySelector('[aria-level="3"]')
        ? [Math.round(now.getBoundingClientRect().right)]
        : [];
    }),
  );
  expect(ends.length).toBeGreaterThan(6);
  expect(new Set(ends).size).toBe(1);
});

test('an alarm that is given a number becomes a number, in one step', async ({ page }) => {
  const pump = pane('pump', 0, 0, 3, 4, {
    type: 'AlarmTile',
    props: { entityId: 'binary_sensor.sump_high_water', label: 'Sump pump', activeText: 'High water' },
  });
  await open(page, [pump]);
  await tile(page, 'pump').click();
  await settings(page)
    .getByRole('button', { name: /^What it shows/ })
    .click();
  const chooser = page.getByRole('dialog', { name: 'What it shows' });
  // What stands on the same pump is there at once, and says what the pane would be.
  const pit = chooser.locator('.hrow').filter({ hasText: 'pit level' });
  await expect(pit).toContainText('Number');
  await chooser.getByRole('searchbox').fill('pit');
  await expect(pit).toHaveCount(1);
  await pit.locator('[data-row-main]').click();
  const [made] = await saved(page);
  expect(made).toMatchObject({ id: 'pump', type: 'ValueTile', w: 3, h: 4 });
  expect(made.props).toEqual({ entityId: 'sensor.sump_pit_level', icon: 'mdiGauge' });
  await expect(tile(page, 'pump')).not.toContainText(/clear/i);
  await undo(page);
  expect(await saved(page)).toEqual([pump]);
});

test('no word ends edit mode, wherever the keyboard is', async ({ page }) => {
  await open(page);
  const dock = page.locator('[data-testid="edit-dock"]');
  await add(page);
  await page.keyboard.type('heating');
  await page.getByRole('button', { name: 'Clear the search' }).click();
  // The cross is gone, and the keyboard is where the next word belongs.
  await expect(search(page)).toBeFocused();
  await page.keyboard.type('boiler');
  await expect(search(page)).toHaveValue('boiler');
  await expect(row(page, 'Boiler')).toBeVisible();

  await tile(page, 'two').click();
  await page.keyboard.type('here');
  await expect(dock).toBeVisible();
  // With nothing open and nothing selected E is the way out, as it was the way in.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await page.keyboard.press('e');
  await expect(dock).toHaveCount(0);
  await page.keyboard.press('e');
  await expect(dock).toBeVisible();
});

// A phone on its side, a browser at 200%, the keyboard of a phone.
for (const [width, height] of [
  [844, 390],
  [720, 450],
  [1024, 420],
  [390, 480],
]) {
  test(`on a low screen one thing after the other can be added (${width}x${height})`, async ({ page }) => {
    await open(page, PAGE, width, height);
    await page.locator('[data-testid="edit-add-tile"]').click();
    await search(page).fill('oil');
    const list = page.locator('.panel--add .row-list');
    for (let i = 1; i <= 2; i++) {
      await list.getByRole('button', { name: /^Add / }).first().click();
      await expect.poll(async () => (await fresh(page)).length).toBe(i);
      // What was added is selected, and its card may not take the list away.
      await expect.poll(() => seenOf(list.locator('.hrow'))).toBeGreaterThanOrEqual(1);
    }
    await expect(page.locator('[data-testid="open-settings"]')).toBeVisible();
  });
}

test('a new section is on top of the house, and gets its name at once', async ({ page }) => {
  await open(page);
  await add(page);
  const at = (await tile(page, 'Other').boundingBox())!;
  await drag(page, row(page, 'New section').locator('[data-row-main]'), [300, at.y + 6]);
  await expect(page.locator('.drag-chip')).toContainText('New section');
  await page.mouse.up();
  await expect(settings(page).getByRole('textbox', { name: 'Title', exact: true })).toBeFocused();
  await page.keyboard.type('Heating');
  let [made] = await fresh(page);
  expect(made).toMatchObject({ type: 'HeaderTile', y: 6, props: { text: 'Heating' } });
  await expect(page.getByRole('button', { name: 'Heating, section, 0 panes' })).toBeVisible();

  // Twice on a title is how it is renamed everywhere.
  await settings(page).getByRole('button', { name: 'Close' }).click();
  await tile(page, made.id).dblclick({ position: { x: 40, y: 30 } });
  await page.keyboard.type('Water');
  [made] = await fresh(page);
  expect(made.props.text).toBe('Water');
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
  // Whoever looks for one finds it by any name.
  await settings(page).getByRole('button', { name: 'Close' }).click();
  await add(page);
  await search(page).fill('header');
  await expect(row(page, 'New section')).toBeVisible();
});

test('what is added out of the settings says so, and the keyboard goes to the next', async ({ page }) => {
  await open(
    page,
    [
      header('Basement', 0),
      pane('one', 0, 2, 3, 4),
      pane('boiler', 3, 2, 3, 4, { props: { entityId: 'sensor.boiler_pressure', label: 'boiler' } }),
    ],
    1366,
    768,
  );
  await tile(page, 'boiler').click();
  const rest = settings(page).getByRole('region', { name: 'Also on this device' });
  const rows = rest.getByRole('row');
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);
  const first = await rows.first().locator('.hrow__name').innerText();
  await rows
    .first()
    .getByRole('button', { name: `Add ${first}` })
    .click();
  // In its place, with a tick, while the next one waits under the keyboard.
  await expect(rows.first()).toContainText('Added');
  await expect(rows).toHaveCount(count);
  await expect(rows.nth(1).locator('.hrow__add')).toBeFocused();
  await expect(page.locator('[data-testid="canvas-says"]')).toContainText('added after boiler');
  // The panel lies over a third of this page, and both panes are beside it.
  const [made] = await fresh(page, [
    pane('Basement', 0, 0, 0, 0),
    pane('one', 0, 0, 0, 0),
    pane('boiler', 0, 0, 0, 0),
  ]);
  const edge = (await settings(page).boundingBox())!.x;
  for (const id of ['boiler', made.id]) {
    await expect
      .poll(async () => {
        const box = (await tile(page, id).boundingBox())!;
        return box.x >= 0 && box.x + box.width <= edge;
      })
      .toBe(true);
  }
  await page.keyboard.press('Enter');
  await expect(rest.getByText('Added')).toHaveCount(Math.min(2, count));
  await expect(rest.getByText('Added')).toHaveCount(0);
  expect((await saved(page)).length).toBe(5);
});

test('on a wide screen the panel stands beside the page, and stays there while something is dragged', async ({
  page,
}) => {
  await open(page, PAGE, 1920);
  await add(page);
  const panel = (await page.locator('.panel--add').boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await tile(page, 'one').boundingBox())!;
      return box.x + box.width <= panel.x;
    })
    .toBe(true);
  await drag(page, row(page, 'Kitchen').locator('[data-row-main]'), await middle(tile(page, 'one')));
  await expect(page.locator('.drag-chip')).toBeVisible();
  await expect(page.locator('.panel--add')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('everything to press is 48px for a finger, and the house has the focus and the screen', async ({
    page,
  }) => {
    await open(page, PAGE, 390, 844);
    // By what a finger hits, which can be more than what is drawn.
    const low = (selector: string) =>
      page.locator(selector).evaluateAll((els) =>
        els.flatMap((el) => {
          const box = el.getBoundingClientRect();
          const root = el.getRootNode() as ShadowRoot;
          const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
          if (box.width === 0 || x > innerWidth) return [];
          const hits = [-23.5, 23.5].map((by) => root.elementFromPoint(x, y + by));
          return hits.every((hit) => hit && el.contains(hit)) ? [] : [el.textContent || el.ariaLabel];
        }),
      );
    expect(await low('.shell__edit-toggle, .tab-bar__label, .tab-bar__tools button')).toEqual([]);
    await page.locator('[data-testid="edit-add-tile"]').tap();
    const house = page.getByRole('region', { name: 'Add to the page' });
    await expect(house).toBeFocused();
    // Nothing behind it can be reached, by a finger or by a screen reader.
    await expect(page.locator('.canvas-stage')).toHaveAttribute('inert', '');
    await row(page, 'New section').locator('.hrow__add').tap();
    await expect(page.locator('.canvas-stage')).not.toHaveAttribute('inert', '');
    await settings(page).getByRole('button', { name: 'Add', exact: true }).tap();
    await expect(house).toBeFocused();
    expect(
      await low('.panel--add .ed-chip, .panel--add .ed-tab, .sel-card .btn, .sel-card .ed-link'),
    ).toEqual([]);
    await house.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(page.locator('.canvas-stage')).not.toHaveAttribute('inert', '');
  });

  test('a plus adds, and the pane is seen above its settings', async ({ page }) => {
    await open(page, PAGE, 390, 844);
    await page.locator('[data-testid="edit-add-tile"]').tap();
    await expect(page.locator('.panel__hint')).toHaveText('Press + to put something on the page');
    await page.getByRole('button', { name: 'Add Kitchen', exact: true }).tap();
    await expect(page.locator('.sel-card')).toContainText('Kitchen');
    // It went to the end of the list, and there is a way to the top right here.
    await expect(page.locator('.sel-card__place')).toContainText('in Home');
    await page.locator('.sel-card__place').getByRole('button', { name: 'To the top' }).tap();
    await expect(page.locator('.sel-card__place')).toHaveText('At the top of Home');
    // Every target is as large as a finger.
    for (const part of ['.panel--add .hrow__add', '.panel--add .hrow__main', '.panel__head .ed-icon-btn']) {
      const box = (await page.locator(part).first().boundingBox())!;
      expect(Math.min(box.width, box.height), part).toBeGreaterThanOrEqual(48);
    }
    await page.locator('.panel__head').getByRole('button', { name: 'Close' }).tap();
    await page.locator('[data-row="two"] .list-row__main').tap();
    await page.getByRole('button', { name: 'Settings' }).tap();
    await expect(settings(page)).toBeVisible();
    const sheet = (await settings(page).boundingBox())!;
    const own = (await page.locator('[data-row="two"] .list-row__pane').boundingBox())!;
    expect(own.y).toBeGreaterThanOrEqual(48);
    expect(own.y + own.height).toBeLessThanOrEqual(sheet.y);
    // Nothing is wider than the phone.
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test('the settings of every kind of pane open, with every field in words', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, []);
  const items = await page.evaluate(async (path) => {
    const { TILE_REGISTRY } = (await import(path)) as {
      TILE_REGISTRY: Array<{
        type: string;
        defaultColSpan: number;
        defaultRowSpan: number;
        defaultProps: object;
      }>;
    };
    let y = 0;
    return TILE_REGISTRY.map(({ type, defaultColSpan: w, defaultRowSpan: h, defaultProps }) => {
      const item = { id: type, type, x: 0, y, w, h, props: JSON.parse(JSON.stringify(defaultProps)) };
      y += h;
      return item;
    });
  }, '/src/edit/tileRegistry.tsx');
  await open(page, items as Item[], 1440, 1200);
  for (const { id } of items) {
    await page.locator(`[data-hold="${id}"]`).evaluate((el: HTMLElement) => el.click());
    const more = settings(page).getByRole('button', { name: 'More', exact: true });
    if ((await more.count()) > 0) await more.click();
    // Nothing is cut off at the side, and nobody is shown a bracket.
    const wide = await settings(page)
      .locator('.panel__body')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(wide, id).toBeLessThanOrEqual(0);
    const values = await settings(page)
      .locator('input, textarea')
      .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
    expect(
      values.filter((value) => /[{[]/.test(value)),
      id,
    ).toEqual([]);
  }
  // Looking at them has changed nothing.
  expect(await saved(page)).toEqual(items);
});
