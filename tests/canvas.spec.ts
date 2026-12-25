import { test, expect, type CDPSession, type Locator, type Page } from '@playwright/test';

// The canvas of edit mode with a real mouse, a real finger and a real keyboard. Where a
// thing lands is worked out in src/edit/canvas/landing.ts and tried there with thousands
// of layouts; here it is about the hand: what it holds, what it sees, what it gets.

interface Item {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
  layouts?: Record<string, { x: number; y: number; w: number; h: number }>;
}
const KEY = 'realm:layout:overview';

const pane = (id: string, x: number, y: number, w = 3, h = 4, more: Partial<Item> = {}): Item => ({
  id,
  type: 'ValueTile',
  x,
  y,
  w,
  h,
  props: { entityId: 'sensor.outdoor_temperature', label: id },
  ...more,
});
const header = (id: string, y: number): Item =>
  pane(id, 0, y, 12, 2, { type: 'HeaderTile', props: { text: id } });

// Two sections. In the first one a place is free, the second one is full.
//   Climate   one   two   three  .
//   Machines  tall  door  lamp   big
//             tall  wide  wide   big
const HOUSE: Item[] = [
  header('Climate', 0),
  pane('one', 0, 2),
  pane('two', 3, 2),
  pane('three', 6, 2),
  header('Machines', 6),
  pane('tall', 0, 8, 3, 8),
  pane('door', 3, 8, 3, 4, { type: 'ToggleTile', props: { entityId: 'switch.porch_light', label: 'door' } }),
  pane('lamp', 6, 8),
  pane('big', 9, 8, 3, 8),
  pane('wide', 3, 12, 6, 4),
];

async function open(
  page: Page,
  { items = HOUSE, width = 1440, height = 900, tabs = ['Home', 'Garage'] } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.evaluate(
    ([key, state]) => {
      localStorage.clear();
      localStorage.setItem(key as string, JSON.stringify(state));
    },
    [
      KEY,
      {
        version: 5,
        activeTabId: 't0',
        tabs: tabs.map((name, i) => ({ id: `t${i}`, name, items: i === 0 ? items : [], alarmEntities: [] })),
      },
    ] as const,
  );
  await page.reload();
  await expect(page.locator('.tab-bar__label')).toHaveText(tabs);
  await expect(page.locator(width < 932 ? '.shell__main' : '[data-tile-id]').first()).toBeVisible();
}
const edit = async (page: Page) => {
  await page.locator('[data-testid="edit-start"]').click();
  await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
};

const saved = (page: Page, tab = 0): Promise<Item[]> =>
  page.evaluate(
    ([key, n]) => JSON.parse(localStorage.getItem(key as string)!).tabs[n as number].items,
    [KEY, tab],
  );
const placeOf = async (page: Page, id: string) => {
  const item = (await saved(page)).find((it) => it.id === id);
  return item && [item.x, item.y, item.w, item.h];
};
const tile = (page: Page, id: string) => page.locator(`[data-tile-id="${id}"]`);
const middle = async (what: Locator): Promise<[number, number]> => {
  const box = (await what.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
// Pick it up and bring it there, and keep hold of it.
async function hold(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 6, from[1] + 2);
  await page.mouse.move(...to, { steps: 8 });
}
const says = (page: Page) => page.locator('.pane-says');
const settled = (page: Page) => expect(page.locator('[data-lifted]')).toHaveCount(0);
const undo = async (page: Page) => page.keyboard.press('Control+z');

// A real finger, by way of the browser's own input.
const touch = (client: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
  client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
  });
async function slide(client: CDPSession, from: [number, number], to: [number, number]) {
  for (let i = 1; i <= 10; i++) {
    await touch(client, 'touchMove', [
      from[0] + ((to[0] - from[0]) * i) / 10,
      from[1] + ((to[1] - from[1]) * i) / 10,
    ]);
  }
}

test.describe('edit mode starts', () => {
  for (const [name, width, sidebar] of [
    ['on a desktop', 1440, 0],
    ['beside the sidebar of Home Assistant', 1440, 256],
    ['on a tablet', 1100, 0],
  ] as const) {
    test(`and nothing moves, ${name}`, async ({ page }) => {
      await open(page, { width });
      await page.addStyleTag({
        content: `realm-panel { margin-left: ${sidebar}px; width: calc(100% - ${sidebar}px) !important; }`,
      });
      await page.waitForTimeout(300);
      const look = () =>
        page.evaluate(() => {
          const root = document.querySelector('realm-panel')!.shadowRoot!;
          const what = '[data-tile-id], .tab-bar__label, .shell__mark, .shell__edit-toggle, .shell__status';
          return [...root.querySelectorAll(what)].map((el) => {
            const { x, y, width: w, height: h } = el.getBoundingClientRect();
            return [el.className.split(' ')[0], x, y, w, h];
          });
        });
      const before = await look();
      await edit(page);
      await page.waitForTimeout(300);
      expect(await look()).toEqual(before);
      // And with a pane selected, no pane gets another size.
      await tile(page, 'one').click();
      const size = await tile(page, 'one').boundingBox();
      await page.waitForTimeout(400);
      expect((await tile(page, 'one').boundingBox())!.width).toBe(size!.width);
      await page.locator('[data-testid="edit-done"]').click();
      await page.waitForTimeout(300);
      expect(await look()).toEqual(before);
    });
  }

  test('Done stays on screen on a long page, and the dock covers no pane at its end', async ({ page }) => {
    const long = Array.from({ length: 12 }, (_, i) => pane(`p${i}`, 0, i * 8, 3, 8));
    await open(page, { items: long });
    await edit(page);
    await page.evaluate(() => window.scrollTo(0, 99_999));
    await expect(page.locator('[data-testid="edit-done"]')).toBeInViewport();
    const last = (await tile(page, 'p11').boundingBox())!;
    const dock = (await page.locator('[data-testid="edit-dock"]').boundingBox())!;
    expect(dock.y).toBeGreaterThan(last.y + last.height);
  });

  test('and no pane sends a command, by mouse or by keyboard', async ({ page }) => {
    await open(page);
    const lamp = tile(page, 'door').locator('.lamp');
    const state = () => lamp.getAttribute('aria-pressed');
    const was = await state();
    await edit(page);
    await page.mouse.click(...(await middle(lamp)));
    await expect(tile(page, 'door')).toHaveClass(/grid-tile--selected/);
    // Tab only stops at panes, never at what is in them.
    await page.keyboard.press('Escape');
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => {
          const at = document.querySelector('realm-panel')!.shadowRoot!.activeElement;
          return at?.closest('.pane') !== null && at !== null;
        }),
      ).toBe(false);
    }
    await page.locator('[data-testid="edit-done"]').click();
    expect(await state()).toBe(was);
    // It does when nobody is editing, so the test is looking at the right thing.
    await lamp.click();
    await expect.poll(state).not.toBe(was);
  });
});

