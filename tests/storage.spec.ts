import { test, expect, type Page } from '@playwright/test';
import { saveStatus } from '../src/edit/storageCopy';
import type { SyncState } from '../src/state/sync/engine';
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
    await expect(desk.bar).toContainText('Your changes are not saved yet');
    // Said once. The line in the toolbar leaves the reason to the bar.
    await expect(desk.status).toHaveText('Not saved yet');
    expect(await desk.spoken()).toHaveLength(1);
    // No dialog in the middle of someone's work.
    await expect(desk.dialog).toHaveCount(0);
  }

  test('use the other version: mine is kept as a snapshot', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    const wall = track(await Device.open(browser, server));
    await clash(desk, wall);

    // Done asks by itself, and says what is different.
    await desk.done();
    await expect(desk.dialog).toBeVisible();
    await expect(desk.dialog.getByRole('button', { name: /^Keep mine/ })).toContainText(
      'Tab "Mine" instead of "Home"',
    );
    await desk.dialog
      .getByRole('button', { name: /Use the other.*Tab "Theirs" instead of "Home".*Yours is kept in Snapsh/ })
      .click();
    await expect(desk.dialog).toHaveCount(0);
    await desk.expectTabs(['Theirs']);
    expect(server.revision).toBe(2);
    expect(JSON.stringify(server.snapshots.map((s) => s.state))).toContain('"name":"Mine"');

    // And it can be fetched back.
    await desk.edit();
    await desk.more('snapshots');
    const row = desk.page.locator('.snap-row', { hasText: 'My version' });
    await row.getByRole('button', { name: 'Restore' }).click();
    await row.getByRole('button', { name: 'Restore', exact: true }).click();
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
    // The first one is the cross.
    await page.keyboard.press('Tab');
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      stops.push(await focused());
    }
    expect(stops[0]).toMatch(/^Use the other version/);
    expect(stops[1]).toMatch(/^Keep mine/);
    expect(stops[2]).toBe('Decide later');
    // And around.
    expect(stops[3]).toBe('');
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

    // "Later" outside edit mode leaves the bar as the way back in. The keyboard
    // goes back to the button that was pressed: Done, which is Edit now.
    await page.locator('[data-testid="edit-done"]').focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(desk.bar).toContainText('Your changes are not saved yet');
    expect(await focused()).toBe('Edit');
    await choose.focus();
    expect(server.revision).toBe(2);
    // Once it is answered there is no bar to go back to either.
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: /^Keep mine/ }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.querySelector('realm-panel')!.shadowRoot!.activeElement?.className ?? null,
      ),
    ).toContain('shell__edit-toggle');
  });
});

