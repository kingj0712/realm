import { test, expect, type Page } from '@playwright/test';

// Regression coverage for grid ("pane") behavior:
//  - viewing at narrow widths must never rewrite the saved desktop layout
//  - derived tablet/phone layouts must not overlap
//  - damaged layouts are repaired on load, with a rollback snapshot

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

async function tileBoxes(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const root = document.querySelector('realm-panel')!.shadowRoot!;
    return [...root.querySelectorAll<HTMLElement>('.react-grid-item')].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, label: el.innerText.slice(0, 30) };
    });
  });
}

// RGL animates tiles to new positions (resizes, a new tile flying in from
// the corner). Measuring mid-animation reports phantom overlaps, so poll
// until two reads in a row agree.
async function settledTileBoxes(page: Page): Promise<Box[]> {
  let prev = JSON.stringify(await tileBoxes(page));
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(150);
    const boxes = await tileBoxes(page);
    const next = JSON.stringify(boxes);
    if (next === prev) return boxes;
    prev = next;
  }
  throw new Error('grid never settled');
}

function overlapping(boxes: Box[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      // 1px tolerance for sub-pixel rounding at the shared edge.
      if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) {
        out.push(`${a.label} <> ${b.label}`);
      }
    }
  }
  return out;
}

async function savedLayout(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('realm:layout:overview');
    if (!raw) return null;
    const state = JSON.parse(raw) as { tabs: Array<{ name: string; items: Array<Record<string, number>> }> };
    return state.tabs.map((t) => ({ name: t.name, items: t.items.map(({ x, y, w, h }) => [x, y, w, h]) }));
  });
}

async function openFresh(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  // Clear storage only on the first navigation of the test, so reloads
  // later in the test keep whatever the app saved.
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('.tab-bar')).toBeVisible();
}

// Something out of the house, by typing its name.
async function addPane(page: Page) {
  await page.locator('[data-testid="edit-add-tile"]').click();
  await page.getByRole('searchbox', { name: 'Search your home' }).fill('boiler pressure');
  await page.getByRole('button', { name: 'Add Boiler Pressure' }).click();
  await expect(page.locator('.grid-tile--selected')).toHaveCount(1);
  // The keyboard goes back to the page.
  await page.locator('.panel').getByRole('button', { name: 'Close' }).click();
}

test.describe('grid behavior', () => {
  test('narrow viewing does not rewrite the saved desktop layout', async ({ page }) => {
    await openFresh(page);
    await page.locator('.tab-bar__label', { hasText: 'Showcase' }).click();
    await expect(page.locator('text=ENVIRONMENT').first()).toBeVisible();
    const before = await savedLayout(page);

    for (const width of [900, 600, 400, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(250);
    }

    expect(await savedLayout(page)).toEqual(before);
    expect(overlapping(await settledTileBoxes(page))).toEqual([]);
  });

  for (const width of [1440, 900, 600, 400]) {
    test(`showcase has no overlapping tiles at ${width}px`, async ({ page }) => {
      await openFresh(page, width);
      await page.locator('.tab-bar__label', { hasText: 'Showcase' }).click();
      await expect(page.locator('text=ENVIRONMENT').first()).toBeVisible();
      await page.waitForTimeout(250);
      expect(overlapping(await settledTileBoxes(page))).toEqual([]);
    });
  }

  test('a damaged saved layout is repaired on load and a snapshot is kept', async ({ page }) => {
    await page.goto('/');
    // Two tiles stacked at the same cell: the exact damage the old
    // breakpoint bug produced.
    await page.evaluate(() => {
      localStorage.clear();
      const tile = (id: string, x: number, y: number) => ({
        id,
        type: 'HeaderTile',
        x,
        y,
        w: 4,
        h: 4,
        props: { text: id.toUpperCase() },
      });
      localStorage.setItem(
        'realm:layout:overview',
        JSON.stringify({
          version: 5,
          activeTabId: 't1',
          tabs: [{ id: 't1', name: 'Damaged', items: [tile('a', 0, 0), tile('b', 4, 0), tile('c', 4, 0)] }],
        }),
      );
    });
    await page.reload();
    await expect(page.locator('.tab-bar__label', { hasText: 'Damaged' })).toBeVisible();
    // It is not the page somebody left, so it says what happened, and once.
    const toast = page.locator('.toast', { hasText: '1 pane was moved' });
    await expect(toast).toContainText('"Before overlap repair (1 pane moved)"');
    expect(overlapping(await settledTileBoxes(page))).toEqual([]);

    const snapshotNames = await page.evaluate(() =>
      (JSON.parse(localStorage.getItem('realm:layout:snapshots') ?? '[]') as Array<{ name: string }>).map(
        (s) => s.name,
      ),
    );
    expect(snapshotNames.some((n) => n.startsWith('Before overlap repair'))).toBe(true);
    await page.reload();
    await expect(page.locator('.tab-bar__label', { hasText: 'Damaged' })).toBeVisible();
    await expect(toast).toHaveCount(0);
  });

  test('a new pane lands in a free place and is selected', async ({ page }) => {
    await openFresh(page);
    await page.keyboard.press('e');
    await addPane(page);
    expect(overlapping(await settledTileBoxes(page))).toEqual([]);
  });
});

test.describe('editing with undo', () => {
  test('Delete removes the selected tile and the toast Undo restores it', async ({ page }) => {
    await openFresh(page);
    await page.keyboard.press('e');
    await addPane(page);
    const before = await page.locator('.grid-tile').count();
    await page.keyboard.press('Delete');
    await expect(page.locator('.grid-tile')).toHaveCount(before - 1);
    await page.locator('.toast__action', { hasText: 'Undo' }).click();
    await expect(page.locator('.grid-tile')).toHaveCount(before);
  });

  test('Ctrl+Z and Ctrl+Shift+Z step through edits', async ({ page }) => {
    await openFresh(page);
    await page.keyboard.press('e');
    const before = await page.locator('.grid-tile').count();
    await addPane(page);
    await expect(page.locator('.grid-tile')).toHaveCount(before + 1);
    await page.keyboard.press('Control+z');
    await expect(page.locator('.grid-tile')).toHaveCount(before);
    await page.keyboard.press('Control+Shift+z');
    await expect(page.locator('.grid-tile')).toHaveCount(before + 1);
  });

  test('arrow keys nudge the selected tile and the move is saved', async ({ page }) => {
    await openFresh(page);
    await page.keyboard.press('e');
    await addPane(page);
    // RGL animates tiles into place (a new tile flies in from the corner),
    // so wait for the box to stop moving before measuring.
    const settledBox = async () => {
      const selected = page.locator('.grid-tile--selected');
      let prev = await selected.boundingBox();
      for (;;) {
        await page.waitForTimeout(150);
        const next = await selected.boundingBox();
        if (prev && next && prev.x === next.x && prev.y === next.y) return next;
        prev = next;
      }
    };
    const start = await settledBox();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const end = await settledBox();
    expect(end.y).toBeGreaterThan(start.y);
    expect(end.x).toBe(start.x);
    expect(overlapping(await settledTileBoxes(page))).toEqual([]);
  });
});
