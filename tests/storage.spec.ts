import { test, expect, type Page } from '@playwright/test';
import { Device, FakeRealmServer, dashboard, type Frame } from './fakeHa';

// The dashboard in Home Assistant, seen by the people who use it: two devices
// (separate browser contexts, so separate localStorage) on one server that
// really stores, counts revisions and refuses. Races between messages are in
// src/state/sync/engine.test.ts, where they can be put in any order.

const LOCAL_KEY = 'realm:layout:overview';
const LOCAL_SNAPSHOTS = 'realm:layout:snapshots';

const local = (names: string[]) => ({ ...dashboard(names), activeTabId: dashboard(names).tabs[0].id });
const names = (server: FakeRealmServer) =>
  (server.dashboard?.tabs as Array<{ name: string }> | undefined)?.map((tab) => tab.name);

let open: Device[] = [];
test.beforeEach(() => {
  open = [];
});
test.afterEach(async () => {
  for (const device of open) {
    expect(device.errors, 'no page errors').toEqual([]);
    await device.close();
  }
});
const track = (device: Device) => {
  open.push(device);
  return device;
};

const everSaid = (frames: Frame[], words: RegExp) =>
  frames.filter((frame) => words.test(`${frame.tabs.join(' ')} ${frame.text}`));

test.describe('two devices', () => {
  test('see each other’s edits, and each keeps its own tab', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home', 'Garage']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await desk.expectTabs(['Home', 'Garage']);
    await wall.tab('Garage').click();
    await expect(wall.page.getByText('Garage title')).toBeVisible();

    await desk.edit();
    await expect(desk.status).toHaveText('Saved');
    await desk.renameOpenTab('House');
    await wall.expectTabs(['House', 'Garage']);
    await expect(wall.openTab).toHaveText('Garage');
    await expect(desk.openTab).toHaveText('House');
    await expect(desk.status).toHaveText('Saved');

    // Switching tabs is nobody else's business.
    const saves = server.log.length;
    await desk.tab('Garage').click();
    await desk.tab('House').click();
    await desk.page.waitForTimeout(1500);
    expect(server.log.length).toBe(saves);
    expect(JSON.stringify(server.log)).not.toContain('activeTabId');

    // And it survives a reload.
    await wall.page.reload();
    await expect(wall.openTab).toHaveText('Garage');
  });

  test('a change from elsewhere waits for a button while this device is editing', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home', 'Garage']));
    const desk = track(await Device.open(browser, server));
    await desk.edit();
    const tile = desk.page.locator('[data-tile-id="home-temp"]');
    const before = await tile.boundingBox();
    server.storeFromElsewhere(dashboard(['House', 'Garage']));
    await expect(desk.bar).toContainText('changed on another device');
    await desk.expectTabs(['Home', 'Garage']);
    // The notice lies over the page: no pane moved under the pointer.
    expect(await tile.boundingBox()).toEqual(before);
    await desk.bar.getByRole('button', { name: 'Show it' }).click();
    await desk.expectTabs(['House', 'Garage']);
    await expect(desk.bar).toHaveCount(0);

    // Without the button it appears when edit mode ends.
    server.storeFromElsewhere(dashboard(['Cabin', 'Garage']));
    await expect(desk.bar).toBeVisible();
    await desk.done();
    await desk.expectTabs(['Cabin', 'Garage']);
  });
});