test.describe('after Done', () => {
  // Home Assistant takes everything but the dashboard.
  const refuse = (server: FakeRealmServer, code: string) => {
    const real = server.handle.bind(server);
    server.handle = (admin, raw) => {
      if (raw.type === 'realm/dashboard/save') throw { code, message: code };
      return real(admin, raw);
    };
    return () => {
      server.handle = real;
    };
  };

  test('a bar says that the last changes are not saved, and lies over the page', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    await desk.edit();
    await desk.disconnect();
    await desk.renameOpenTab('House');
    await desk.done();
    const tile = desk.page.locator('[data-tile-id="home-temp"]');
    const before = await tile.boundingBox();
    // Not at once: most saves are only slow.
    await desk.page.waitForTimeout(1000);
    await expect(desk.bar).toHaveCount(0);
    await expect(desk.bar).toHaveText(
      'Your last changes are not saved yet: there is no connection to Home Assistant.',
    );
    expect(await tile.boundingBox()).toEqual(before);
    // One place at a time.
    await desk.edit();
    await expect(desk.bar).toHaveCount(0);
    await expect(desk.status).toHaveText('Not saved yet, no connection to Home Assistant');
    await desk.done();
    await expect(desk.bar).toBeVisible();
    await desk.reconnect();
    await expect(desk.bar).toHaveCount(0);
    expect(names(server)).toEqual(['House']);
  });

  for (const [code, said] of [
    ['too_large', /not saved: the dashboard is larger than 2 MB\. Realm tries again after the next change/],
    [
      'invalid_format',
      /not saved: Home Assistant did not accept them\. Realm tries again after the next change/,
    ],
    ['write_failed', /not saved yet: Home Assistant could not write them\.$/],
  ] as const) {
    test(`a refusal is said too (${code})`, async ({ browser }) => {
      const server = new FakeRealmServer();
      server.storeFromElsewhere(dashboard(['Home']));
      refuse(server, code);
      const desk = track(await Device.open(browser, server));
      await desk.edit();
      await desk.renameOpenTab('House');
      await desk.done();
      await expect(desk.bar).toHaveText(said);
      await expect(desk.bar.getByRole('button')).toHaveCount(0);
      // Through the tries that follow, not only for a moment.
      await desk.page.waitForTimeout(3000);
      await expect(desk.bar).toHaveText(said);
    });

    test(`a move that is refused says so and can be tried again (${code})`, async ({ browser }) => {
      const server = new FakeRealmServer();
      const allow = refuse(server, code);
      const desk = track(await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Mine']) } }));
      const button = desk.bar.getByRole('button', { name: 'Save in Home Assistant' });
      await button.click();
      await expect(desk.page.locator('.toast', { hasText: 'Not saved in Home Assistant' })).toBeVisible();
      await expect(button).toBeVisible();
      await desk.page.reload();
      await expect(button).toBeVisible();
      expect(server.revision).toBe(0);
      allow();
      await button.click();
      await expect.poll(() => names(server)).toEqual(['Mine']);
      await expect(desk.bar).toHaveCount(0);
    });
  }

  test('edits that are nowhere but in this page are announced as that', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server));
    await desk.edit();
    await desk.disconnect();
    await desk.renameOpenTab('House');
    await desk.page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new Error('QuotaExceededError');
      };
    });
    await desk.renameOpenTab('Cabin');
    await expect(desk.status).toHaveText('Not saved yet, keep this page open');
    await desk.done();
    await expect(desk.bar).toContainText('Keep this page open, or they are lost.');
    // The browser asks as well.
    expect(desk.asked).toEqual([]);
    await desk.page.reload();
    expect(desk.asked).toHaveLength(1);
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
      await expect(guest.page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
      await expect(guest.page.locator('.panel')).toHaveCount(0);
    }
    await guest.tab('Garage').click();
    await expect(guest.openTab).toHaveText('Garage');
    await desk.edit();
    await desk.renameOpenTab('House');
    await guest.expectTabs(['House', 'Garage']);
    // All of it from the desk: the snapshot before its first change, and the change.
    expect(server.log.map((m) => m.type)).toEqual(['realm/snapshots/save', 'realm/dashboard/save']);
    expect(server.snapshots.map((s) => s.name)).toEqual(['Before edit']);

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
    await expect(desk.page.locator('.toast')).toContainText('Your last changes were not saved');
    await expect(desk.page.locator('.shell__edit-toggle')).toHaveCount(0);
    expect(server.revision).toBe(1);
  });
});