test.describe('dragging', () => {
  test('to a free place, and nothing else moves until it is let go', async ({ page }) => {
    await open(page);
    await edit(page);
    const others = async () =>
      Promise.all(['two', 'three', 'tall', 'wide'].map((id) => tile(page, id).boundingBox()));
    const before = await others();
    const from = await middle(tile(page, 'one'));
    // A bit beside it: near enough is good enough.
    await hold(page, from, [from[0] + 3 * 344 + 24, from[1] + 18]);
    await expect(says(page)).toHaveText('Small');
    await expect(page.locator('.landing--free')).toHaveCount(1);
    await expect(page.locator('.landing--ghost')).toHaveCount(1);
    expect(await others()).toEqual(before);
    // The dock lies where the page scrolls, so it is out of the way.
    await expect(page.locator('.edit-dock-place')).toHaveCSS('opacity', '0');
    expect(await placeOf(page, 'one')).toEqual([0, 2, 3, 4]);

    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([9, 2, 3, 4]);
    expect(await others()).toEqual(before);
    await expect(tile(page, 'one')).toHaveClass(/grid-tile--selected/);
    await expect(page.locator('.edit-dock-place')).toHaveCSS('opacity', '1');
    await undo(page);
    expect(await placeOf(page, 'one')).toEqual([0, 2, 3, 4]);
  });

  test('two panes trade places as one undo step', async ({ page }) => {
    await open(page);
    await edit(page);
    await hold(page, await middle(tile(page, 'one')), await middle(tile(page, 'lamp')));
    await expect(says(page)).toHaveText('Swap with lamp');
    await expect(page.locator('.landing--swap')).toHaveCount(2);
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([6, 8, 3, 4]);
    expect(await placeOf(page, 'lamp')).toEqual([0, 2, 3, 4]);
    await undo(page);
    expect(await placeOf(page, 'one')).toEqual([0, 2, 3, 4]);
    expect(await placeOf(page, 'lamp')).toEqual([6, 8, 3, 4]);
  });

  test('over a pane of another size it goes between two bands, and not into its place', async ({ page }) => {
    await open(page);
    await edit(page);
    // A trade would leave a hole of three quarters where the big one stood.
    await hold(page, await middle(tile(page, 'one')), await middle(tile(page, 'tall')));
    await expect(says(page)).toHaveText('New row');
    await expect(page.locator('.landing--swap')).toHaveCount(0);
    await page.mouse.up();
    await settled(page);
    expect((await placeOf(page, 'tall'))![3]).toBe(8);
    expect(await placeOf(page, 'two')).toEqual([3, 2, 3, 4]);
    await undo(page);
    expect(await saved(page)).toEqual(HOUSE);
  });

  test('let go over its own place, it glides home and nothing is saved', async ({ page }) => {
    await open(page);
    await edit(page);
    const home = await tile(page, 'one').boundingBox();
    const before = await saved(page);
    const [x, y] = await middle(tile(page, 'one'));
    await hold(page, [x, y], [x + 16, y + 34]);
    await expect(says(page)).toHaveText('Small');
    // Watched from inside: from here it would be home again before the first look.
    await tile(page, 'one')
      .locator('.pane')
      .evaluate((el) => {
        const trail: number[] = [];
        Object.assign(window, { trail });
        const look = () => {
          trail.push(Math.round(el.getBoundingClientRect().y));
          if (trail.length < 600) requestAnimationFrame(look);
        };
        look();
      });
    await page.mouse.up();
    await settled(page);
    // It glides, it is not there at once.
    const trail = await page.evaluate(() => (window as unknown as { trail: number[] }).trail);
    const between = trail.filter((at) => at < trail[0] - 2 && at > home!.y + 2);
    expect(between.length).toBeGreaterThan(0);
    // The last step of the glide is still to come when nothing is held any more.
    await expect.poll(() => tile(page, 'one').locator('.pane').boundingBox()).toEqual(home);
    expect(await saved(page)).toEqual(before);
  });

  test('says where the other one went when that is off the screen', async ({ page }) => {
    const far = Array.from({ length: 12 }, (_, i) => pane(`row ${i}`, 0, 16 + i * 4, 12, 4));
    await open(page, { items: [...HOUSE, ...far, pane('last', 0, 64)] });
    await edit(page);
    await page.mouse.wheel(0, 3000);
    await expect(tile(page, 'last')).toBeInViewport();
    const [x, y] = await middle(tile(page, 'last'));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 6, y - 8);
    await page.mouse.move(x, 70, { steps: 4 });
    // The page comes along until the first section is there.
    await expect(tile(page, 'one')).toBeInViewport({ timeout: 15_000 });
    await expect.poll(() => page.locator('.shell__main').evaluate(() => scrollY)).toBeLessThan(4);
    await page.mouse.move(...(await middle(tile(page, 'one'))), { steps: 4 });
    await expect(says(page)).toHaveText('Swap with one');
    await page.mouse.up();
    await expect(page.locator('.toast__title')).toHaveText('one is now under Machines');
    await page.locator('.toast__action').click();
    expect(await placeOf(page, 'one')).toEqual([0, 2, 3, 4]);
  });

  test('Escape puts it back, and is not heard by anything else', async ({ page }) => {
    await open(page);
    await edit(page);
    const before = await saved(page);
    const from = await middle(tile(page, 'one'));
    await hold(page, from, await middle(tile(page, 'lamp')));
    await page.mouse.move(from[0] + 40, from[1] + 10);
    await page.keyboard.press('Escape');
    await expect(says(page)).toHaveCount(0);
    await settled(page);
    // The button was still down, and letting go of it is not a press on what is there.
    await page.mouse.up();
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid="pane-panel"]')).toHaveCount(0);
    expect(await saved(page)).toEqual(before);
    await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
  });

  test('onto a header opens a row there', async ({ page }) => {
    await open(page);
    await edit(page);
    const line = (await tile(page, 'Machines').boundingBox())!;
    await hold(page, await middle(tile(page, 'lamp')), [line.x + 900, line.y + 8]);
    await expect(says(page)).toHaveText('New row');
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'lamp')).toEqual([6, 6, 3, 4]);
    expect(await placeOf(page, 'Machines')).toEqual([0, 10, 12, 2]);
    expect(await placeOf(page, 'wide')).toEqual([3, 16, 6, 4]);
    await undo(page);
    expect(await saved(page)).toEqual(HOUSE);
  });

  test('a header takes its section along', async ({ page }) => {
    await open(page);
    await edit(page);
    const from = (await tile(page, 'Machines').boundingBox())!;
    const to = (await tile(page, 'Climate').boundingBox())!;
    await hold(page, [from.x + 200, from.y + 30], [to.x + 200, to.y + 10]);
    await expect(says(page)).toHaveText('Before Climate, with 5 panes');
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'Machines')).toEqual([0, 0, 12, 2]);
    expect(await placeOf(page, 'big')).toEqual([9, 2, 3, 8]);
    expect(await placeOf(page, 'Climate')).toEqual([0, 10, 12, 2]);
    await undo(page);
    expect(await saved(page)).toEqual(HOUSE);
  });

  test('the page scrolls at its edge, and the pane stays in the hand', async ({ page }) => {
    const long = Array.from({ length: 16 }, (_, i) => pane(`p${i}`, 0, i * 8, 3, 8));
    await open(page, { items: long, height: 700 });
    await edit(page);
    const from = await middle(tile(page, 'p1'));
    await hold(page, from, [from[0] + 344, 690]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(900);
    const held = (await tile(page, 'p1').locator('.pane').boundingBox())!;
    expect(Math.abs(held.y + held.height / 2 - 690)).toBeLessThan(6);
    // Away from the edge it stops.
    await page.mouse.move(from[0] + 344, 380, { steps: 3 });
    const y = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    await page.mouse.up();
    await settled(page);
    const [x, row] = (await placeOf(page, 'p1'))!;
    expect(x).toBe(3);
    expect(row).toBeGreaterThan(30);
  });

  test('over the right edge the page does not get wider', async ({ page }) => {
    await open(page);
    await edit(page);
    await hold(page, await middle(tile(page, 'big')), [1430, 500]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBe(0);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });
});

