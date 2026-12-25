// The panel as a guest in Home Assistant's own page: how it gets there, how it
// fits, and whether live entities, their history and their controls really work.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dashboard } from '../tests/realmScreen';
import { HA_URL, USERS } from './config';
import { expect, test } from './device';
import { recordPast, recordedNumbers, setState, stateOf, store } from './homeAssistant';

const HOUR = 3_600_000;

interface TileSpec {
  id: string;
  type: string;
  size: [number, number, number, number];
  props: Record<string, unknown>;
}
const oneTab = (tiles: TileSpec[]) => ({
  version: 5,
  tabs: [
    {
      id: 'house',
      name: 'House',
      items: tiles.map(({ id, type, props, size: [x, y, w, h] }) => ({ id, type, x, y, w, h, props })),
      alarmEntities: [],
    },
  ],
});

test('signing in, Realm in the sidebar, and the bundle under the hash of its content', async ({
  browser,
}) => {
  await store(dashboard(['Home']));
  const context = await browser.newContext({ baseURL: HA_URL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('input[name="username"]').fill(USERS.admin.username);
  await page.locator('input[name="password"]').fill(USERS.admin.password);
  await page.getByRole('button', { name: /log in/i }).click();

  const bundle = page.waitForResponse((response) => response.url().includes('/realm_static/realm.js'));
  await page.locator('#sidebar-panel-realm').click();
  const response = await bundle;
  const content = await readFile('custom_components/realm/frontend/realm.js');
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 12);
  expect(response.url()).toBe(`${HA_URL}/realm_static/realm.js?v=${hash}`);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('max-age');
  expect((await response.body()).equals(content)).toBe(true);
  await expect(page.locator('.tab-bar__label')).toHaveText(['Home']);
  await expect(page).toHaveURL(`${HA_URL}/realm`);
  await context.close();
});

test('history is what Home Assistant recorded', async ({ open }) => {
  const sensor = 'sensor.outside_temperature';
  // A day with a warm afternoon. Off the hour, so no two rows share a time.
  const now = Date.now();
  await recordPast(
    sensor,
    Array.from({ length: 150 }, (_, i) => {
      const at = now - 25 * HOUR + i * 10 * 60_000;
      return { at, state: (14 + 7 * Math.sin((i / 144) * 2 * Math.PI)).toFixed(1) };
    }),
  );
  await store(
    oneTab([
      { id: 'value', type: 'ValueTile', size: [0, 0, 3, 8], props: { entityId: sensor, label: 'Outside' } },
      { id: 'plot', type: 'PlotTile', size: [3, 0, 6, 8], props: { entityId: sensor, label: 'Trend' } },
      { id: 'bars', type: 'HistoryBarsTile', size: [9, 0, 3, 8], props: { entityId: sensor, label: 'Bars' } },
      {
        id: 'power',
        type: 'ValueTile',
        size: [0, 8, 6, 8],
        props: { entityId: 'sensor.power_consumption', label: 'Power' },
      },
    ]),
  );
  const desk = await open({ path: null });
  const asked: string[] = [];
  desk.page.on('response', (response) => {
    if (response.url().includes('/api/history/')) asked.push(`${response.status()} ${response.url()}`);
  });
  await desk.page.goto('/realm');

  const recorded = await recordedNumbers(sensor, 24 * HOUR);
  const [high, low] = [Math.max(...recorded), Math.min(...recorded)];
  const value = desk.tile('value');
  await expect(value).toContainText(`H ${high.toFixed(1)} L ${low.toFixed(1)}`);
  const unit = (await stateOf(sensor)).attributes.unit_of_measurement as string;
  await expect(value).toContainText(unit);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter((line) => !line.startsWith('200'))).toEqual([]);

  // A line, not a dot or a flat stretch.
  const steps = await value
    .locator('svg path')
    .evaluateAll((paths) => Math.max(...paths.map((path) => path.getAttribute('d')!.split(/[LC]/).length)));
  expect(steps).toBeGreaterThan(20);
  await expect(desk.tile('plot').locator('canvas, svg').first()).toBeVisible();

  // And it goes on: a new reading arrives by itself and counts at once.
  await setState(sensor, '31.7');
  await expect(value).toContainText('31.7');
  await expect(value).toContainText(`H 31.7 L ${low.toFixed(1)}`);
  await setState('sensor.power_consumption', '450');
  await setState('sensor.power_consumption', '310');
  await expect(desk.tile('power')).toContainText('310');
  await desk.page.waitForTimeout(1500);
  await desk.shot('10-history');

  await value.click();
  await expect(desk.page.locator('.tile-modal')).toBeVisible();
  await desk.page.waitForTimeout(1500);
  await desk.shot('11-history-detail');
});

