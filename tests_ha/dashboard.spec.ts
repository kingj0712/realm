// The dashboard, kept by a real Home Assistant for real browsers. The same story
// as tests/storage.spec.ts, which plays it against a pretend one. The races are
// not repeated here, only whether the two halves mean the same thing.

import { readFile } from 'node:fs/promises';
import { dashboard } from '../tests/realmScreen';
import { STORAGE_FILE } from './config';
import { expect, test, type Device } from './device';
import { Socket, forgetDashboard, shared, sharedTabs, storageFile, store } from './homeAssistant';

const LOCAL_KEY = 'realm:layout:overview';

test('the first save, and what is on disk after it', async ({ open }) => {
  await forgetDashboard();
  const desk = await open();
  await desk.expectTabs(['Home']);
  await expect(desk.bar).toHaveCount(0);
  await desk.edit();
  await desk.renameOpenTab('Kitchen');
  await expect(desk.status).toHaveText('Saved');
  await desk.shot('01-first-save');
  await desk.done();

  // docs/design/dashboard-storage.md, "The integration".
  const file = await storageFile();
  expect({ ...file, data: Object.keys(file.data as object).sort() }).toEqual({
    version: 1,
    minor_version: 1,
    key: 'realm',
    data: ['dashboard', 'revision', 'snapshots'],
  });
  const data = file.data as { revision: number; dashboard: Record<string, unknown>; snapshots: unknown[] };
  expect(Object.keys(data.dashboard).sort()).toEqual(['tabs', 'version']);
  expect((data.dashboard.tabs as Array<{ name: string }>).map((tab) => tab.name)).toEqual(['Kitchen']);
  expect(data.revision).toBeGreaterThanOrEqual(1);
  // The dashboard as it was before that edit. Nobody asked for it, so it has to be there.
  expect(data.snapshots.map(({ name }: { name: string }) => name)).toEqual(['Before edit']);
  // The open tab belongs to the device.
  expect(await readFile(STORAGE_FILE, 'utf8')).not.toContain('activeTabId');
  expect(await desk.stored(LOCAL_KEY)).toBeNull();

  const wall = await open();
  await wall.expectTabs(['Kitchen']);
});

test('somebody with nothing has a dashboard of the house in two presses', async ({ open }) => {
  await forgetDashboard();
  const desk = await open();
  await expect(desk.page.locator('.start__known')).toContainText(/^Home Assistant knows .*devices\.$/);
  await desk.page.getByRole('button', { name: 'Build from my home' }).click();
  await desk.shot('01-build-from-my-home');
  await desk.page.locator('[data-testid="start-create"]').click();
  // It comes with three rooms that are empty, so the devices are sorted by kind.
  await desk.expectTabs(['Home', 'Devices']);
  await expect.poll(sharedTabs).toEqual(['Home', 'Devices']);
  for (const name of ['Devices', 'Home']) {
    await desk.tab(name).click();
    await expect(desk.page.locator('.grid-tile').first()).toBeVisible();
    // Every pane is about something that is here.
    await expect(desk.page.locator('[data-missing="demo"], [data-missing="not-found"]')).toHaveCount(0);
  }
  await desk.shot('01-made');
  // And on the other devices as well.
  const wall = await open();
  await wall.expectTabs(['Home', 'Devices']);
});

test('a room somebody fills in Home Assistant is there to add at once', async ({ open }) => {
  await store(dashboard(['Home']));
  const [desk, wall] = [await open(), await open()];
  const { page } = desk;
  await desk.edit();
  await page.locator('[data-testid="edit-add-tile"]').click();
  await page.getByRole('searchbox', { name: 'Search your home' }).fill('kitchen');
  const room = page.locator('.panel--add .hrow--area', { hasText: 'Kitchen' });
  // The rooms Home Assistant comes with are empty, and there is nothing to add of those.
  await expect(page.locator('.panel--add .hrow').first()).toBeVisible();
  await expect(room).toHaveCount(0);

  const socket = await Socket.open('admin');
  const all = await socket.call<Array<{ id: string; name: string | null }>>('config/device_registry/list');
  const moved = all.filter(({ name }) => name === 'Kitchen Lights' || name === 'Kitchen Window');
  expect(moved).toHaveLength(2);
  const moveTo = async (area_id: string | null) => {
    for (const { id } of moved)
      await socket.call('config/device_registry/update', { device_id: id, area_id });
  };
  await moveTo('kitchen');
  try {
    // Without a reload, in the open list. They come one after the other.
    await expect(room).toContainText('2 devices');
    await page.getByRole('button', { name: 'Add Kitchen', exact: true }).first().click();
    await expect(page.locator('.sel-card')).toContainText('Section, 2 panes');
    await expect(desk.status).toHaveText('Saved');
    await desk.shot('02-a-room-added');
    // Named by the room, and there on the other screen, with the real things in them.
    await expect(wall.page.locator('.header-tile', { hasText: 'Kitchen' })).toBeVisible();
    await expect(wall.page.locator('.grid-tile')).toHaveCount(5);
    await expect(wall.page.locator('.tile__label').filter({ hasText: /^(Lights|Window)$/ })).toHaveCount(2);
  } finally {
    await moveTo(null);
    socket.close();
  }
  await expect(room).toHaveCount(0);
});