test.describe('conflicts', () => {
  // The desk has an unsaved edit, the wall has saved another one.
  async function clash(desk: Device, wall: Device) {
    await desk.expectTabs(['Home']);
    await desk.edit();
    await desk.disconnect();
    await desk.renameOpenTab('Mine');
    await expect(desk.status).toHaveText('Not saved yet, no connection to Home Assistant');
    await wall.edit();
    await wall.renameOpenTab('Theirs');
    await expect(wall.status).toHaveText('Saved');
    await wall.done();
    await desk.reconnect();
    await expect(desk.status).toHaveText('Not saved yet, also changed on another device');
    await expect(desk.bar).toContainText('Your changes are not saved yet');
    // No dialog in the middle of someone's work.
    await expect(desk.dialog).toHaveCount(0);
  }

  test('use the other version: mine is kept as a snapshot', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await clash(desk, wall);

    // Done asks by itself.
    await desk.done();
    await expect(desk.dialog).toBeVisible();
    await desk.dialog
      .getByRole('button', { name: /Use the other version.*Yours is kept in Snapshots/ })
      .click();
    await expect(desk.dialog).toHaveCount(0);
    await desk.expectTabs(['Theirs']);
    expect(server.revision).toBe(2);
    expect(JSON.stringify(server.snapshots.map((s) => s.state))).toContain('"name":"Mine"');

    // And it can be fetched back.
    await desk.edit();
    await desk.page.locator('[data-testid="edit-snapshots"]').click();
    const row = desk.page.locator('.snap-row', { hasText: 'My version' });
    await row.getByRole('button', { name: 'Restore' }).click();
    await row.getByRole('button', { name: 'Yes, restore' }).click();
    await wall.expectTabs(['Mine']);
  });

  test('keep mine: the other version is kept as a snapshot', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await clash(desk, wall);

    // Asked for before Done, from the bar.
    await desk.bar.getByRole('button', { name: 'Choose' }).click();
    await desk.dialog.getByRole('button', { name: /Keep mine.*The other one is kept in Snapshots/ }).click();
    await expect(desk.dialog).toHaveCount(0);
    await expect(desk.status).toHaveText('Saved');
    await wall.expectTabs(['Mine']);
    expect(JSON.stringify(server.snapshots.map((s) => s.state))).toContain('"name":"Theirs"');
  });

  test('the dialog has the keyboard: focus in, Tab around, Esc for later, focus back', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await clash(desk, wall);
    const { page, dialog } = desk;
    const focused = () =>
      page.evaluate(() => {
        const active = document.querySelector('realm-panel')!.shadowRoot!.activeElement;
        return active?.getAttribute('role') ?? active?.textContent ?? null;
      });

    const choose = desk.bar.getByRole('button', { name: 'Choose' });
    await choose.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    // Not on a choice: a stray Enter must not answer.
    expect(await focused()).toBe('dialog');
    const stops: Array<string | null> = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      stops.push(await focused());
    }
    expect(stops[0]).toMatch(/^Use the other version/);
    expect(stops[1]).toMatch(/^Keep mine/);
    expect(stops[2]).toBe('Decide later');
    expect(stops[3]).toBe(stops[0]);
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('Decide later');
    // The editor shortcuts are out of reach behind it.
    await page.keyboard.press('Control+z');
    await expect(desk.openTab).toHaveText('Mine');
    expect(await page.locator('#realm-root').getAttribute('inert')).toBe('');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(await page.locator('#realm-root').getAttribute('inert')).toBeNull();
    expect(await focused()).toBe('Choose');

    // "Later" outside edit mode leaves the bar as the way back in.
    await desk.done();
    await dialog.getByRole('button', { name: 'Decide later' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(desk.bar).toContainText('Your changes are not saved yet');
    expect(server.revision).toBe(2);
  });
});

test.describe('offline', () => {
  test('edits wait on the device, survive a reload and go out when the link is back', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await desk.expectTabs(['Home']);
    await desk.edit();
    await desk.disconnect();
    await expect(desk.status).toHaveText('Offline, changes will wait on this device');
    await expect(desk.page.locator('.shell__status')).toHaveText('offline');
    await desk.renameOpenTab('Offline edit');
    await desk.page.waitForTimeout(1300);
    expect(server.revision).toBe(1);

    // The page goes away with the edit still on the device. The new page is
    // connected but the server is slow, so the edit has to be on screen first.
    desk.delay = 600;
    await desk.page.reload();
    await desk.expectTabs(['Offline edit']);
    expect(server.revision).toBe(1);
    await expect.poll(() => names(server)).toEqual(['Offline edit']);
    await wall.expectTabs(['Offline edit']);
    expect(everSaid(await desk.frames(), /Home/)).toEqual([]);
  });
});

