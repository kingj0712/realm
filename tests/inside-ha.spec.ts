import { test, expect } from '@playwright/test';
import { Device, FakeRealmServer, dashboard } from './fakeHa';

// Being a guest in somebody else's page. Home Assistant has a sidebar, keyboard
// shortcuts and an address bar of its own, and Realm has to get along with them.
// Each of these was wrong in a real Home Assistant (tests_ha/) while everything
// here was green, so they are repeated here, where they run every time.

type Panel = HTMLElement & { narrow: boolean; hass: Record<string, unknown> };

async function openDevice(browser: Parameters<typeof Device.open>[0], options = {}) {
  const server = new FakeRealmServer();
  server.storeFromElsewhere(dashboard(['Home']));
  const device = await Device.open(browser, server, options);
  await device.expectTabs(['Home']);
  return device;
}

test('the menu button is there when the sidebar is not, and asks Home Assistant for it', async ({
  browser,
}) => {
  const phone = await openDevice(browser, { width: 390, height: 844 });
  const { page } = phone;
  const button = page.getByRole('button', { name: 'Home Assistant menu' });
  await expect(button).toHaveCount(0);

  const set = (narrow: boolean, extra: Record<string, unknown> = {}) =>
    page.evaluate(
      ([isNarrow, more]) => {
        const panel = document.querySelector('realm-panel') as Panel;
        panel.hass = { ...panel.hass, dockedSidebar: 'docked', kioskMode: false, ...(more as object) };
        panel.narrow = isNarrow as boolean;
      },
      [narrow, extra] as const,
    );
  await set(false);
  await expect(button).toHaveCount(0);
  await set(false, { dockedSidebar: 'always_hidden' });
  await expect(button).toBeVisible();
  // Somebody took the sidebar away on purpose.
  await set(true, { kioskMode: true });
  await expect(button).toHaveCount(0);
  await set(true);
  await expect(button).toBeVisible();

  // Home Assistant listens outside the panel's shadow root.
  await page.evaluate(() => {
    document.querySelector('home-assistant')!.addEventListener('hass-toggle-menu', () => {
      document.title = 'asked';
    });
  });
  await button.click();
  await expect(page).toHaveTitle('asked');

  // Everything in the bar still fits.
  const bar = await page.locator('.shell__header').evaluate((el) => {
    const links = el.querySelector('.shell__nav')!;
    return {
      overflow: el.scrollWidth - el.clientWidth,
      linksCut: links.scrollWidth - links.clientWidth,
      ends: [...el.children].map((child) => child.getBoundingClientRect().right),
    };
  });
  expect(bar.overflow).toBe(0);
  expect(bar.linksCut).toBe(0);
  expect(Math.max(...bar.ends)).toBeLessThanOrEqual(390);
  await phone.close();
});

// The screen is 256px wider than what the dock is centered in. A test for each width: five
// pages in one is more than a busy machine loads in 30 seconds.
for (const width of [1366, 1600, 1920, 2400]) {
  test(`a notice of edit mode never lies on the dock, also beside a sidebar (${width}px)`, async ({
    browser,
  }) => {
    const desk = await openDevice(browser, { width, height: 900 });
    const { page } = desk;
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('home-assistant')!.style.cssText =
        'display: block; box-sizing: border-box; padding-left: 256px';
    });
    await desk.edit();
    const areApart = async () => {
      const notice = await page.locator('.toast').first().boundingBox();
      const dock = await page.locator('.edit-dock').boundingBox();
      if (!notice || !dock) return false;
      return notice.x >= dock.x + dock.width || notice.y + notice.height <= dock.y;
    };
    await page.locator('.pane-over').first().click();
    await page.keyboard.press('Delete');
    // The dock comes back a moment after a pane is gone, and moves over for the panel.
    await expect.poll(areApart).toBe(true);
    await page.locator('[data-testid="edit-add-tile"]').click();
    await expect(page.locator('.panel--add')).toBeVisible();
    await expect.poll(areApart).toBe(true);
    await desk.close();
  });
}

