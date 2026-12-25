// What happens to the dashboard, and to the screens that show it, when Home
// Assistant restarts and when Realm is installed another way.

import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dashboard } from '../tests/realmScreen';
import { CONFIG_DIR, HA_URL, STORAGE_FILE } from './config';
import { expect, test } from './device';
import {
  Socket,
  addRealm,
  reloadRealm,
  removeRealm,
  restart,
  shared,
  sharedTabs,
  store,
  untilUp,
  writeConfiguration,
} from './homeAssistant';

// Two or three restarts in one test, at some ten seconds each.
test.slow();

const panelUrl = async () => {
  const socket = await Socket.open('admin');
  const panels =
    await socket.call<Record<string, { config: { _panel_custom: { module_url: string } } }>>('get_panels');
  socket.close();
  return panels.realm?.config._panel_custom.module_url;
};
const repair = async () => {
  const socket = await Socket.open('admin');
  const { issues } = await socket.call<{ issues: Array<{ domain: string; translation_key: string }> }>(
    'repairs/list_issues',
  );
  socket.close();
  return issues.find(({ domain }) => domain === 'realm')?.translation_key;
};
// A server that goes away makes every browser say so, and Home Assistant's own page
// trips over a part of itself that it cannot load just then.
const GONE =
  /WebSocket connection to|ERR_CONNECTION|ERR_EMPTY_RESPONSE|ERR_SOCKET|Failed to fetch dynamically imported module/;
// Home Assistant's page again, whenever a panel disappears that it is showing.
const PANEL_GONE = /reading '_panel_custom'|\/unknown\/node_modules\//;

for (const [house, slowSeconds] of [
  ['a small house, where Realm is up before the browsers are back', 0],
  ['a large house, where the browsers are back long before Realm is up', 12],
] as const) {
  test(`a restart, with an edit made while it was away: ${house}`, async ({ open }) => {
    await store(dashboard(['Home', 'Garage']));
    const desk = await open();
    const wall = await open();
    for (const device of [desk, wall]) device.expectComplaints(GONE, PANEL_GONE);
    await wall.tab('Garage').click();
    await expect(wall.page.getByText('Garage title')).toBeVisible();
    // Gone after a reload, so it tells whether there was one.
    await wall.page.evaluate(() => Object.assign(window, { stillHere: true }));
    await desk.edit();

    await writeConfiguration({ slowSeconds });
    const restarted = restart();
    await expect(desk.status).toHaveText('Offline, changes will wait on this device', { timeout: 30_000 });
    await desk.renameOpenTab('Changed in the dark');
    await expect(desk.status).toHaveText('Not saved yet, no connection to Home Assistant');
    await desk.shot('20-restart');
    if (slowSeconds > 0) {
      // Home Assistant shows a wait of its own until there is a Realm again.
      await expect(wall.page.locator('realm-panel')).toHaveCount(0, { timeout: 30_000 });
    }
    await restarted;
    await untilUp();

    // By itself, without anybody touching anything. Still editing, too.
    await expect(desk.status).toHaveText('Saved', { timeout: 60_000 });
    await wall.expectTabs(['Changed in the dark', 'Garage']);
    await expect(wall.openTab).toHaveText('Garage');
    expect(await wall.page.evaluate(() => 'stillHere' in window)).toBe(true);
    expect(await sharedTabs()).toEqual(['Changed in the dark', 'Garage']);
    // And still listening: the connection's own way to subscribe again would have
    // given up by now.
    await desk.renameOpenTab('Changed after');
    await wall.expectTabs(['Changed after', 'Garage']);
    await desk.shot('21-after-the-restart');
    await writeConfiguration();
  });
}

test('Home Assistant shows the icon that comes with Realm', async ({ request }) => {
  const socket = await Socket.open('admin');
  const { token } = await socket.call<{ token: string }>('brands/access_token');
  socket.close();
  for (const name of ['icon.png', 'icon@2x.png', 'dark_icon.png', 'logo.png']) {
    const response = await request.get(`${HA_URL}/api/brands/integration/realm/${name}?token=${token}`);
    expect(response.status(), name).toBe(200);
    const ours = name === 'icon@2x.png' ? name : 'icon.png';
    const file = await readFile(join('custom_components', 'realm', 'brand', ours));
    expect((await response.body()).equals(file), name).toBe(true);
  }
});