test.describe('who may edit', () => {
  test('someone who is not an administrator sees everything and is offered no editing', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home', 'Garage']));
    const desk = track(await Device.open(browser, server));
    const guest = track(await Device.open(browser, server, { admin: false }));
    await guest.expectTabs(['Home', 'Garage']);
    await expect(guest.page.locator('.shell__edit-toggle')).toHaveCount(0);
    for (const key of ['e', '/']) {
      await guest.page.keyboard.press(key);
      await expect(guest.page.locator('[data-testid="edit-banner"]')).toHaveCount(0);
      await expect(guest.page.locator('.palette')).toHaveCount(0);
    }
    await guest.tab('Garage').click();
    await expect(guest.openTab).toHaveText('Garage');
    await desk.edit();
    await desk.renameOpenTab('House');
    await guest.expectTabs(['House', 'Garage']);
    expect(server.log.every((m) => m.type === 'realm/dashboard/save')).toBe(true);

    // Not for a moment either, on a reload that paints from the cache.
    guest.delay = 300;
    await guest.page.reload();
    await guest.expectTabs(['House', 'Garage']);
    await guest.page.waitForTimeout(500);
    expect((await guest.frames()).some((frame) => frame.canEdit)).toBe(false);
  });

  test('losing the right half way says so, and leaves a way out', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    await desk.edit();
    desk.admin = false;
    await desk.renameOpenTab('Not allowed');
    await expect(desk.status).toHaveText('View only, only administrators can change this dashboard');
    await expect(desk.page.locator('[data-testid="edit-add-tile"]')).toHaveCount(0);
    await desk.done();
    await desk.expectTabs(['Home']);
    await expect(desk.page.locator('.shell__edit-toggle')).toHaveCount(0);
    expect(server.revision).toBe(1);
  });
});

test.describe('the first save', () => {
  test('a new install just saves its first edit', async ({ browser }) => {
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server));
    await desk.expectTabs(['Welcome', 'Showcase']);
    await expect(desk.bar).toHaveCount(0);
    await desk.edit();
    await desk.renameOpenTab('Kitchen');
    await expect(desk.status).toHaveText('Saved');
    expect(names(server)).toEqual(['Kitchen', 'Showcase']);
    // Nothing of it in the browser's own keys.
    expect(await desk.stored(LOCAL_KEY)).toBeNull();
    const wall = track(await Device.open(browser, server));
    await wall.expectTabs(['Kitchen', 'Showcase']);
  });

  test('a dashboard in this browser moves with one button and stays where it was', async ({ browser }) => {
    const server = new FakeRealmServer();
    const mine = local(['Mine', 'Barn']);
    const desk = track(await Device.open(browser, server, { storage: { [LOCAL_KEY]: mine } }));
    await desk.expectTabs(['Mine', 'Barn']);
    await expect(desk.bar).toContainText('This dashboard is saved in this browser only.');

    // Until then the browser copy is in use, as before.
    await desk.edit();
    await expect(desk.bar).toHaveCount(1);
    await expect(desk.status).toHaveCount(0);
    await desk.renameOpenTab('Mine too');
    await desk.done();
    expect(await desk.stored(LOCAL_KEY)).toContain('Mine too');
    expect(server.revision).toBe(0);

    await desk.bar.getByRole('button', { name: 'Save in Home Assistant' }).click();
    await expect(desk.bar).toHaveCount(0);
    await expect(desk.page.locator('.toast', { hasText: 'Saved in Home Assistant' })).toBeVisible();
    expect(names(server)).toEqual(['Mine too', 'Barn']);
    const kept = await desk.stored(LOCAL_KEY);

    await desk.edit();
    await desk.renameOpenTab('Changed later');
    await expect.poll(() => names(server)).toEqual(['Changed later', 'Barn']);
    expect(await desk.stored(LOCAL_KEY)).toBe(kept);
  });

  test('an older dashboard in another browser is left alone and can be restored', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Shared']));
    const old = local(['Attic']);
    const oldSnapshot = [
      { id: 's1', name: 'Before summer', createdAt: '2026-06-01T10:00:00Z', state: local(['Summer']) },
    ];
    const tablet = track(
      await Device.open(browser, server, { storage: { [LOCAL_KEY]: old, [LOCAL_SNAPSHOTS]: oldSnapshot } }),
    );
    await tablet.expectTabs(['Shared']);
    await expect(tablet.bar).toHaveCount(0);
    expect(everSaid(await tablet.frames(), /Attic|Welcome/)).toEqual([]);

    await tablet.edit();
    await tablet.page.locator('[data-testid="edit-snapshots"]').click();
    const group = tablet.page.getByRole('region', { name: 'Only in this browser' });
    await expect(group.locator('.snap-row__title')).toHaveText([
      'Dashboard from this browser',
      'Before summer',
    ]);
    await group.getByRole('button', { name: 'Restore Dashboard from this browser' }).click();
    await group.getByRole('button', { name: 'Yes, restore' }).click();
    await tablet.expectTabs(['Attic']);
    await expect.poll(() => names(server)).toEqual(['Attic']);
    expect(JSON.parse((await tablet.stored(LOCAL_KEY))!)).toEqual(old);
    expect(JSON.parse((await tablet.stored(LOCAL_SNAPSHOTS))!)).toEqual(oldSnapshot);

    // One undo step.
    await tablet.page.keyboard.press('Control+z');
    await tablet.expectTabs(['Shared']);
  });
});