test.describe('replacing the dashboard on every device', () => {
  const EVERYWHERE =
    /This replaces the dashboard on every device\. A snapshot of the current one is saved first/;

  test('Reset and Import ask first, keep a snapshot and offer Undo', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home', 'Garage']));
    // No Ctrl+Z on a phone.
    const phone = track(await Device.open(browser, server, { width: 390, height: 844 }));
    const wall = track(await Device.open(browser, server));
    await wall.expectTabs(['Home', 'Garage']);
    await phone.edit();
    const undo = phone.page.locator('.toast').last().getByRole('button', { name: 'Undo' });

    await phone.more('reset');
    const reset = phone.question('Reset the dashboard?');
    await expect(reset).toContainText(EVERYWHERE);
    // What goes, in numbers.
    await expect(reset).toContainText('2 tabs with 4 panes');
    // The way out is where the keyboard is, and it changes nothing.
    await expect(reset.getByRole('button', { name: 'Keep mine' })).toBeFocused();
    await phone.page.keyboard.press('Enter');
    await expect(reset).toHaveCount(0);
    expect(server.snapshots).toEqual([]);
    expect(names(server)).toEqual(['Home', 'Garage']);
    await phone.more('reset');
    await reset.getByRole('button', { name: 'Reset dashboard' }).click();
    await wall.expectTabs(['Home']);
    expect(server.snapshots.map((s) => s.name)).toEqual(['Before reset']);
    expect(JSON.stringify(server.snapshots[0].state)).toContain('"name":"Garage"');
    await undo.click();
    await wall.expectTabs(['Home', 'Garage']);

    await phone.importFile(JSON.stringify(dashboard(['From a file', 'And another'])));
    const imports = phone.question('Import this file?');
    await expect(imports).toContainText(EVERYWHERE);
    await imports.getByRole('button', { name: 'Import' }).click();
    await wall.expectTabs(['From a file', 'And another']);
    expect(server.snapshots.map((s) => s.name)).toEqual(['Before import', 'Before reset']);
    // Looking around first does not cost anyone the way back.
    await phone.tab('And another').click();
    await undo.click();
    await wall.expectTabs(['Home', 'Garage']);

    // Nothing was replaced, so there is nothing to keep.
    await phone.importFile('not a dashboard');
    await imports.getByRole('button', { name: 'Import' }).click();
    await expect(phone.page.locator('.toast').last()).toContainText('That file is not valid JSON.');
    expect(server.snapshots).toHaveLength(2);
  });

  const WINTER = {
    id: 'old',
    name: 'Before winter',
    createdAt: '2026-12-01T18:30:00Z',
    state: dashboard(['Winter']),
  };
  const goBack = async (phone: Device) => {
    await phone.more('snapshots');
    await phone.page.getByRole('button', { name: 'Restore Before winter' }).click();
    await phone.page.getByRole('button', { name: 'Restore', exact: true }).click();
  };

  test('going back to a snapshot keeps what was there, and offers Undo', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    server.snapshots = [WINTER];
    const phone = track(await Device.open(browser, server, { width: 390, height: 844 }));
    await phone.edit();
    await phone.renameOpenTab('An evening of work');
    await expect(phone.status).toHaveText('Saved');
    const kept = () => server.snapshots.map((s) => s.name);
    await expect.poll(kept).toEqual(['Before edit', 'Before winter']);
    await goBack(phone);
    await expect.poll(() => names(server)).toEqual(['Winter']);
    // It is safe before it is replaced, and does not depend on the undo steps of this page.
    expect(kept()).toEqual(['Before restore', 'Before edit', 'Before winter']);
    expect(JSON.stringify(server.snapshots[0].state)).toContain('An evening of work');
    const toast = phone.page.locator('.toast', { hasText: 'Snapshot restored' });
    await expect(toast).toContainText('"Before restore"');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => names(server)).toEqual(['An evening of work']);
  });

  test('going back to what is there already keeps nothing, and there is nothing to undo', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Winter']));
    server.snapshots = [WINTER];
    const phone = track(await Device.open(browser, server, { width: 390, height: 844 }));
    await phone.edit();
    await phone.more('snapshots');
    // Its words stay inside the button, on a phone as well.
    const save = phone.page.getByRole('button', { name: 'Save a snapshot' });
    expect(await save.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await phone.page.keyboard.press('Escape');
    await goBack(phone);
    await expect(phone.page.locator('.toast').last()).toContainText('It is the dashboard you have now.');
    expect(server.snapshots).toEqual([WINTER]);
    await expect(phone.page.locator('[data-testid="edit-undo"]')).toBeDisabled();
  });

  test('Snapshots asks the same in both lists, and every button says what it is for', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    server.snapshots = ['One', 'Two'].map((name) => ({
      id: name,
      name,
      createdAt: '2026-12-01T18:30:00Z',
      state: dashboard(['Home']),
    }));
    const desk = track(await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Attic']) } }));
    await desk.edit();
    await desk.more('snapshots');
    const button = (name: string) => desk.page.getByRole('button', { name, exact: true });
    for (const row of ['One', 'Two']) {
      await expect(button(`Restore ${row}`)).toHaveCount(1);
      await expect(button(`More for ${row}`)).toHaveCount(1);
    }
    await button('Restore One').click();
    await button('Restore Dashboard from this browser').click();
    await expect(desk.page.locator('.snap-row__confirm-text')).toHaveText([
      'Restore? This replaces the dashboard on every device.',
      'Restore? This replaces the dashboard on every device.',
    ]);
  });
});

