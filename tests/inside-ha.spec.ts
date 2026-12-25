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
  const bar = await page.locator('.shell__header').evaluate((el) => ({
    overflow: el.scrollWidth - el.clientWidth,
    ends: [...el.children].map((child) => child.getBoundingClientRect().right),
  }));
  expect(bar.overflow).toBe(0);
  expect(Math.max(...bar.ends)).toBeLessThanOrEqual(390);
  await phone.close();
});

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
  await go('/history');
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/history');
  await desk.close();
});