test.describe('resizing', () => {
  const corner = async (page: Page, id: string): Promise<[number, number]> => {
    const box = (await tile(page, id).boundingBox())!;
    return [box.x + box.width - 8, box.y + box.height - 8];
  };

  test('snaps to the sizes of the pane, and says which in words', async ({ page }) => {
    await open(page, { items: [pane('one', 0, 0), pane('two', 9, 0)] });
    await edit(page);
    const from = await corner(page, 'one');
    await hold(page, from, [from[0] + 20, from[1] + 80]);
    const badge = page.locator('.size-badge');
    await expect(badge).toHaveText('Medium, 336 x 216');
    // The sizes it can get from here: medium, wide and large.
    await expect(page.locator('.landing--size')).toHaveCount(3);
    await page.mouse.move(from[0] + 260, from[1] + 90, { steps: 5 });
    await expect(badge).toHaveText('Large, 680 x 216');
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([0, 0, 6, 8]);
    await undo(page);
    expect(await placeOf(page, 'one')).toEqual([0, 0, 3, 4]);
  });

  test('stops at a neighbor and says what there is no room for', async ({ page }) => {
    await open(page);
    await edit(page);
    const from = await corner(page, 'one');
    await hold(page, from, [from[0] + 260, from[1]]);
    await expect(page.locator('.size-badge')).toHaveText('No room for Wide');
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([0, 2, 3, 4]);
  });

  test('with Alt it takes any size, but none that is too small', async ({ page }) => {
    await open(page, { items: [pane('one', 0, 0), pane('two', 9, 0)] });
    await edit(page);
    const from = await corner(page, 'one');
    await hold(page, from, [from[0] + 115, from[1] + 56]);
    await page.keyboard.down('Alt');
    await expect(page.locator('.size-badge')).toHaveText('Own size, 451 x 160');
    await page.mouse.move(from[0] - 150, from[1] - 30, { steps: 3 });
    await expect(page.locator('.size-badge')).toHaveText('Too small for this pane');
    await page.mouse.move(from[0] + 115, from[1] + 56, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([0, 0, 4, 6]);
  });

  test('an edge changes one side only', async ({ page }) => {
    await open(page, { items: [pane('one', 0, 0)] });
    await edit(page);
    await tile(page, 'one').click();
    await page.keyboard.press('Escape');
    const box = (await tile(page, 'one').boundingBox())!;
    await hold(
      page,
      [box.x + box.width / 2, box.y + box.height - 2],
      [box.x + box.width / 2 + 300, box.y + box.height + 90],
    );
    await page.mouse.up();
    await settled(page);
    expect(await placeOf(page, 'one')).toEqual([0, 0, 3, 8]);
  });
});

test.describe('several panes', () => {
  test('Shift and a press adds one, and they move together', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'two').click();
    await tile(page, 'three').click({ modifiers: ['Shift'] });
    await expect(page.locator('[data-testid="pane-bar"]')).toContainText('2 panes');
    // Several have no fields to show.
    await expect(page.locator('[data-testid="pane-panel"]')).toHaveCount(0);
    const from = await middle(tile(page, 'two'));
    await hold(page, from, [from[0] + 344, from[1]]);
    await expect(says(page)).toHaveText('2 panes');
    await page.mouse.up();
    await settled(page);
    expect([await placeOf(page, 'two'), await placeOf(page, 'three')]).toEqual([
      [6, 2, 3, 4],
      [9, 2, 3, 4],
    ]);
    await undo(page);
    expect(await saved(page)).toEqual(HOUSE);
  });

  test('a box around them selects them, and a press beside them lets go', async ({ page }) => {
    await open(page);
    await edit(page);
    // From the free place in the first section, to the left.
    const last = (await tile(page, 'three').boundingBox())!;
    const first = (await tile(page, 'two').boundingBox())!;
    await hold(page, [last.x + last.width + 200, last.y + 90], [first.x + first.width / 2, first.y + 20]);
    await expect(page.locator('.mark-box')).toBeVisible();
    await expect(page.locator('.grid-tile--selected')).toHaveCount(2);
    await page.mouse.up();
    await expect(page.locator('.grid-tile--selected')).toHaveCount(2);
    await page.keyboard.press('Delete');
    await expect(page.locator('.toast__title')).toHaveText('Deleted 2 panes');
    await page.locator('.toast__action').click();
    expect(await saved(page)).toEqual(HOUSE);
    await tile(page, 'one').click();
    // The panel is over that place; Escape closes it first and keeps the selection.
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="pane-panel"]')).toHaveCount(0);
    await expect(page.locator('.grid-tile--selected')).toHaveCount(1);
    await page.mouse.click(last.x + last.width + 200, last.y + 50);
    await expect(page.locator('.grid-tile--selected')).toHaveCount(0);
  });
});