test.describe('two people who set up a new Realm at the same time', () => {
  const foot = (device: Device) => device.page.locator('.ed-window__foot');
  const button = (device: Device, name: string) => foot(device).getByRole('button', { name, exact: true });

  const choose = (device: Device) =>
    device.page.getByRole('button', { name: 'From a template: Choose' }).click();

  test('the second one hears that there is a dashboard now, before anything is doubled', async ({
    browser,
  }) => {
    // Two windows full of live panes, which a busy machine draws slowly.
    test.slow();
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server));
    const phone = track(await Device.open(browser, server, { width: 390, height: 844 }));
    await choose(phone);
    await expect(foot(phone)).toContainText('1 tab');
    await choose(desk);
    await button(desk, 'Create').click();
    await expect.poll(() => names(server)?.length).toBe(1);

    // On a phone the window covers all of the page, so it is the window that says it.
    await expect(foot(phone)).toContainText('This dashboard was changed on another device.');
    await expect(foot(phone)).toContainText('This would add 1 tab');
    await expect(button(phone, 'Create')).toHaveCount(0);
    // Whoever has gone on can still change the choice.
    await button(phone, 'Go on').click();
    await expect(button(phone, 'Add these as well')).toBeVisible();
    await button(phone, 'Back').click();
    await button(phone, 'Show it').click();
    await expect(foot(phone)).toHaveCount(0);
    await phone.expectTabs(names(server)!);
    expect(server.revision).toBe(1);
  });

  test('whoever wants both gets both, and knows it', async ({ browser }) => {
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server));
    await choose(desk);
    await expect(button(desk, 'Create')).toBeVisible();
    server.storeFromElsewhere(dashboard(['Theirs']));
    await button(desk, 'Add these as well').click();
    await expect.poll(() => names(server)).toEqual(['Theirs', expect.any(String)]);
  });
});