test.describe('without the integration', () => {
  // Everything there is to see, and everything in the browser's storage.
  async function look(page: Page) {
    await page.waitForTimeout(400);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('fake-ha')));
    return { keys: keys.sort(), text: await page.locator('.shell').innerText() };
  }

  test('nothing is different, and nothing is said about it', async ({ browser, page: devPage }) => {
    const server = new FakeRealmServer();
    server.installed = false;
    const inHa = track(await Device.open(browser, server));
    const oldHa = track(await Device.open(browser, server, { withoutConnection: true }));
    // `npm run dev`, no hass at all.
    await devPage.setViewportSize({ width: 1440, height: 900 });
    await devPage.goto('/#/');

    for (const page of [inHa.page, oldHa.page, devPage]) {
      await expect(page.locator('.tab-bar__label')).toHaveText(['Welcome', 'Showcase']);
      await page.locator('.shell__edit-toggle').click();
      await page.getByRole('button', { name: 'rename', exact: true }).click();
      await page.getByRole('textbox', { name: 'rename tab' }).fill('Home');
      await page.keyboard.press('Enter');
      await page.locator('[data-testid="edit-snapshots"]').click();
      await expect(page.getByText('Only in this browser')).toHaveCount(0);
      await page.locator('.tile-modal__close').click();
      await expect(page.locator('[data-testid="save-status"], [data-testid="storage-bar"]')).toHaveCount(0);
    }
    const expected = await look(devPage);
    expect(expected.keys).toEqual([LOCAL_KEY, LOCAL_SNAPSHOTS]);
    expect(await look(inHa.page)).toEqual(expected);
    expect(await look(oldHa.page)).toEqual(expected);

    const height = (page: Page) =>
      page.locator('[data-testid="edit-banner"]').evaluate((el) => el.getBoundingClientRect().height);
    expect(await height(inHa.page)).toBe(await height(devPage));

    await inHa.page.reload();
    await inHa.expectTabs(['Home', 'Showcase']);
    expect(everSaid(await inHa.frames(), /Waiting/)).toEqual([]);
  });

  test('a slow connection does not hold up a dashboard that is in the browser anyway', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    server.installed = false;
    const phone = track(
      await Device.open(browser, server, {
        delay: 5000,
        components: ['light', 'sensor'],
        storage: { [LOCAL_KEY]: local(['Mine']) },
      }),
    );
    await phone.expectTabs(['Mine']);
    expect((await phone.frames())[0].tabs).toEqual(['Mine']);
  });
});