// What another device did is said over the dock. On a small laptop its button lay under the
// panel, and it is the only way to the question which of two versions to keep.
for (const [width, height] of [
  [1024, 768],
  [1180, 820],
  [1280, 720],
]) {
  test(`the notice of a conflict can be read and pressed beside the panel (${width}px)`, async ({
    browser,
  }) => {
    const desk = await openDevice(browser, { width, height });
    const { page } = desk;
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('home-assistant')!.style.cssText =
        'display: block; box-sizing: border-box; padding-left: 256px';
    });
    await desk.edit();
    await desk.disconnect();
    await desk.renameOpenTab('Mine');
    await page.locator('[data-testid="edit-add-tile"]').click();
    await expect(page.locator('.panel--add')).toBeVisible();
    desk.server.storeFromElsewhere(dashboard(['Theirs']));
    await desk.reconnect();
    await expect(desk.bar).toContainText('Your changes are not saved yet');
    const panel = (await page.locator('.panel--add').boundingBox())!;
    for (const what of [desk.bar, desk.dock]) {
      const box = (await what.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(256);
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x);
      // Nothing in it hangs out of it.
      expect(await what.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await desk.bar.getByRole('button', { name: 'Choose' }).click();
    await expect(desk.dialog).toBeVisible();
    await desk.close();
  });
}

test('pressing Realm in the sidebar goes back to the dashboard', async ({ browser }) => {
  const desk = await openDevice(browser);
  const { page } = desk;
  // What Home Assistant does when it opens a page.
  const go = (address: string) =>
    page.evaluate((to) => {
      history.pushState(null, '', to);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    }, address);
  const link = page.locator('.shell__nav-link--active');
  await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
  await expect(link).toHaveText('Components');
  await go('/tests/fake-ha.html');
  await expect(link).toHaveText('Overview');

  // On the way to another panel the address is not Realm's to touch.
  await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
  await expect(link).toHaveText('Components');
  await go('/history');
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/history');
  await desk.close();
});

test('E is for editing, and every other key is still for Home Assistant', async ({ browser }) => {
  const desk = await openDevice(browser);
  const { page } = desk;
  const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  // The way Home Assistant does it: on window, and saying that it has dealt with it.
  await page.evaluate(() => {
    const keys: string[] = [];
    (window as unknown as { heard: string[] }).heard = keys;
    window.addEventListener('keydown', (e) => {
      keys.push(e.key);
      e.preventDefault();
    });
  });
  // A new listener on window is behind Realm's anyway. In a real one it is in
  // front, because Home Assistant is there first, so put the panel back in.
  await page.evaluate(() => {
    window.fakeHa.closePanel();
    window.fakeHa.openPanel();
  });
  await desk.expectTabs(['Home']);
  await page.keyboard.press('e');
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
  await page.keyboard.press('c');
  expect(await heard()).toEqual(['c']);

  // With a dialog of Home Assistant's on top, E is not for Realm.
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.append(document.createElement('button'));
    document.body.append(dialog);
    dialog.showModal();
  });
  await page.keyboard.press('e');
  expect(await heard()).toEqual(['c', 'e']);
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
  await desk.close();
});

test('E reaches Home Assistant when this person cannot edit', async ({ browser }) => {
  const guest = await openDevice(browser, { admin: false });
  await guest.page.evaluate(() => {
    window.addEventListener('keydown', (e) => (document.title = e.key));
  });
  await guest.page.keyboard.press('e');
  await expect(guest.page).toHaveTitle('e');
  await guest.close();
});

test('a notch costs no extra height, and shows no strip of another color', async ({ browser }) => {
  const phone = await openDevice(browser, { width: 390, height: 844 });
  const { page } = phone;
  // Home Assistant's wrapper around the panel.
  await page.evaluate(() => {
    const root = document.documentElement;
    root.style.setProperty('--safe-area-inset-top', '47px');
    root.style.setProperty('--safe-area-inset-bottom', '34px');
    const wrapper = document.querySelector<HTMLElement>('home-assistant')!;
    wrapper.style.cssText =
      'box-sizing: border-box; padding-top: var(--safe-area-inset-top); padding-bottom: var(--safe-area-inset-bottom)';
    document.querySelector<HTMLElement>('realm-panel')!.style.minHeight = '0';
  });
  const box = await page.locator('.shell').boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  expect((await page.locator('.shell__header').boundingBox())!.y).toBe(47);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(844);

  // The top bar with Done stays, under the notch and not behind it.
  await phone.edit();
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('home-assistant')!.style.height = '3000px';
    document
      .querySelector('realm-panel')!
      .shadowRoot!.querySelector<HTMLElement>('.overview')!.style.minHeight = '2000px';
    window.scrollTo(0, 600);
  });
  // Neither the bar nor the dock goes under the notch or the strip at the bottom.
  await expect.poll(async () => Math.round((await page.locator('.shell__header').boundingBox())!.y)).toBe(47);
  const add = (await page.locator('[data-testid="edit-add-tile"]').boundingBox())!;
  expect(add.y + add.height).toBeLessThanOrEqual(844 - 34);
  await phone.close();
});