// The panel lies over the right third of a laptop, and what somebody needs next may not be
// under it. Asked of the browser: what is on top in the middle of it?
const isOnTop = (what: Locator) =>
  what.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    const root = el.getRootNode() as ShadowRoot;
    const hit = root.elementFromPoint(left + width / 2, top + height / 2);
    return hit !== null && (el === hit || el.contains(hit) || hit.contains(el));
  });

test('an empty tab begins at the top, also after a long one', async ({ page }) => {
  const long = Array.from({ length: 30 }, (_, i) => pane(`p${i}`, 0, i * 4, 12, 4));
  await open(page, { items: long });
  await edit(page);
  const first = page.getByRole('button', { name: 'Add the first pane' });
  const isAtTop = async () => (await first.boundingBox())!.y < 200;
  await page.locator('.tab-bar__label', { hasText: 'Garage' }).click();
  expect(await isAtTop()).toBe(true);
  await page.locator('.tab-bar__label', { hasText: 'Home' }).click();
  await expect(tile(page, 'p0')).toBeVisible();
  await page.getByRole('button', { name: 'Add tab' }).click();
  expect(await isAtTop()).toBe(true);
  // And something can still be dropped on it, and taken away again.
  await first.click();
  await page.getByRole('searchbox', { name: 'Search your home' }).fill('oil');
  await page.locator('.panel--add .hrow__add').first().click({ force: true });
  await expect(page.locator('[data-tile-id]')).toHaveCount(1);
  await undo(page);
  await expect(first).toBeVisible();
  expect(await isAtTop()).toBe(true);
});

