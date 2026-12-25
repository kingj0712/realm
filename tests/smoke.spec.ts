import { test, expect, type Page } from '@playwright/test';

// Realm renders inside an open Shadow DOM under <realm-panel>. Playwright's
// default CSS engine pierces open shadow roots, so locator() calls work as
// usual; we only need the helper below to wait for the panel itself to mount.
async function gotoFresh(page: Page, hash = '#/') {
  await page.addInitScript(() => {
    try {
      window.localStorage.clear();
    } catch {
      // storage can be unavailable in some sandboxes; tests still run
    }
  });
  await page.goto(`/${hash}`);
  // The panel custom element is upgraded as soon as the module evaluates.
  // Wait for its shadow root to host the REALM brand text before continuing.
  await expect(page.locator('text=REALM').first()).toBeVisible();
}

test.describe('Realm dashboard — smoke', () => {
  test('renders the app shell with Overview and Components nav links', async ({ page }) => {
    await gotoFresh(page);
    // Header chrome
    await expect(page.locator('.shell__mark')).toHaveText(/REALM/);
    await expect(page.locator('.shell__nav-link', { hasText: 'Overview' })).toBeVisible();
    await expect(page.locator('.shell__nav-link', { hasText: 'Components' })).toBeVisible();
  });

  test('fresh install shows Welcome and Showcase tabs', async ({ page }) => {
    await gotoFresh(page);
    const tabs = page.locator('.tab-bar__tab');
    await expect(tabs).toHaveCount(2);
    await expect(page.locator('.tab-bar__label', { hasText: 'Welcome' })).toBeVisible();
    await expect(page.locator('.tab-bar__label', { hasText: 'Showcase' })).toBeVisible();
  });

  test('Components route renders the static tile catalog', async ({ page }) => {
    await gotoFresh(page);
    await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
    // The components page lists tile sections with headings; just confirm
    // we're no longer on Overview by checking the active nav link.
    await expect(page.locator('.shell__nav-link--active', { hasText: 'Components' })).toBeVisible();
  });

  test('entering edit mode shows the dock, and More has everything else', async ({ page }) => {
    await gotoFresh(page);
    await page.locator('[data-testid="edit-start"]').click();
    const dock = page.locator('[data-testid="edit-dock"]');
    await expect(dock).toBeVisible();
    await expect(page.locator('.shell__editing')).toHaveText('Editing');
    for (const name of ['Undo', 'Redo', 'Add pane', 'More', 'Shortcuts']) {
      await expect(dock.getByRole('button', { name, exact: true })).toBeVisible();
    }
    // Done is where Edit was.
    await expect(page.locator('[data-testid="edit-done"]')).toHaveText('Done');
    await dock.getByRole('button', { name: 'More' }).click();
    const more = page.getByRole('dialog', { name: 'More' });
    await expect(more.getByRole('button')).toHaveText([
      'Templates',
      'Build from my home',
      'Replace devices',
      'Alarms of this tab',
      'Snapshots',
      'Export',
      'Import',
      'Reset dashboard',
    ]);
    // The keyboard is in it, and back on the button afterwards.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(more).toHaveCount(0);
    await expect(dock.getByRole('button', { name: 'More' })).toBeFocused();
  });

  test('keyboard E toggles edit mode', async ({ page }) => {
    await gotoFresh(page);
    await page.keyboard.press('e');
    await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
    await page.keyboard.press('e');
    await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
  });

  test('? lists the keys, and the single ones can be turned off', async ({ page }) => {
    await gotoFresh(page);
    await page.keyboard.press('e');
    await page.keyboard.press('?');
    const sheet = page.getByRole('dialog', { name: 'Shortcuts' });
    await expect(sheet).toContainText('Move, or trade places');
    await sheet.getByRole('checkbox', { name: /Single-key shortcuts/ }).uncheck();
    await page.keyboard.press('Escape');
    await page.keyboard.press('e');
    await page.keyboard.press('?');
    await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
    await expect(sheet).toHaveCount(0);
    // It is on again for the next one, from the dock.
    await page.locator('[data-testid="edit-help"]').click();
    await sheet.getByRole('checkbox', { name: /Single-key shortcuts/ }).check();
    await page.keyboard.press('Escape');
    await page.keyboard.press('e');
    await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
  });

  test('the panel to add from opens and closes', async ({ page }) => {
    await gotoFresh(page);
    await page.locator('[data-testid="edit-start"]').click();
    await page.locator('[data-testid="edit-add-tile"]').click();
    const panel = page.getByRole('region', { name: 'Add to the page' });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('tab')).toHaveText(['My home', 'Gallery']);
    await expect(panel.getByRole('searchbox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    // And the keyboard is where it was.
    await expect(page.locator('[data-testid="edit-add-tile"]')).toBeFocused();
  });

  for (const [what, title] of [
    ['templates', 'Templates'],
    ['snapshots', 'Snapshots'],
    ['remap', 'Replace devices'],
    ['build-from-ha', 'Build from my HA'],
    ['alarms', 'Alarms of this tab'],
  ]) {
    test(`More opens ${title}, and it closes`, async ({ page }) => {
      await gotoFresh(page);
      await page.locator('[data-testid="edit-start"]').click();
      await page.locator('[data-testid="edit-more"]').click();
      await page.locator(`[data-testid="edit-${what}"]`).click();
      await expect(page.locator('.tile-modal__title')).toHaveText(title);
      if (what === 'templates') {
        await expect(page.locator('.sample-browser__name', { hasText: 'Showcase' })).toBeVisible();
      }
      await page.locator('.tile-modal__close').click();
      await expect(page.locator('.tile-modal')).toHaveCount(0);
    });
  }

  test('clicking the Showcase tab swaps content and shows Showcase tiles', async ({ page }) => {
    await gotoFresh(page);
    await page.locator('.tab-bar__label', { hasText: 'Showcase' }).click();
    // Showcase opens with the "HOUSE STATUS" section (attention first), and
    // "ENVIRONMENT" follows it.
    await expect(page.locator('text=HOUSE STATUS').first()).toBeVisible();
    await expect(page.locator('text=ENVIRONMENT').first()).toBeVisible();
  });

  test('no top-level page error and Overview rendered', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => consoleErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    await gotoFresh(page);
    await expect(page.locator('.overview')).toBeVisible();
    // Filter known dev-only noise (Vite HMR, font CSP, etc.) — we only fail
    // on actual React/runtime errors.
    const real = consoleErrors.filter(
      (e) => !/preload|font|hmr|vite|google|favicon|net::err_|cors|sourcemap/i.test(e),
    );
    expect(real, real.join('\n')).toEqual([]);
  });
});