test('two devices show one dashboard, and each keeps its own tab', async ({ open }) => {
  await store(dashboard(['Home', 'Garage']));
  const desk = await open();
  const wall = await open({ width: 1280, height: 800 });
  await wall.tab('Garage').click();
  await expect(wall.page.getByText('Garage title')).toBeVisible();
  // Gone after a reload, so it tells whether there was one.
  await wall.page.evaluate(() => (document.title = 'the same page'));

  await desk.edit();
  await desk.renameOpenTab('House');
  await wall.expectTabs(['House', 'Garage']);
  await expect(wall.openTab).toHaveText('Garage');
  await expect(desk.openTab).toHaveText('House');
  expect(await wall.page.title()).toBe('the same page');
  await wall.shot('02-second-device');

  await wall.page.reload();
  await wall.expectTabs(['House', 'Garage']);
  await expect(wall.openTab).toHaveText('Garage');
});

test.describe('two devices change it at once', () => {
  async function clash(desk: Device, wall: Device) {
    await desk.expectTabs(['Home']);
    await desk.edit();
    await desk.disconnect();
    await desk.renameOpenTab('Mine');
    await expect(desk.status).toHaveText('Not saved yet, no connection to Home Assistant');
    await expect(desk.page.locator('.shell__status')).toHaveText('offline');
    await desk.shot('03-offline-while-editing');
    await wall.edit();
    await wall.renameOpenTab('Theirs');
    await expect(wall.status).toHaveText('Saved');
    await wall.done();
    await desk.reconnect();
    await expect(desk.bar).toContainText('Your changes are not saved yet', { timeout: 20_000 });
    await desk.shot('04-conflict-while-editing');
    await desk.done();
    await expect(desk.dialog).toBeVisible();
    await desk.shot('05-conflict');
  }

  test('use the other one', async ({ open }) => {
    await store(dashboard(['Home']));
    const [desk, wall] = [await open(), await open()];
    await clash(desk, wall);
    await desk.dialog.getByRole('button', { name: /^Use the other version/ }).click();
    await desk.expectTabs(['Theirs']);
    const { dashboard: stored, snapshots } = await shared();
    expect(JSON.stringify(stored)).toContain('"name":"Theirs"');
    expect(JSON.stringify(snapshots[0])).toContain('"name":"Mine"');
  });

  test('keep mine', async ({ open }) => {
    await store(dashboard(['Home']));
    const [desk, wall] = [await open(), await open()];
    await clash(desk, wall);
    await desk.dialog.getByRole('button', { name: /^Keep mine/ }).click();
    await wall.expectTabs(['Mine']);
    await expect(desk.dialog).toHaveCount(0);
    expect(JSON.stringify((await shared()).snapshots[0])).toContain('"name":"Theirs"');
  });
});

test('snapshots are kept, renamed and deleted for everyone', async ({ open }) => {
  await store(dashboard(['Home']));
  const desk = await open();
  await desk.edit();
  await desk.more('snapshots');
  const count = (await shared()).snapshots.length;
  const names = async () => (await shared()).snapshots.map(({ name }) => name);
  await desk.page.getByPlaceholder(/snapshot/i).fill('Before the party');
  await desk.page.getByPlaceholder(/snapshot/i).press('Enter');
  await expect.poll(async () => (await names())[0]).toBe('Before the party');
  await desk.shot('06-snapshots');

  const row = desk.page.locator('.snap-row').first();
  const more = row.getByRole('button', { name: /^More for/ });
  await more.click();
  await desk.page.locator('.ed-popover').getByText('Rename').click();
  await row.getByRole('textbox').fill('After the party');
  await row.getByRole('textbox').press('Enter');
  await expect.poll(async () => (await names())[0]).toBe('After the party');
  await more.click();
  await desk.page.locator('.ed-popover').getByText('Delete').click();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(async () => (await shared()).snapshots.length).toBe(count);
});

