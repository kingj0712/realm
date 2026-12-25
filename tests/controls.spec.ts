import { test, expect, type Page } from '@playwright/test';

// The tap grammar of a pane with controls (visual-language.md 7.6), where only a
// real browser can see it: hit areas made of pseudo-elements, a finger that
// scrolls, a focus ring around a pane. The logic has unit tests beside the code.

type Pane = [id: string, type: string, w: number, h: number, props: Record<string, unknown>];

async function open(page: Page, panes: Pane[]) {
  // In rows, or Realm moves the ones off the page on opening, and says so over the last one.
  let [x, y] = [0, 0];
  const items = panes.map(([id, type, w, h, props]) => {
    if (x + w > 12) [x, y] = [0, y + 12];
    x += w;
    return { id, type, x: x - w, y, w, h, props };
  });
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
    await expect(buttons).toHaveText(['Open', 'Close']);
    const [first, second] = [(await buttons.nth(0).boundingBox())!, (await buttons.nth(1).boundingBox())!];
    // Between the two, and 5px over one of them.
    await page.mouse.click((first.x + first.width + second.x) / 2, first.y + 16);
    await page.mouse.click(first.x + 40, first.y - 5);
    await page.waitForTimeout(200);
    await expect(page.locator('.tile-modal')).toHaveCount(0);
    await expect(pane(page, 'blinds').locator('.hero-word')).toHaveText('Open');
    await expect(buttons).toHaveCount(2);
    await buttons.nth(1).click();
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

test.describe('focus', () => {
  // The rows of a list touch each other and their slot clips.
  test('the ring of the first and the last row of a list is whole', async ({ page }) => {
    await open(page, [
      ['todo', 'TodoListTile', 3, 8, { entityId: 'todo.house_chores' }],
      [
        'zones',
        'IrrigationTile',
        3,
        8,
        { zones: [1, 2, 3, 4].map((n) => ({ entityId: `switch.irrigation_zone_${n}`, label: `Zone ${n}` })) },
      ],
    ]);
    const cut = async (id: string, what: string, drawn: string) => {
      const all = pane(page, id).locator(what);
      const out: string[] = [];
      for (const at of [0, (await all.count()) - 1]) {
        await all.nth(at).focus();
        // Only the keyboard gets a ring.
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        out.push(
          ...(await all.nth(at).evaluate((el, sel) => {
            const on = sel === '' ? el : el.querySelector(sel)!;
            const style = getComputedStyle(on);
            const px = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
            const ring = on.getBoundingClientRect();
            const slot = el.closest('.list-slot')!.getBoundingClientRect();
            const inside =
              ring.left - px >= slot.left - 0.5 &&
              ring.right + px <= slot.right + 0.5 &&
              ring.top - px >= slot.top - 0.5 &&
              ring.bottom + px <= slot.bottom + 0.5;
            return style.outlineStyle === 'solid' && inside ? [] : [`${sel} ${style.outline} ${px}`];
          }, drawn)),
        );
      }
      return out;
    };
    expect(await cut('todo', '[role=checkbox]', '')).toEqual([]);
    expect(await cut('zones', '.switch', '.switch__track')).toEqual([]);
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

  // By way of these points, each an offset from where it landed.
  async function arc(page: Page, from: { x: number; y: number }, by: Array<[number, number]>) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Array<{ x: number; y: number }>) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at });
    await send('touchStart', [from]);
    let [x, y] = [0, 0];
    for (const [toX, toY] of by) {
      for (let k = 1; k <= 8; k += 1) {
        await send('touchMove', [
          { x: from.x + x + ((toX - x) * k) / 8, y: from.y + y + ((toY - y) * k) / 8 },
        ]);
        await page.waitForTimeout(16);
      }
      [x, y] = [toX, toY];
    }
    await send('touchEnd', []);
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
    // A thumb scrolls in an arc: it starts sideways, takes the handle with it and goes
    // on up. Let go up there, nothing has been asked for.
    await arc(page, await center(), [
      [8, 0],
      [24, -140],
    ]);
    await expect(level).toHaveText('50');
    // On purpose. The two scrolls have taken the handle to the edge of the screen: how
    // far they go is not the same on every system, and on CI it was past the edge.
    await page.evaluate(() => window.scrollTo(0, 0));
    await swipe(page, await center(), 40, 4);
    await expect(level).not.toHaveText('50');
    await expect(page.locator('.tile-modal')).toHaveCount(0);
  });

  test('a short light can be dimmed too, with the handle beside the lamp', async ({ page }) => {
    // A wall tablet: a quarter of 1280px.
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, [
      ['short', 'SliderTile', 3, 4, { entityId: 'light.living_room_dimmer', label: 'Counter lights' }],
    ]);
    const light = pane(page, 'short');
    const says = light.locator('.tile__word');
    await expect(says).toHaveText('50%');
    const cap = light.getByRole('slider', { name: 'Counter lights brightness' });
    const at = async () => (await cap.boundingBox())!;
    const b = await at();
    // The lamp is a press of its own, also a little beside it. Before the swipe: a finger of
    // the test ends in a fling, and Chromium takes the next tap for stopping that.
    const lamp = (await light.locator('.lamp').boundingBox())!;
    const tap = () => page.touchscreen.tap(lamp.x - 4, lamp.y + lamp.height + 6);
    await tap();
    await expect(says).toHaveText('Off');
    await tap();
    await expect(says).toHaveText('50%');

    // The handle glides back to where it was, and a finger has to land on it.
    await expect.poll(async () => Math.abs((await at()).x - b.x)).toBeLessThan(1);
    await swipe(page, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, 40, 2);
    await expect(says).toHaveText(/^(6|7)\d%$/);
    await expect(page.locator('.tile-modal')).toHaveCount(0);
  });

  test('one tap never opens the garage, wherever on the pane it lands', async ({ page }) => {
    await open(page, [['garage', 'ButtonTile', 3, 4, { entityId: 'cover.garage_door' }]]);
    const box = await boxOf(page, 'garage');
    const word = pane(page, 'garage').locator('.hero-word');
    for (const [x, y] of [
      [6, box.height - 8],
      [box.width / 2, box.height - 20],
      [24, 48],
    ]) {
      await page.touchscreen.tap(box.x + x, box.y + y);
      await page.waitForTimeout(150);
      await expect(word).toHaveText('Closed');
      await page.keyboard.press('Escape');
      await expect(page.locator('.tile-modal')).toHaveCount(0);
    }
    await pane(page, 'garage').locator('.btn').tap();
    await expect(page.locator('.confirm-modal__msg')).toHaveText('Open Garage Door?');
    await page.waitForTimeout(350);
    await page.locator('.confirm-modal__btn', { hasText: 'Open' }).tap();
    await expect(word).not.toHaveText('Closed');
  });

  test('what can be pressed is at least 48px', async ({ page }) => {
    await open(page, [
      ['porch', 'ToggleTile', 3, 4, { entityId: 'switch.porch_light' }],
      // A dimmer that is off: its handle would be right under its lamp.
      ['off', 'SliderTile', 3, 4, { entityId: 'light.basement_workshop' }],
      ['garage', 'ButtonTile', 3, 4, { entityId: 'cover.garage_door' }],
      ['shut', 'BlindsTile', 3, 4, { entityId: 'cover.office_blinds' }],
      ['room', 'SetpointTile', 3, 4, { entityId: 'climate.living_room' }],
      BLINDS,
      ['dimmer', 'SliderTile', 3, 12, { entityId: 'light.living_room_dimmer' }],
    ]);
    // What a finger really hits: from the middle of each control outward for as long as
    // the browser says it is still that control. The size of its box says nothing about
    // what lies on top of it.
    const small = await page.evaluate(() => {
      const root = document.querySelector('realm-panel')!.shadowRoot!;
      const pressable = root.querySelectorAll<HTMLElement>('.grid-tile :is(.lamp, .btn, .slider__thumb)');
      return [...pressable].flatMap((el) => {
        // The steps at the ends of a slider are only there when it is wide enough.
        if (el.offsetParent === null) return [];
        el.scrollIntoView({ block: 'center' });
        const box = el.getBoundingClientRect();
        const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
        const mine = (x: number, y: number) => {
          const hit = root.elementFromPoint(x, y);
          return hit != null && el.contains(hit);
        };
        const reach = (dx: number, dy: number) => {
          let n = 0;
          while (n < 60 && mine(cx + dx * (n + 1), cy + dy * (n + 1))) n += 1;
          return n;
        };
        const [w, h] = [reach(-1, 0) + reach(1, 0) + 1, reach(0, -1) + reach(0, 1) + 1];
        return Math.min(w, h) >= 47 ? [] : [`${el.className} ${w} x ${h}`];
      });
    });
    expect(small).toEqual([]);
  });
});