test.describe('beside the open panel', () => {
  for (const width of [1280, 1440, 1920]) {
    test(`the bar of a section can be pressed (${width}px)`, async ({ page }) => {
      await open(page, { width });
      await edit(page);
      await tile(page, 'Climate').click();
      await expect(page.locator('[data-testid="pane-panel"]')).toBeVisible();
      const bar = page.locator('[data-testid="pane-bar"]');
      for (const name of ['Move', 'Duplicate', 'More']) {
        await expect.poll(() => isOnTop(bar.getByRole('button', { name }))).toBe(true);
      }
      // Without the panel it stands at the end of the title, as ever.
      await page.keyboard.press('Escape');
      await expect
        .poll(async () => {
          const title = (await tile(page, 'Climate').boundingBox())!;
          const box = (await bar.boundingBox())!;
          return Math.abs(box.x + box.width - title.x - title.width);
        })
        .toBeLessThan(2);
    });
  }

  test('the pane the keyboard goes to is seen', async ({ page }) => {
    await open(page);
    await edit(page);
    await page.locator('[data-hold="one"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="pane-panel"]')).toBeVisible();
    await page.locator('[data-hold="wide"]').focus();
    // Back in reading order, by way of the two at the right edge of the page.
    for (const id of ['big', 'lamp']) {
      await page.keyboard.press('Shift+Tab');
      await expect(page.locator(`[data-hold="${id}"]`)).toBeFocused();
      await expect.poll(() => isOnTop(page.locator(`[data-hold="${id}"]`))).toBe(true);
    }
  });

  test('on a wide screen the tabs go along with the page', async ({ page }) => {
    await open(page, { width: 1920, height: 1080 });
    await edit(page);
    const left = async (selector: string) => (await page.locator(selector).first().boundingBox())!.x;
    const apart = async () => (await left('.tab-bar')) - (await left('.dashboard-canvas'));
    const before = await left('.tab-bar');
    expect(await apart()).toBeCloseTo(0, 0);
    await page.locator('[data-testid="edit-add-tile"]').click();
    await expect.poll(async () => before - (await left('.dashboard-canvas'))).toBeGreaterThan(100);
    await expect.poll(apart).toBeCloseTo(0, 0);
    await page.keyboard.press('Escape');
    await expect.poll(() => left('.tab-bar')).toBeCloseTo(before, 0);
  });
});

test('a box can begin in the margin of the page, and a press there lets go', async ({ page }) => {
  await open(page, { width: 1920, height: 1000 });
  await edit(page);
  const grid = (await page.locator('.dashboard-canvas').boundingBox())!;
  const selected = page.locator('.grid-tile--selected');
  for (const x of [grid.x - 12, grid.x / 2, grid.x + grid.width + 12]) {
    await hold(page, [x, grid.y + 80], [grid.x + grid.width / 2, grid.y + 140]);
    await expect(page.locator('.mark-box')).toBeVisible();
    await page.mouse.up();
    expect(await selected.count()).toBeGreaterThan(0);
    // What was pressed on the way is not marked as text.
    expect(await page.evaluate(() => String(window.getSelection()))).toBe('');
    await page.mouse.click(grid.x / 2, grid.y + 300);
    await expect(selected).toHaveCount(0);
  }
  expect(await saved(page)).toEqual(HOUSE);
});

// The browser gives the click to whatever holds both ends of a press, and that is the page.
test('a press that began in the settings lets go of nothing when it ends on the page', async ({ page }) => {
  await open(page);
  await edit(page);
  await tile(page, 'one').click();
  const panel = page.locator('[data-testid="pane-panel"]');
  const name = panel.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toBeVisible();
  // The page may still be stepping aside.
  await page.waitForTimeout(300);
  const field = (await name.boundingBox())!;
  const edge = (await panel.boundingBox())!.x;
  await hold(page, [field.x + field.width - 10, field.y + field.height / 2], [edge - 20, field.y + 4]);
  await page.mouse.up();
  await expect(page.locator('.grid-tile--selected')).toHaveCount(1);
  await page.keyboard.type('Heating');
  await expect(name).toHaveValue('Heating');
});