test('a light and a cover do what a pane says, and the pane shows what they did', async ({ open }) => {
  await store(
    oneTab([
      {
        id: 'toggle',
        type: 'ToggleTile',
        size: [0, 0, 3, 4],
        props: { entityId: 'light.bed_light', label: 'Bed light' },
      },
      {
        id: 'slider',
        type: 'SliderTile',
        size: [3, 0, 3, 4],
        props: { entityId: 'light.ceiling_lights', label: 'Ceiling' },
      },
      {
        id: 'blinds',
        type: 'BlindsTile',
        size: [6, 0, 3, 8],
        props: { entityId: 'cover.living_room_window', label: 'Window' },
      },
      {
        id: 'bed',
        type: 'StatusTile',
        size: [0, 4, 3, 8],
        props: { entityId: 'light.bed_light', label: 'Bed' },
      },
    ]),
  );
  const desk = await open();
  const wall = await open();
  const light = async () => (await stateOf('light.bed_light')).state;
  const before = await light();
  const other = before === 'on' ? 'off' : 'on';
  await expect(desk.tile('toggle')).toContainText(new RegExp(before, 'i'));
  // The lamp switches. The rest of the pane opens its details.
  await desk.tile('toggle').locator('.lamp').click();
  await expect.poll(light).toBe(other);
  await expect(desk.tile('toggle')).toContainText(new RegExp(other, 'i'));
  await expect(desk.tile('bed')).toContainText(new RegExp(other, 'i'));
  await expect(wall.tile('toggle')).toContainText(new RegExp(other, 'i'));

  // The demo cover takes a second for every ten percent, so the pane has to
  // follow it all the way.
  const position = async () => (await stateOf('cover.living_room_window')).attributes.current_position;
  const from = (await position()) as number;
  expect(from).toBeGreaterThan(30);
  await desk.tile('blinds').getByRole('button', { name: /close/i }).click();
  await expect.poll(position, { timeout: 30_000 }).toBeLessThan(from);
  await desk.shot('12-controls');
  await expect.poll(position, { timeout: 30_000 }).toBe(0);
  await expect(desk.tile('blinds').locator('.hero-word')).toHaveText('Closed');
  await expect(wall.tile('blinds').locator('.hero-word')).toHaveText('Closed');
  await desk.tile('blinds').getByRole('button', { name: /open/i }).click();
  await expect.poll(position, { timeout: 30_000 }).toBe(100);
  await expect(desk.tile('blinds').locator('.hero-word')).toHaveText('Open');
});