test('a day of edits keeps the last five snapshots, and going back keeps what was there', async ({
  open,
}) => {
  await forgetDashboard();
  await store(dashboard(['Home']));
  const desk = await open();
  const names = async () => (await shared()).snapshots.map(({ name }) => name);
  for (let i = 1; i <= 7; i++) {
    await desk.edit();
    await desk.renameOpenTab(`Day ${i}`);
    await expect(desk.status).toHaveText('Saved');
    await desk.done();
  }
  // The oldest makes room before the new one comes, and nothing is said about either.
  await expect.poll(names).toEqual(Array(5).fill('Before edit'));
  await expect(desk.page.locator('.toast')).toHaveCount(0);

  await desk.edit();
  await desk.more('snapshots');
  await desk.page.getByRole('button', { name: 'Restore Before edit' }).last().click();
  await desk.page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect.poll(sharedTabs).toEqual(['Day 2']);
  const [before] = (await shared()).snapshots;
  expect(before.name).toBe('Before restore');
  expect(JSON.stringify(before)).toContain('"name":"Day 7"');
  await desk.page
    .locator('.toast', { hasText: 'Snapshot restored' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect.poll(sharedTabs).toEqual(['Day 7']);
});

test('a snapshot with tiles on top of each other is restored once, not saved for ever', async ({ open }) => {
  await store(dashboard(['Home']));
  const stacked = dashboard(['Home']);
  stacked.tabs[0].items[1].y = 0;
  const snapshots = [
    { id: 'old', name: 'Before overlap repair', createdAt: '2026-06-01T10:00:00Z', state: stacked },
  ];
  const desk = await open({ storage: { 'realm:layout:snapshots': snapshots } });
  const before = (await shared()).revision;
  await desk.edit();
  await desk.more('snapshots');
  await desk.page.getByRole('button', { name: 'Restore Before overlap repair' }).click();
  await desk.page.getByRole('button', { name: 'Restore', exact: true }).click();
  await desk.page.waitForTimeout(3000);
  // Repaired, that is the dashboard that was there already.
  expect((await shared()).revision - before).toBeLessThanOrEqual(1);
  await expect(desk.status).toHaveText('Saved');
});

test.describe('what makes Home Assistant hang up', () => {
  // How often the connection was lost, from here on.
  const countDrops = (desk: Device) =>
    desk.page.evaluate(() => {
      const app = document.querySelector('home-assistant') as HTMLElement & {
        hass: { connection: { addEventListener: (event: string, run: () => void) => void } };
      };
      const counted = Object.assign(window, { drops: 0 });
      app.hass.connection.addEventListener('disconnected', () => (counted.drops += 1));
    });
  const drops = (desk: Device) => desk.page.evaluate(() => (window as unknown as { drops: number }).drops);

  test('half an emoji from a file does not', async ({ open }) => {
    await store(dashboard(['Home']));
    const desk = await open();
    await desk.edit();
    await countDrops(desk);
    const file = dashboard(['From a file']);
    file.tabs[0].items[1].props.label = 'Half \ud83d';
    await desk.importFile(JSON.stringify(file));
    await desk.question('Import this file?').getByRole('button', { name: 'Import' }).click();
    await expect.poll(sharedTabs).toEqual(['From a file']);
    await expect(desk.status).toHaveText('Saved');
    expect(JSON.stringify((await shared()).dashboard)).toContain('Half \ufffd');
    expect((await shared()).snapshots[0].name).toBe('Before import');
    expect(await drops(desk)).toBe(0);
  });

  test('anything else is not sent again and again', async ({ open }) => {
    await store(dashboard(['Home']));
    const desk = await open();
    // The second one is Home Assistant's own page, now and then: it does not catch
    // the "Connection lost" of what it was asking for itself at that moment. It does
    // the same with its History page open and no Realm in sight.
    desk.expectComplaints(/WebSocket connection to|ERR_/, /^page error: Object$/);
    await desk.edit();
    await countDrops(desk);
    // Every save turns into something it cannot parse.
    await desk.page.evaluate(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (data) {
        const isSave = typeof data === 'string' && data.includes('realm/dashboard/save');
        send.call(this, isSave ? '{"half": ' : data);
      };
    });
    await desk.renameOpenTab('Poison');
    await desk.page.waitForTimeout(10_000);
    // At once, once more, and then after 2 and after 5 seconds. It was 300.
    expect(await drops(desk)).toBeGreaterThanOrEqual(2);
    expect(await drops(desk)).toBeLessThanOrEqual(4);
    await expect(desk.status).toHaveText(/^Not saved yet/);
    expect(await sharedTabs()).toEqual(['Home']);
  });
});

test('somebody who is not an administrator can look and not touch', async ({ open }) => {
  await store(dashboard(['Home', 'Garage']));
  const desk = await open();
  const guest = await open({ as: 'viewer' });
  await guest.expectTabs(['Home', 'Garage']);
  await expect(guest.page.locator('.shell__edit-toggle')).toHaveCount(0);
  // Home Assistant has a use for E, it searches for an entity. So here E is its.
  await guest.page.keyboard.press('e');
  const search = guest.page.locator('ha-quick-bar input');
  await expect(search).toBeVisible();
  await guest.page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await guest.page.keyboard.press('/');
  await expect(guest.page.locator('[data-testid="edit-dock"], .panel')).toHaveCount(0);
  await guest.shot('07-not-an-administrator');
  await desk.edit();
  await desk.renameOpenTab('House');
  await guest.expectTabs(['House', 'Garage']);
  await guest.page.reload();
  await guest.expectTabs(['House', 'Garage']);
  expect((await guest.frames()).some((frame) => frame.canEdit)).toBe(false);
  await expect(desk.status).toHaveText('Saved');

  // Not a matter of hiding a button: around the panel it is refused as well.
  const before = await readFile(STORAGE_FILE, 'utf8');
  const { revision } = await shared();
  const socket = await Socket.open('viewer');
  await socket.call('realm/subscribe');
  await expect.poll(() => socket.events.length).toBe(2);
  expect(socket.events[0]).toMatchObject({ type: 'dashboard', revision, can_edit: false, origin: null });
  const snapshot = { id: 's', name: 'Mine', createdAt: '2026-12-24T10:00:00Z', state: dashboard(['Mine']) };
  for (const [command, data] of [
    ['dashboard/save', { dashboard: dashboard(['Mine']), base_revision: revision, client_id: 'x' }],
    ['snapshots/save', { snapshot }],
    ['snapshots/rename', { snapshot_id: 's', name: 'Mine' }],
    ['snapshots/delete', { snapshot_id: 's' }],
  ] as const) {
    await expect(socket.call(`realm/${command}`, data), command).rejects.toMatchObject({
      code: 'unauthorized',
    });
  }
  socket.close();
  expect(await readFile(STORAGE_FILE, 'utf8')).toBe(before);
});

test('no other dashboard for a moment, not on a first visit and not on a reload', async ({ open }) => {
  await store(dashboard(['Home', 'Garage']));
  const old = { ...dashboard(['Old local dashboard']), activeTabId: 'old-local-dashboard' };
  const desk = await open({ storage: { [LOCAL_KEY]: old } });
  const wrong = async () =>
    (await desk.frames()).filter((frame) =>
      /How do you want|Showcase|Old local/i.test(frame.tabs + frame.text),
    );
  await desk.expectTabs(['Home', 'Garage']);
  expect(await wrong()).toEqual([]);

  for (let i = 0; i < 3; i++) {
    await desk.page.reload();
    await desk.expectTabs(['Home', 'Garage']);
    await desk.page.waitForTimeout(500);
    const frames = await desk.frames();
    // On a reload it is there from the first frame.
    expect(frames[0].tabs).toEqual(['Home', 'Garage']);
    expect(await wrong()).toEqual([]);
  }
});

test.describe('an edit made just before leaving still gets there', () => {
  test('to another page of Home Assistant', async ({ open }) => {
    await store(dashboard(['Home']));
    const desk = await open();
    await desk.edit();
    await desk.renameOpenTab('Left in a hurry');
    await desk.sidebar('history').click();
    await expect(desk.page.locator('realm-panel')).toHaveCount(0);
    await expect.poll(sharedTabs).toEqual(['Left in a hurry']);
  });

  test('by closing the page', async ({ open }) => {
    await store(dashboard(['Home']));
    const desk = await open();
    await desk.edit();
    await desk.renameOpenTab('Closed in a hurry');
    await desk.page.goto('about:blank');
    await expect.poll(sharedTabs).toEqual(['Closed in a hurry']);
  });
});