test.describe('everything a drag does, by a press', () => {
  const choose = async (page: Page, menu: 'move' | 'size' | 'more', ...names: string[]) => {
    await page.locator(`[data-testid="pane-${menu}"]`).click();
    for (const name of names) {
      await page.locator('.ed-popover').getByRole('button', { name, exact: true }).click();
    }
  };

  test('Move: the arrows, another section, another tab, another pane', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'three').click();
    await choose(page, 'move', 'Move right');
    expect(await placeOf(page, 'three')).toEqual([7, 2, 3, 4]);
    // It stays open: one press is seldom enough.
    await page.getByRole('button', { name: 'Move right' }).click();
    await page.getByRole('button', { name: 'Move right' }).click();
    expect(await placeOf(page, 'three')).toEqual([9, 2, 3, 4]);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="pane-move"]')).toBeFocused();

    await choose(page, 'move', 'To section', 'Machines');
    // It is full, so it gets a row at its end.
    expect(await placeOf(page, 'three')).toEqual([0, 16, 3, 4]);

    await choose(page, 'move', 'Swap with...');
    await expect(page.locator('.edit-dock__asks')).toHaveText('Press the pane that trades places with three');
    await expect(page.locator('.pane-over.is-partner')).toHaveCount(5);
    await tile(page, 'one').click();
    expect(await placeOf(page, 'three')).toEqual([0, 2, 3, 4]);
    expect(await placeOf(page, 'one')).toEqual([0, 16, 3, 4]);

    await choose(page, 'move', 'To tab', 'Garage');
    expect(await placeOf(page, 'three')).toBeUndefined();
    expect((await saved(page, 1)).map((it) => [it.id, it.x, it.y])).toEqual([['three', 0, 0]]);
    await expect(page.locator('.toast__title')).toHaveText('Moved three to Garage');
    // The keyboard is not left behind.
    await expect(page.locator('[data-hold]:focus, [data-testid="edit-add-tile"]:focus')).toHaveCount(1);
  });

  test('Move and Size stand beside the pane they change, also after it has gone', async ({ page }) => {
    // Wide enough for the panel beside the whole canvas, so every pane can be pressed.
    await open(page, { width: 1900 });
    await edit(page);
    const menu = page.locator('.ed-popover');
    const isOver = async (id: string) => {
      const [a, b] = [(await menu.boundingBox())!, (await tile(page, id).boundingBox())!];
      return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    };
    for (const id of ['one', 'big', 'three']) {
      await tile(page, id).click();
      await settled(page);
      for (const what of ['move', 'size']) {
        await page.locator(`[data-testid="pane-${what}"]`).click();
        await expect.poll(() => isOver(id), { message: `${what} of ${id}` }).toBe(false);
        await page.keyboard.press('Escape');
      }
    }
    await page.locator('[data-testid="pane-move"]').click();
    await page.getByRole('button', { name: 'Move right' }).click();
    await page.getByRole('button', { name: 'Move right' }).click();
    await expect.poll(() => isOver('three')).toBe(false);
    await page.getByRole('button', { name: 'Move left' }).click();
    expect((await placeOf(page, 'three'))![0]).toBe(7);
    await expect.poll(() => isOver('three')).toBe(false);
  });

  test('a pane that waits for a partner can go in the meantime', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'one').click();
    await page.locator('[data-testid="pane-move"]').click();
    await page.getByRole('button', { name: 'Swap with...' }).click();
    await expect(page.locator('.edit-dock__asks')).toContainText('trades places with one');
    await page.keyboard.press('Delete');
    await expect(tile(page, 'one')).toHaveCount(0);
    // Nothing waits any more, and every pane can be pressed again.
    await expect(page.locator('.edit-dock__asks')).toHaveCount(0);
    await expect(page.locator('.pane-over.is-out')).toHaveCount(0);
    await expect(page.locator('[data-testid="edit-add-tile"]')).toBeVisible();
  });

  test('Size: the ones this pane is good at', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'lamp').click();
    await page.locator('[data-testid="pane-size"]').click();
    const menu = page.getByRole('dialog', { name: 'Size' });
    await expect(menu.getByRole('button')).toHaveText([
      'Small',
      'Medium',
      'Wide',
      'Large',
      'Full width',
      'Full width, tall',
    ]);
    await expect(menu.getByRole('button', { name: 'Small' })).toHaveAttribute('aria-pressed', 'true');
    await menu.getByRole('button', { name: 'Medium' }).click();
    // It gets the size, and what was in its way makes room.
    expect(await placeOf(page, 'lamp')).toEqual([6, 8, 3, 8]);
    await page.keyboard.press('Escape');
    const items = await saved(page);
    const wide = items.find((it) => it.id === 'wide')!;
    expect(wide.y).toBeGreaterThanOrEqual(16);
  });

  test('More: select more, for a screen without a Shift key', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'one').click();
    await choose(page, 'more', 'Select more');
    await tile(page, 'two').click();
    await tile(page, 'three').click();
    await expect(page.locator('.edit-dock__asks')).toContainText('3 selected');
    await page.getByRole('button', { name: 'Finish' }).click();
    await choose(page, 'more', 'Delete 3 panes');
    expect((await saved(page)).map((it) => it.id)).not.toContain('two');
  });
});

test.describe('the keyboard', () => {
  test('goes through the panes, selects, moves, sizes and deletes', async ({ page }) => {
    await open(page);
    await page.keyboard.press('e');
    const focused = () =>
      page.evaluate(() => {
        const at = document.querySelector('realm-panel')!.shadowRoot!.activeElement as HTMLElement | null;
        return at?.dataset.hold ?? at?.getAttribute('aria-label') ?? at?.textContent ?? null;
      });
    await page.locator('[data-hold="Climate"]').focus();
    const order: Array<string | null> = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      order.push(await focused());
    }
    // As they are read, not as they are stored.
    expect(order).toEqual(['one', 'two', 'three', 'Machines', 'tall']);
    for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(tile(page, 'three')).toHaveClass(/grid-tile--selected/);
    // The bar of the selected pane is the next stop.
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('Move');
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('three');

    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    expect(await placeOf(page, 'three')).toEqual([9, 2, 3, 4]);
    await expect(page.locator('[data-testid="canvas-says"]')).toHaveText('Moved right');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-testid="canvas-says"]')).toHaveText('No room');
    // Not only to a screen reader, and only for a moment.
    await expect(page.locator('.pane-says--no')).toHaveText('No room');
    await page.keyboard.press('ArrowDown');
    // Over the header and over the full rows under it.
    expect((await placeOf(page, 'three'))![1]).toBeGreaterThan(6);
    // The run of presses is one step.
    await undo(page);
    expect(await saved(page)).toEqual(HOUSE);
    await expect(page.locator('.pane-says--no')).toHaveCount(0);

    await page.locator('[data-hold="two"]').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await expect(tile(page, 'two')).toHaveCount(0);
    // On the pane beside it, so the next key goes somewhere.
    await expect.poll(focused).toMatch(/^(one|three)$/);
  });

  test('copies panes to another tab', async ({ page }) => {
    await open(page);
    await edit(page);
    await tile(page, 'one').click();
    await tile(page, 'two').click({ modifiers: ['Shift'] });
    await page.keyboard.press('Control+c');
    await page.locator('.tab-bar__label', { hasText: 'Garage' }).click();
    await page.keyboard.press('Control+v');
    await expect(page.locator('.grid-tile--selected')).toHaveCount(2);
    const there = await saved(page, 1);
    expect(there.map(({ x, y, props }) => [x, y, props.label])).toEqual([
      [0, 0, 'one'],
      [3, 0, 'two'],
    ]);
    expect(there.map((it) => it.id)).not.toContain('one');
    expect(await saved(page)).toEqual(HOUSE);
    await undo(page);
    expect(await saved(page, 1)).toEqual([]);
  });
});