test.describe('no flash', () => {
  test('a reload paints the last known dashboard in its first frame', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home', 'Garage']));
    const desk = track(
      await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Old local dashboard']) } }),
    );
    await desk.expectTabs(['Home', 'Garage']);
    desk.delay = 700;
    await desk.page.reload();
    await desk.expectTabs(['Home', 'Garage']);
    await desk.page.waitForTimeout(1000);
    const frames = await desk.frames();
    expect(frames[0].tabs).toEqual(['Home', 'Garage']);
    for (const frame of frames) expect(frame.tabs).toEqual(['Home', 'Garage']);
    expect(everSaid(frames, /Welcome|Old local|Waiting/)).toEqual([]);
  });

  test('a first visit holds an empty frame, then shows the shared dashboard', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(
      await Device.open(browser, server, {
        delay: 700,
        storage: { [LOCAL_KEY]: local(['Old local dashboard']) },
      }),
    );
    await desk.expectTabs(['Home']);
    const frames = await desk.frames();
    // Really held: the first frame has the shell and nothing in it.
    expect(frames[0]).toEqual({ tabs: [], text: '', canEdit: false });
    expect(everSaid(frames, /Welcome|Showcase|Old local|Waiting/)).toEqual([]);
  });

  test('a slow Home Assistant gets a line of text, and no more than that', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server, { delay: 3000 }));
    await expect(desk.page.locator('.dashboard-hold')).toContainText('Waiting for Home Assistant');
    await expect(desk.page.locator('.shell__edit-toggle')).toHaveCount(0);
    await desk.expectTabs(['Home']);
    await expect(desk.page.locator('.dashboard-hold')).toHaveCount(0);
  });

  test('a dashboard from a newer Realm says what to do', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere({ version: 99, tabs: [{ id: 'x', name: 'Future', items: [] }] });
    const desk = track(await Device.open(browser, server));
    await expect(desk.page.locator('.dashboard-hold')).toContainText('newer version of Realm');
    await expect(desk.page.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(server.revision).toBe(1);
  });
});

test.describe('opening and closing the panel', () => {
  test('the last edit gets out, and there is one subscription at a time', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    await desk.expectTabs(['Home']);
    await desk.page.evaluate(() => {
      for (let i = 0; i < 20; i++) window.fakeHa.touchHass();
    });
    expect(server.subscriberCount).toBe(1);

    await desk.edit();
    await desk.renameOpenTab('Closed in a hurry');
    await desk.page.evaluate(() => window.fakeHa.closePanel());
    await expect.poll(() => names(server)).toEqual(['Closed in a hurry']);
    await expect.poll(() => server.subscriberCount).toBe(0);

    await desk.page.evaluate(() => window.fakeHa.openPanel());
    await desk.expectTabs(['Closed in a hurry']);
    await expect.poll(() => server.subscriberCount).toBe(1);

    // Home Assistant also takes the element off the page and puts the same one
    // back, after the browser tab was hidden for a while.
    await desk.page.evaluate(() => {
      const panel = document.querySelector('realm-panel')!;
      const parent = panel.parentElement!;
      panel.remove();
      parent.append(panel);
    });
    await desk.expectTabs(['Closed in a hurry']);
    await expect.poll(() => server.subscriberCount).toBe(1);
  });
});

test.describe('on a phone', () => {
  test('everything to press is 44px, nothing is wider than the screen, the toolbar stands still', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const phone = track(await Device.open(browser, server, { width: 390, height: 844 }));
    const { page } = phone;
    const tooSmall = (selector: string) =>
      page.locator(selector).evaluateAll((els) =>
        els
          .map((el) => ({ text: el.textContent, box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.height < 44 || box.width < 44 || box.left < 0 || box.right > 390)
          .map(({ text }) => text),
      );
    const sideways = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const toolbar = () => page.locator('[data-testid="edit-banner"]').boundingBox();

    await phone.edit();
    await expect(phone.status).toHaveText('Saved');
    const saved = await toolbar();
    await phone.disconnect();
    await expect(phone.status).toHaveText(/^Offline/);
    expect(await toolbar()).toEqual(saved);
    await phone.renameOpenTab('Mine');
    await expect(phone.status).toHaveText('Not saved yet, no connection to Home Assistant');
    expect((await toolbar())!.height).toBe(saved!.height);
    // The reason is readable, not cut off.
    expect(await phone.status.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    server.storeFromElsewhere(dashboard(['Theirs']));
    await phone.reconnect();
    await expect(phone.bar).toBeVisible();
    expect(await tooSmall('.storage-bar button')).toEqual([]);
    expect(await sideways()).toBe(0);
    await phone.bar.getByRole('button', { name: 'Choose' }).click();
    await expect(phone.dialog).toBeVisible();
    expect(await tooSmall('.conflict-dialog button')).toEqual([]);
    await phone.dialog.getByRole('button', { name: /^Keep mine/ }).click();
    await expect(phone.status).toHaveText('Saved');

    await page.locator('[data-testid="edit-snapshots"]').click();
    await expect(page.locator('.snap-modal--shared')).toBeVisible();
    expect(await tooSmall('.snap-modal button')).toEqual([]);
    expect(await sideways()).toBe(0);
  });
});