test('reloading Realm leaves every screen where it is, also after an update', async ({ open }) => {
  await store(dashboard(['Home', 'Garage']));
  const devices = [await open(), await open({ as: 'viewer' }), await open({ phone: true })];
  const [desk, tablet] = devices;
  await tablet.tab('Garage').click();
  await desk.edit();
  await reloadRealm();
  const before = await panelUrl();

  // An update of the panel: another file, so another address.
  const bundle = join(CONFIG_DIR, 'custom_components', 'realm', 'frontend', 'realm.js');
  await appendFile(bundle, '\n// newer\n');
  // Not under the old address, not even before the reload: a browser keeps it.
  const old = async () => (await fetch(`${HA_URL}${before}`)).text();
  expect(await old()).not.toMatch(/\/\/ newer\s*$/);
  await reloadRealm();
  await expect.poll(panelUrl).not.toBe(before);
  await desk.page.waitForTimeout(3000);
  for (const device of devices) {
    await expect(device.page).toHaveURL(`${HA_URL}/realm`);
    await device.expectTabs(['Home', 'Garage']);
  }
  await expect(tablet.openTab).toHaveText('Garage');

  // They still talk to each other.
  await desk.renameOpenTab('House');
  for (const device of devices) await device.expectTabs(['House', 'Garage']);

  // And the next time a page is opened, it gets the new one.
  const response = desk.page.waitForResponse((r) => r.url().includes('/realm_static/'));
  await desk.page.reload();
  expect(await (await response).text()).toMatch(/\/\/ newer\s*$/);
  await desk.expectTabs(['House', 'Garage']);
});

test('a reload in the middle of a restart keeps what was not saved', async ({ open }) => {
  await store(dashboard(['Home']));
  const desk = await open();
  desk.expectComplaints(GONE);
  await desk.edit();
  await desk.disconnect();
  await desk.renameOpenTab('Unsaved');
  await restart();
  await desk.reconnect();
  await untilUp();
  await desk.page.reload();
  await desk.expectTabs(['Unsaved']);
  await expect.poll(sharedTabs, { timeout: 30_000 }).toEqual(['Unsaved']);
});

test('removing Realm and adding it again finds the dashboard', async ({ open }) => {
  await store(dashboard(['Home', 'Garage']));
  const desk = await open();
  desk.expectComplaints(PANEL_GONE);
  await desk.expectTabs(['Home', 'Garage']);
  const before = await readFile(STORAGE_FILE, 'utf8');
  await removeRealm();
  await expect(desk.sidebar('realm')).toHaveCount(0);
  await desk.page.waitForTimeout(1000);
  await desk.shot('22-removed');
  const socket = await Socket.open('admin');
  await expect(socket.call('realm/subscribe')).rejects.toMatchObject({ code: 'unknown_command' });
  socket.close();
  expect(await readFile(STORAGE_FILE, 'utf8')).toBe(before);

  await addRealm();
  await expect(desk.sidebar('realm')).toBeVisible();
  await desk.sidebar('realm').click();
  await desk.expectTabs(['Home', 'Garage']);
  expect((await shared()).dashboard).toEqual(dashboard(['Home', 'Garage']));
  await desk.edit();
  await desk.renameOpenTab('Still here');
  await expect.poll(sharedTabs).toEqual(['Still here', 'Garage']);
});

test('a panel from configuration.yaml stays, stores its dashboard, and gets a repair', async ({ open }) => {
  await store(dashboard(['Home']));
  try {
    await writeConfiguration({ yamlPanel: true });
    await restart();
    await untilUp();
    expect(await panelUrl()).toBe('/local/realm/realm.js');
    expect(await repair()).toBe('panel_in_yaml');

    const desk = await open({ path: '/config/repairs' });
    // It is still open when Home Assistant restarts once more below.
    desk.expectComplaints(GONE, PANEL_GONE);
    const issue = desk.page.getByText('Realm no longer needs its lines in configuration.yaml');
    await expect(issue).toBeVisible();
    // The text is not what listens, and the row around it says so to Playwright.
    await issue.dispatchEvent('click');
    await expect(desk.page.getByText('Delete these lines under', { exact: false })).toBeVisible();
    await desk.page.waitForTimeout(500);
    await desk.shot('23-repair');
    await desk.page.keyboard.press('Escape');

    const bundle = desk.page.waitForResponse((response) => response.url().endsWith('/realm.js'));
    await desk.page.goto('/realm');
    expect((await bundle).url()).toBe(`${HA_URL}/local/realm/realm.js`);
    await desk.expectTabs(['Home']);
    await desk.edit();
    await desk.renameOpenTab('From the old panel');
    await expect(desk.status).toHaveText('Saved');
  } finally {
    // The lines are gone, as the repair asks.
    await writeConfiguration();
    await restart();
    await untilUp();
  }
  expect(await panelUrl()).toMatch(/^\/realm_static\/realm\.js\?v=[0-9a-f]{12}$/);
  expect(await repair()).toBeUndefined();
  const desk = await open();
  await desk.expectTabs(['From the old panel']);
});