test('a size for several panes at once', async ({ page }) => {
  await open(page);
  await edit(page);
  await tile(page, 'one').click();
  await page.keyboard.press('Escape');
  await tile(page, 'three').click({ modifiers: ['Shift'] });
  await page.locator('[data-testid="pane-size"]').click();
  await page.getByRole('dialog', { name: 'Size' }).getByRole('button', { name: 'Medium' }).click();
  await page.keyboard.press('Escape');
  const items = await saved(page);
  expect(items.filter((it) => ['one', 'three'].includes(it.id)).map(({ w, h }) => [w, h])).toEqual([
    [3, 8],
    [3, 8],
  ]);
  await undo(page);
  expect(await saved(page)).toEqual(HOUSE);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('a swipe over a pane scrolls, a finger that rests picks it up', async ({ page }) => {
    await open(page, { width: 1100, height: 600 });
    await edit(page);
    const client = await page.context().newCDPSession(page);
    const from = await middle(tile(page, 'tall'));
    await touch(client, 'touchStart', from);
    await slide(client, from, [from[0], from[1] - 150]);
    await touch(client, 'touchEnd');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect(await saved(page)).toEqual(HOUSE);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    const one = await middle(tile(page, 'one'));
    const two = await middle(tile(page, 'two'));
    await touch(client, 'touchStart', one);
    await page.waitForTimeout(400);
    await expect(tile(page, 'one')).toHaveAttribute('data-lifted', 'held');
    await slide(client, one, two);
    await expect(says(page)).toHaveText('Swap with two');
    await touch(client, 'touchEnd');
    await settled(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await placeOf(page, 'one')).toEqual([3, 2, 3, 4]);
  });

  test('the corner is there at once, and everything to press is 48px', async ({ page, browser }) => {
    await page.close();
    const context = await browser.newContext({
      viewport: { width: 1100, height: 700 },
      hasTouch: true,
      isMobile: true,
    });
    const tablet = await context.newPage();
    await open(tablet, { width: 1100, height: 700, items: [pane('one', 0, 0), pane('two', 9, 0)] });
    await edit(tablet);
    await tile(tablet, 'one').tap();
    await expect(tablet.locator('[data-testid="pane-bar"]')).toBeVisible();
    const small = await tablet
      .locator('[data-testid="pane-bar"] button, [data-testid="edit-dock"] button, .pane-grip--se')
      .evaluateAll((els) =>
        els
          .map((el) => ({
            what: el.getAttribute('aria-label') ?? el.className,
            box: el.getBoundingClientRect(),
          }))
          .filter(({ box }) => box.width < 47.9 || box.height < 47.9)
          .map(({ what }) => what),
      );
    expect(small).toEqual([]);
    // It is wider than a small pane, and on the page all the same: in the first column it
    // goes on to the right, in the last one to the left.
    const isWithin = async () => {
      const bar = (await tablet.locator('[data-testid="pane-bar"]').boundingBox())!;
      return bar.x >= 8 && bar.x + bar.width <= 1100 - 8;
    };
    expect(await isWithin()).toBe(true);
    await tablet.locator('[data-testid="pane-panel"]').getByRole('button', { name: 'Close' }).tap();
    await tile(tablet, 'two').tap();
    await tablet.locator('[data-testid="pane-panel"]').getByRole('button', { name: 'Close' }).tap();
    await expect.poll(isWithin).toBe(true);
    await tile(tablet, 'one').tap();
    await tablet.locator('[data-testid="pane-panel"]').getByRole('button', { name: 'Close' }).tap();
    const client = await context.newCDPSession(tablet);
    const box = (await tile(tablet, 'one').boundingBox())!;
    const grip: [number, number] = [box.x + box.width - 14, box.y + box.height - 14];
    await touch(client, 'touchStart', grip);
    await slide(client, grip, [grip[0], grip[1] + 100]);
    await expect(tablet.locator('.size-badge')).toContainText('Medium');
    await touch(client, 'touchEnd');
    await settled(tablet);
    expect(await placeOf(tablet, 'one')).toEqual([0, 0, 3, 8]);
    await context.close();
  });
});

