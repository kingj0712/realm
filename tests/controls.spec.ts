import { test, expect, type Page } from '@playwright/test';

// The tap grammar of a pane with controls (visual-language.md 7.6), where only a
// real browser can see it: hit areas made of pseudo-elements, a finger that
// scrolls, a focus ring around a pane. The logic has unit tests beside the code.

type Pane = [id: string, type: string, w: number, h: number, props: Record<string, unknown>];

async function open(page: Page, panes: Pane[]) {
  let x = 0;
  const items = panes.map(([id, type, w, h, props]) => ({ id, type, x: (x += w) - w, y: 0, w, h, props }));
  await page.addInitScript((list) => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Panes', items: list }] }),
    );
  }, items);
  await page.goto('/#/');
  await expect(page.locator('.grid-tile')).toHaveCount(panes.length);
  await page.evaluate(() => document.fonts.ready);
}

const pane = (page: Page, id: string) => page.locator(`[data-tile-id="${id}"]`);
const boxOf = async (page: Page, id: string) => (await pane(page, id).boundingBox())!;

const PORCH: Pane = ['porch', 'ToggleTile', 3, 4, { entityId: 'switch.porch_light', icon: 'mdiPowerPlug' }];
const BLINDS: Pane = ['blinds', 'ButtonTile', 3, 8, { entityId: 'cover.bedroom_blinds' }];
const DIMMER: Pane = ['dimmer', 'SliderTile', 3, 8, { entityId: 'light.living_room_dimmer' }];

test.describe('tap grammar', () => {
  test('the whole left end of a short pane switches the lamp, the rest opens the details', async ({
    page,
  }) => {
    await open(page, [PORCH]);
    const word = pane(page, 'porch').locator('.hero-word');
    const box = await boxOf(page, 'porch');
    const corners = [
      [4, box.height - 4],
      [4, 32],
      [48, box.height - 4],
    ];
    for (const [i, [x, y]] of corners.entries()) {
      await page.mouse.click(box.x + x, box.y + y);
      await expect(word, `corner ${i}`).toHaveText(i % 2 ? 'Off' : 'On');
    }
    await expect(page.locator('.tile-modal')).toHaveCount(0);
    await page.mouse.click(box.x + 90, box.y + 45);
    await expect(page.locator('.tile-modal')).toBeVisible();
    await expect(word).toHaveText('On');
  });

  test('a near miss in the footer does nothing', async ({ page }) => {
    await open(page, [BLINDS]);
    const buttons = pane(page, 'blinds').locator('.btn');
    await expect(buttons).toHaveText(['Close', 'Open']);
    const [first, second] = [(await buttons.nth(0).boundingBox())!, (await buttons.nth(1).boundingBox())!];
    // Between the two, and 5px over one of them.
    await page.mouse.click((first.x + first.width + second.x) / 2, first.y + 16);
    await page.mouse.click(first.x + 40, first.y - 5);
    await page.waitForTimeout(200);
    await expect(page.locator('.tile-modal')).toHaveCount(0);
    await expect(pane(page, 'blinds').locator('.hero-word')).toHaveText('Open');
    await expect(buttons).toHaveCount(2);
    await buttons.nth(0).click();
    await expect(pane(page, 'blinds').locator('.hero-word')).toHaveText('Closed');
  });

  test('by keyboard: the label opens the pane, the ring goes around it, the controls follow', async ({
    page,
  }) => {
    await open(page, [PORCH]);
    const label = page.getByRole('button', { name: 'Porch Light, details' });
    await label.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(label).toBeFocused();
    await expect(pane(page, 'porch').locator('.tile')).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await expect(pane(page, 'porch').locator('.lamp')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(pane(page, 'porch').locator('.hero-word')).toHaveText('On');
    await expect(page.locator('.tile-modal')).toHaveCount(0);
    await label.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.tile-modal')).toBeVisible();
  });
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 500 }, hasTouch: true, isMobile: true });

  // A finger, in steps, so the browser gets to decide whether it is a scroll.
  async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
    const cdp = await page.context().newCDPSession(page);
    const at = (k: number) => [{ x: from.x + (dx * k) / 10, y: from.y + (dy * k) / 10 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let k = 1; k <= 10; k += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
  }

  test('a slider moves for a finger that takes the handle sideways, and for nothing else', async ({
    page,
  }) => {
    await open(page, [
      DIMMER,
      ['a', 'ValueTile', 3, 12, { entityId: 'sensor.outdoor_temperature' }],
      ['b', 'ValueTile', 3, 12, { entityId: 'sensor.outdoor_temperature' }],
      ['c', 'ValueTile', 3, 12, { entityId: 'sensor.outdoor_temperature' }],
    ]);
    const level = pane(page, 'dimmer').locator('.hero__num');
    const cap = pane(page, 'dimmer').locator('.slider__thumb');
    const center = async () => {
      const b = (await cap.boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    await expect(level).toHaveText('50');
    // A tap on the track.
    const start = await center();
    await page.touchscreen.tap(start.x + 45, start.y);
    await expect(level).toHaveText('50');
    // The page is scrolled by a finger that happened to land on the handle.
    await swipe(page, start, 6, -120);
    await expect(level).toHaveText('50');
    expect(await page.evaluate(() => window.scrollY + document.scrollingElement!.scrollTop)).toBeGreaterThan(
      0,
    );
    // On purpose.
    await swipe(page, await center(), 40, 4);
    await expect(level).not.toHaveText('50');
    await expect(page.locator('.tile-modal')).toHaveCount(0);
  });

  test('what can be pressed is at least 48px', async ({ page }) => {
    await open(page, [
      ['porch', 'ToggleTile', 3, 4, { entityId: 'switch.porch_light' }],
      BLINDS,
      ['dimmer', 'SliderTile', 3, 12, { entityId: 'light.living_room_dimmer' }],
    ]);
    // The box of a control with its ::after, which is where the extra px are.
    const small = await page.evaluate(() => {
      const root = document.querySelector('realm-panel')!.shadowRoot!;
      const pressable = root.querySelectorAll<HTMLElement>('.grid-tile :is(.lamp, .btn, .slider__thumb)');
      return [...pressable].flatMap((el) => {
        // The steps at the ends of a slider are only there when it is wide enough.
        if (el.offsetParent === null) return [];
        const after = getComputedStyle(el, '::after');
        const [w, h] = [parseFloat(after.width), parseFloat(after.height)];
        return Math.min(w, h) >= 47.5 ? [] : [`${el.className} ${w} x ${h}`];
      });
    });
    expect(small).toEqual([]);
  });
});