test('it fills Home Assistant’s frame, scrolls, and keeps its toolbar in sight', async ({ open }) => {
  await store(dashboard(['Home']));
  const desk = await open();
  const { page } = desk;
  await desk.expectTabs(['Home']);
  const page100 = () =>
    page.evaluate(() => {
      const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
      return { tooTall: scrollHeight - clientHeight, tooWide: scrollWidth - clientWidth };
    });
  // A short dashboard: as high as the window and not a pixel more.
  expect(await page100()).toEqual({ tooTall: 0, tooWide: 0 });
  const shell = page.locator('.shell');
  // What Home Assistant leaves it, next to its sidebar.
  const room = async () => (await page.locator('ha-panel-custom').boundingBox())!;
  const docked = await room();
  expect(docked.x).toBeGreaterThan(200);
  expect(await shell.boundingBox()).toEqual({ ...docked, y: 0, height: 900 });

  // Fold the sidebar away: Realm takes the room.
  const fold = page.locator('ha-sidebar ha-icon-button').first();
  await fold.click();
  await expect.poll(async () => (await room()).width).toBe(1440 - 56);
  expect(await shell.boundingBox()).toEqual({ x: 56, y: 0, width: 1440 - 56, height: 900 });
  await fold.click();
  await expect.poll(() => shell.boundingBox()).toEqual(docked);

  // A long one scrolls. The top bar with Done stays, and so does the dock.
  await desk.edit();
  await desk.more('build-from-ha');
  await page.locator('[data-testid="start-create"]').click();
  await expect(page.locator('.start-window')).toHaveCount(0);
  // Everything this house has, by kind.
  await desk.tab('Devices').click();
  await expect.poll(async () => (await page100()).tooTall).toBeGreaterThan(500);
  await page.mouse.move(900, 600);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(500);
  expect((await page.locator('.shell__header').boundingBox())!.y).toBe(0);
  const dock = (await desk.dock.boundingBox())!;
  expect(dock.y + dock.height).toBe(900 - 16);
  expect((await page100()).tooWide).toBe(0);
  await desk.shot('13-long-dashboard-editing');
});

test('on a phone: Home Assistant’s menu is one press away', async ({ open }) => {
  await store(dashboard(['Home']));
  const phone = await open({ phone: true });
  const { page } = phone;
  await phone.expectTabs(['Home']);
  const drawer = page.locator('#sidebar-panel-history');
  const menu = page.getByRole('button', { name: 'Home Assistant menu' });
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await phone.shot('14-phone');
  await menu.tap();
  await expect(drawer).toBeInViewport();
  await page.waitForTimeout(400);
  await phone.shot('15-phone-menu');
  await drawer.tap();
  await expect(page).toHaveURL(`${HA_URL}/history`);
  await page.goBack();
  await phone.expectTabs(['Home']);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);

  // Editing works there too, and lands in the same place.
  await phone.edit();
  await phone.renameOpenTab('From the phone');
  await expect(phone.status).toHaveText('Saved');
  await phone.shot('16-phone-editing');
});

test('two pages in one: keys and addresses go to the right one', async ({ open }) => {
  await store(dashboard(['Home']));
  const desk = await open();
  const { page } = desk;
  await desk.expectTabs(['Home']);
  const search = page.locator('ha-quick-bar input');
  // Home Assistant has a use for E as well.
  await page.keyboard.press('e');
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
  await expect(search).toHaveCount(0);
  await page.keyboard.press('e');
  await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
  // The rest of its keys still work, and in its search box E is a letter.
  await page.keyboard.press('c');
  await expect(search).toBeVisible();
  await page.keyboard.press('e');
  await page.waitForTimeout(300);
  await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();

  const active = page.locator('.shell__nav-link--active');
  await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
  await expect(active).toHaveText('Components');
  await desk.sidebar('realm').click();
  await expect(active).toHaveText('Overview');
  await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
  await desk.sidebar('history').click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(`${HA_URL}/history`);
  await page.goBack();
  await expect(active).toHaveText('Components');
});

test('the Showcase and the Components page in a real Home Assistant', async ({ open }) => {
  await store({ version: 5, tabs: [{ id: 'a', name: 'Empty', items: [] }] });
  const desk = await open({ path: '/realm#/components' });
  await expect(desk.page.locator('.shell__nav-link--active')).toHaveText('Components');
  await desk.page.waitForTimeout(2000);
  await desk.shot('17-components');
});