test.describe('the first save', () => {
  test('a new install just saves its first edit', async ({ browser }) => {
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server));
    await desk.expectTabs(['Home']);
    await expect(desk.bar).toHaveCount(0);
    await desk.edit();
    await desk.renameOpenTab('Kitchen');
    await expect(desk.status).toHaveText('Saved');
    expect(names(server)).toEqual(['Kitchen']);
    // Nothing of it in the browser's own keys.
    expect(await desk.stored(LOCAL_KEY)).toBeNull();
    const wall = track(await Device.open(browser, server));
    await wall.expectTabs(['Kitchen']);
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

  test('a move without a connection waits for it, also through a reload', async ({ browser }) => {
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Mine']) } }));
    await expect(desk.bar).toBeVisible();
    const tabs = desk.page.locator('.tab-bar');
    const before = await tabs.boundingBox();
    await desk.disconnect();
    await expect(desk.page.locator('.shell__status')).toHaveText('offline');
    await desk.bar.getByRole('button').click();
    await expect(desk.bar).toHaveText(
      'This dashboard will be saved in Home Assistant when the connection is back.',
    );
    expect(await tabs.boundingBox()).toEqual(before);
    expect(server.revision).toBe(0);
    await desk.page.reload();
    await expect.poll(() => names(server)).toEqual(['Mine']);
    await expect(desk.page.locator('.toast', { hasText: 'Saved in Home Assistant' })).toBeVisible();
    await expect(desk.bar).toHaveCount(0);
  });

  test('another browser hears that its own dashboard made way, administrator or not', async ({ browser }) => {
    const server = new FakeRealmServer();
    const own = (tab: string) => ({ storage: { [LOCAL_KEY]: local([tab]) } });
    const desk = track(await Device.open(browser, server, own('Desk')));
    const kitchen = track(await Device.open(browser, server, own('Kitchen')));
    const kids = track(await Device.open(browser, server, { ...own('Kids'), admin: false }));
    await kitchen.expectTabs(['Kitchen']);
    await kids.expectTabs(['Kids']);
    await expect(desk.bar).toContainText('to show it on every device');
    await desk.bar.getByRole('button').click();

    for (const device of [kitchen, kids]) {
      await device.expectTabs(['Desk']);
      await expect(device.bar).toContainText('Yours is kept in this browser.');
    }
    // Nobody has to have seen it before the tablet reloads.
    await kitchen.page.reload();
    await expect(kitchen.bar).toContainText('Yours is kept in this browser.');
    await kitchen.bar.getByRole('button', { name: 'Open Snapshots' }).click();
    await expect(kitchen.page.getByRole('region', { name: 'Only in this browser' })).toContainText(
      'Dashboard from this browser',
    );
    await kitchen.page.getByRole('button', { name: 'Close', exact: true }).click();
    await kitchen.bar.getByRole('button', { name: 'Dismiss' }).click();
    await expect(kitchen.bar).toHaveCount(0);
    await kitchen.page.reload();
    await kitchen.expectTabs(['Desk']);
    await kitchen.page.waitForTimeout(500);
    await expect(kitchen.bar).toHaveCount(0);

    // No edit mode and no Snapshots window for this one, so a file.
    const download = kids.page.waitForEvent('download');
    await kids.bar.getByRole('button', { name: 'Export yours' }).click();
    const stream = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect(JSON.parse(Buffer.concat(chunks).toString())).toMatchObject({ tabs: [{ name: 'Kids' }] });
  });

  test('someone who is editing their own hears that the shared one is another dashboard', async ({
    browser,
  }) => {
    const server = new FakeRealmServer();
    const desk = track(await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Desk']) } }));
    const kitchen = track(
      await Device.open(browser, server, { storage: { [LOCAL_KEY]: local(['Kitchen']) } }),
    );
    await kitchen.edit();
    await kitchen.renameOpenTab('Kitchen new');
    await desk.bar.getByRole('button').click();
    await expect(kitchen.bar).toContainText('Another dashboard is now saved in Home Assistant');
    await kitchen.expectTabs(['Kitchen new']);
    await kitchen.done();
    await kitchen.expectTabs(['Desk']);
    await kitchen.bar.getByRole('button', { name: 'Open Snapshots' }).click();
    await kitchen.page.getByRole('button', { name: 'Restore Dashboard from this browser' }).click();
    await kitchen.page.getByRole('button', { name: 'Restore', exact: true }).click();
    await desk.expectTabs(['Kitchen new']);
    // Found and put back, so the message is done.
    await expect(kitchen.bar).toHaveCount(0);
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
    await expect(tablet.bar).toContainText('Yours is kept in this browser.');
    expect(everSaid(await tablet.frames(), /Attic|How do you want to start/)).toEqual([]);

    await tablet.edit();
    await tablet.more('snapshots');
    const group = tablet.page.getByRole('region', { name: 'Only in this browser' });
    await expect(group.locator('.snap-row__title')).toHaveText([
      'Dashboard from this browser',
      'Before summer',
    ]);
    await group.getByRole('button', { name: 'Restore Dashboard from this browser' }).click();
    await group.getByRole('button', { name: 'Restore', exact: true }).click();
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
    const text = await page.locator('.shell').innerText();
    // The demo has a page of samples as well. In a house there would be nothing on it.
    return { keys: keys.sort(), text: text.replace(/\s+showcase(?=\s)/i, '') };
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
      await expect(page.locator('.tab-bar__label')).toHaveText(
        page === devPage ? ['Home', 'Showcase'] : ['Home'],
      );
      await page.locator('[data-testid="edit-start"]').click();
      await page.getByRole('button', { name: 'Rename tab' }).click();
      await page.getByRole('textbox', { name: 'Name of the tab' }).fill('House');
      await page.keyboard.press('Enter');
      await page.locator('[data-testid="edit-more"]').click();
      await page.locator('[data-testid="edit-snapshots"]').click();
      await expect(page.getByText('Only in this browser')).toHaveCount(0);
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(page.locator('[data-testid="save-status"], [data-testid="storage-bar"]')).toHaveCount(0);
    }
    const expected = await look(devPage);
    expect(expected.keys).toEqual([LOCAL_KEY, LOCAL_SNAPSHOTS]);
    expect(await look(inHa.page)).toEqual(expected);
    expect(await look(oldHa.page)).toEqual(expected);

    const height = (page: Page) =>
      page.locator('[data-testid="edit-dock"]').evaluate((el) => el.getBoundingClientRect().height);
    expect(await height(inHa.page)).toBe(await height(devPage));

    await inHa.page.reload();
    await inHa.expectTabs(['House']);
    expect(everSaid(await inHa.frames(), /Waiting/)).toEqual([]);
    // The connection is none of its business either.
    await inHa.disconnect();
    await inHa.page.waitForTimeout(300);
    await expect(inHa.page.locator('.shell__status')).toHaveText('online');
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
    expect(everSaid(frames, /How do you want|Old local|Waiting/)).toEqual([]);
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
    expect(everSaid(frames, /How do you want|Showcase|Old local|Waiting/)).toEqual([]);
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

  test('a newer Realm that saves while a tablet is in use does not move its page', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const wall = track(await Device.open(browser, server, { admin: false }));
    const tile = wall.page.locator('[data-tile-id="home-temp"]');
    const before = await tile.boundingBox();
    server.storeFromElsewhere({ version: 99, tabs: [{ id: 'x', name: 'Future', items: [] }] });
    await expect(wall.bar).toContainText('This screen runs an older Realm');
    expect(await tile.boundingBox()).toEqual(before);
    await expect(wall.bar.getByRole('button', { name: 'Reload' })).toBeInViewport();
  });

  test('says offline, not online, while it waits without a connection', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    const desk = track(await Device.open(browser, server, { delay: 20_000 }));
    await desk.disconnect();
    await expect(desk.page.locator('.dashboard-hold')).toContainText('There is no connection right now');
    await expect(desk.page.locator('.shell__status')).toHaveText('offline');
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
    const toolbar = () => page.locator('[data-testid="edit-dock"]').boundingBox();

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
    expect(await tooSmall('.ed-window button')).toEqual([]);
    await phone.dialog.getByRole('button', { name: /^Keep mine/ }).click();
    await expect(phone.status).toHaveText('Saved');

    await phone.more('snapshots');
    await expect(page.locator('.snap-save')).toBeVisible();
    expect(await tooSmall('.ed-window button')).toEqual([]);
    expect(await sideways()).toBe(0);
  });

  test('a lost connection is a word, and everything in the top bar still fits', async ({ browser }) => {
    const server = new FakeRealmServer();
    server.storeFromElsewhere(dashboard(['Home']));
    for (const width of [360, 390, 480]) {
      const phone = track(await Device.open(browser, server, { width, height: 740 }));
      await phone.expectTabs(['Home']);
      // With Home Assistant's menu button in it, which takes the most room.
      await phone.page.evaluate(() => {
        const panel = document.querySelector('realm-panel') as HTMLElement & { narrow: boolean };
        panel.narrow = true;
      });
      await expect(phone.page.locator('.shell__menu')).toBeVisible();
      const status = phone.page.locator('.shell__status');
      const size = () => status.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(await size()).toBe(0);
      await phone.disconnect();
      await expect(status).toHaveText('offline');
      expect(await size()).toBeGreaterThanOrEqual(11);
      const header = await phone.page.locator('.shell__header').evaluate((el) => ({
        over: el.scrollWidth - el.clientWidth,
        ends: [...el.children].map((child) => child.getBoundingClientRect().right),
        cut: [...el.querySelectorAll('a')].filter((a) => a.scrollWidth > a.clientWidth).length,
      }));
      expect(header.over).toBe(0);
      expect(header.cut).toBe(0);
      expect(Math.max(...header.ends)).toBeLessThanOrEqual(width);
    }
  });
});