// Behavior that lives in components and CSS, where the unit tests (pure
// modules, plus a few panes in jsdom) cannot see it: real key events, real
// computed styles. Each case here guards a fix that once had no test at all,
// so removing the fix left every check green.
test.describe('pane behavior', () => {
  test('Enter and Space on a control inside a pane press the control, not the pane', async ({ page }) => {
    await gotoFresh(page, '#/components');
    const pane = page.locator('.tile', { hasText: 'Main Thermostat' }).first();
    const target = pane.locator('.stepper__value');
    const plus = pane.getByRole('button', { name: /^Raise/ });
    const modal = page.locator('.tile-modal');
    await expect(target).toHaveText(/^\d+/);
    const start = parseFloat(await target.innerText());

    // keydown bubbles from the button to the pane. The pane used to take it
    // as its own, cancel it and open the modal, so the setpoint never moved.
    await plus.focus();
    await page.keyboard.press('Enter');
    await expect(target).toHaveText(new RegExp(`^${start + 1}\\D`));
    await page.keyboard.press('Space');
    await expect(target).toHaveText(new RegExp(`^${start + 2}\\D`));
    await expect(modal).toHaveCount(0);

    // The same keys on the pane's own label, which is what opens it, still do.
    const opener = pane.getByRole('button', { name: 'Main Thermostat, details' });
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await opener.focus();
    await page.keyboard.press('Space');
    await expect(modal).toBeVisible();
  });

  test('reduced motion stops every looping animation', async ({ page }) => {
    // Elements (and their ::before / ::after) whose animation never ends.
    const looping = () =>
      page.evaluate(() => {
        const root = document.querySelector('realm-panel')!.shadowRoot!;
        const found = new Set<string>();
        for (const el of root.querySelectorAll('*')) {
          for (const pseudo of [null, '::before', '::after']) {
            const cs = getComputedStyle(el, pseudo);
            if (cs.animationName !== 'none' && cs.animationIterationCount.includes('infinite')) {
              found.add(`${el.getAttribute('class')}${pseudo ?? ''}: ${cs.animationName}`);
            }
          }
        }
        return [...found];
      });

    // The Components page has every pane type, the Showcase tab adds the
    // alarm state on real dashboard panes.
    await gotoFresh(page, '#/components');
    await expect(page.locator('.flow__dash').first()).toBeAttached();
    // Without the preference there are loops to find. This keeps the check
    // below honest: an empty list must mean "stopped", not "looked wrong".
    expect((await looping()).length).toBeGreaterThan(5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await looping()).toEqual([]);

    await page.goto('/#/');
    await page.locator('.tab-bar__label', { hasText: 'Showcase' }).click();
    await expect(page.locator('text=ENVIRONMENT').first()).toBeVisible();
    await expect(page.locator('.flow__dash').first()).toBeAttached();
    expect(await looping()).toEqual([]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect((await looping()).length).toBeGreaterThan(0);
  });

  test('units keep the case Home Assistant reports them in', async ({ page }) => {
    await gotoFresh(page, '#/components');
    await expect(page.locator('.hero .unit').first()).toBeVisible();
    // Every unit element on the page, by its class and computed transform.
    // Uppercase turned kWh into KWH and made mW and MW the same thing.
    const units = await page.evaluate(() => {
      const root = document.querySelector('realm-panel')!.shadowRoot!;
      return [...root.querySelectorAll('[class*="unit"]')].map((el) => ({
        cls: [...el.classList].find((c) => c.includes('unit')),
        transform: getComputedStyle(el).textTransform,
      }));
    });
    expect(units.map((u) => u.cls)).toContain('unit');
    expect(units.length).toBeGreaterThan(20);
    expect(units.filter((u) => u.transform !== 'none')).toEqual([]);
  });
});