test.describe('on a phone', () => {
  const rows = (page: Page) => page.locator('.list-row__name');

  test('edit mode is a list, and moving a pane changes the phone only', async ({ page }) => {
    await open(page, { width: 390, height: 844 });
    await edit(page);
    await expect(page.locator('.canvas-list__says')).toHaveText('Phone order only');
    await expect(rows(page)).toHaveText([
      'Climate',
      'one',
      'two',
      'three',
      'Machines',
      'tall',
      'door',
      'lamp',
      'big',
      'wide',
    ]);
    const up = page.getByRole('button', { name: 'Move two up' });
    const before = (await up.boundingBox())!;
    await up.click();
    await expect(rows(page)).toHaveText([
      'Climate',
      'two',
      'one',
      'three',
      'Machines',
      'tall',
      'door',
      'lamp',
      'big',
      'wide',
    ]);
    // Still under the finger and still in the focus, for the next press.
    expect(Math.abs((await up.boundingBox())!.y - before.y)).toBeLessThan(63);
    await expect(up).toBeFocused();
    await page.getByRole('button', { name: 'Move Machines up' }).click();
    await expect(rows(page)).toHaveText([
      'Machines',
      'tall',
      'door',
      'lamp',
      'big',
      'wide',
      'Climate',
      'two',
      'one',
      'three',
    ]);

    const items = await saved(page);
    expect(items.map(({ layouts: _layouts, ...it }) => it)).toEqual(HOUSE);
    expect(items.every((it) => it.layouts?.xs && !it.layouts.sm)).toBe(true);
    await page.locator('[data-testid="edit-done"]').click();
    const y = async (id: string) => (await tile(page, id).boundingBox())!.y;
    expect(await y('tall')).toBeLessThan(await y('two'));
    // The desktop is as it was.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => (await y('one')) < (await y('tall'))).toBe(true);
  });

  test('a finger that rests on a row takes it anywhere, a header with its section', async ({
    page,
    browser,
  }) => {
    await page.close();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const phone = await context.newPage();
    const client = await context.newCDPSession(phone);
    await open(phone, { width: 390, height: 844 });
    await edit(phone);
    const row = (name: string) => phone.locator('.list-row__main', { hasText: name });
    const names = () => rows(phone).allTextContents();
    const middleOf = async (name: string): Promise<[number, number]> => {
      const box = (await row(name).boundingBox())!;
      return [box.x + 100, box.y + box.height / 2];
    };
    // Without a rest it is a swipe, and nothing moves.
    const from = await middleOf('lamp');
    await touch(client, 'touchStart', from);
    await slide(client, from, [from[0], from[1] - 120]);
    await touch(client, 'touchEnd');
    expect(await names()).toEqual([
      'Climate',
      'one',
      'two',
      'three',
      'Machines',
      'tall',
      'door',
      'lamp',
      'big',
      'wide',
    ]);
    await phone.evaluate(() => scrollTo(0, 0));

    const at = await middleOf('lamp');
    await touch(client, 'touchStart', at);
    await expect(phone.locator('.list-row[data-lifted="held"]')).toHaveCount(1);
    await slide(client, at, await middleOf('one'));
    await expect(phone.locator('.list-row[data-line="before"]')).toHaveCount(1);
    // What lies over the page makes way.
    await expect(phone.locator('.edit-dock-place')).toHaveCSS('opacity', '0');
    await touch(client, 'touchEnd');
    const [first, second, third] = await names();
    expect([first, second, third]).toContain('lamp');
    await undo(phone);

    const head = await middleOf('Machines');
    await touch(client, 'touchStart', head);
    await expect(phone.locator('.list-row[data-along]')).toHaveCount(5);
    await slide(client, head, await middleOf('Climate'));
    await touch(client, 'touchEnd');
    expect((await names()).slice(0, 2)).toEqual(['Machines', 'tall']);
    expect((await names())[6]).toBe('Climate');
    await context.close();
  });

  test('to the top and to a section in one step, and Delete leaves the page where it is', async ({
    page,
  }) => {
    await open(page, { width: 390, height: 844 });
    await edit(page);
    const names = () => rows(page).allTextContents();
    const more = async (name: string, ...items: string[]) => {
      await page.locator('.list-row__main', { hasText: name }).click();
      await page.locator('.list-row.is-open').getByRole('button', { name: 'More' }).click();
      for (const item of items)
        await page.locator('.ed-popover').getByRole('button', { name: item, exact: true }).click();
    };
    await more('wide', 'To the top');
    expect((await names())[0]).toBe('wide');
    await undo(page);
    await more('big', 'To section', 'Climate');
    expect((await names()).slice(0, 6)).toEqual(['Climate', 'one', 'two', 'three', 'big', 'Machines']);
    await undo(page);

    // The next row takes its place, and not the pane that is near on the desk.
    await page.evaluate(() => scrollTo(0, 0));
    await more('one', 'Delete');
    await expect(page.locator('.list-row')).toHaveCount(HOUSE.length - 1);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(page.locator('.list-row__main', { hasText: 'two' })).toBeFocused();
    await page.locator('.toast__action').click();
    await expect(page.locator('.list-row.is-open .list-row__name')).toHaveText('one');
    await expect(page.locator('.list-row__main', { hasText: 'one' })).toBeFocused();
    await expect(page.locator('.toast')).toHaveCount(0);
  });

  test('a row opens with the pane as the phone shows it, and what can be done to it', async ({ page }) => {
    await open(page, { width: 390, height: 844 });
    const width = (await tile(page, 'lamp').boundingBox())!.width;
    await edit(page);
    await page.locator('.list-row__main', { hasText: 'lamp' }).click();
    const row = page.locator('.list-row.is-open');
    expect(Math.abs((await row.locator('.pane').boundingBox())!.width - width)).toBeLessThan(1);
    await row.getByRole('button', { name: 'Duplicate' }).click();
    expect(await saved(page)).toHaveLength(HOUSE.length + 1);
    await undo(page);
    await expect(page.locator('.list-row')).toHaveCount(HOUSE.length);
    await page.locator('.list-row__main', { hasText: 'lamp' }).click();
    await row.getByRole('button', { name: 'More' }).click();
    await page.locator('[data-testid="pane-delete"]').click();
    await expect(page.locator('.list-row')).toHaveCount(HOUSE.length - 1);
    await page.locator('[data-testid="edit-undo"]').click();
    expect(await saved(page)).toEqual(HOUSE);
  });
});