test('nothing the status line can say is cut off, at any width', async ({ browser }) => {
  const phases = ['offline', 'connecting', 'dirty', 'conflict', 'saving', 'saved'] as const;
  const problems = [
    null,
    'offline',
    'missing',
    'no-answer',
    'not-written',
    'outdated',
    'too-large',
    'invalid',
  ] as const;
  const texts = new Map<string, { label: string; detail?: string }>();
  for (const phase of phases) {
    for (const problem of problems) {
      for (const [unsaved, keepsEdits] of [
        [true, true],
        [true, false],
        [false, true],
        [false, false],
      ]) {
        const status = saveStatus({ phase, problem, unsaved, keepsEdits } as SyncState)!;
        texts.set(`${status.label} ${status.detail}`, status);
      }
    }
  }
  expect(texts.size).toBeGreaterThan(12);

  const server = new FakeRealmServer();
  server.storeFromElsewhere(dashboard(['Home']));
  const desk = track(await Device.open(browser, server));
  await desk.edit();
  await expect(desk.status).toHaveText('Saved');
  const cut: string[] = [];
  for (const width of [1440, 1280, 1152, 1024, 768, 390, 360]) {
    await desk.page.setViewportSize({ width, height: 800 });
    cut.push(
      ...(await desk.status.evaluate(
        (el, { list, at }) => {
          const now = el.innerHTML;
          const tooLong = list.filter(({ label, detail }) => {
            el.innerHTML = `<span class="save-status__label">${label}</span>${detail ? `, ${detail}` : ''}`;
            return el.scrollWidth > el.clientWidth;
          });
          el.innerHTML = now;
          return tooLong.map(({ label, detail }) => `${at}: ${label}, ${detail}`);
        },
        { list: [...texts.values()], at: width },
      )),
    );
  }
  expect(cut).toEqual([]);
});
