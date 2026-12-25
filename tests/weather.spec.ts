import { expect, test, type Page } from '@playwright/test';

// The window of the weather pane, with the chart of the next 24 hours. What it says is in
// src/components/tiles/hourly.test.ts, this is about whether it can be read.
async function openWindow(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({
        version: 5,
        activeTabId: 't1',
        tabs: [
          {
            id: 't1',
            name: 'Sky',
            items: [
              { id: 'w', type: 'WeatherTile', x: 0, y: 0, w: 6, h: 8, props: { entityId: 'weather.home' } },
            ],
          },
        ],
      }),
    );
  });
  await page.goto('/#/');
  await page.locator('.grid-tile .tile').click();
  await expect(page.locator('.hourly__title')).toHaveText('Next 24 hours');
  await page.evaluate(() => document.fonts.ready);
}

// Every text in the chart, by its box.
const texts = (page: Page) =>
  page.locator('.hourly__num > span, .hourly__axis > span, .hourly__name').evaluateAll((els) =>
    els.map((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { text: el.textContent!.trim(), left, right, top, bottom };
    }),
  );

for (const width of [1440, 390]) {
  test(`the next 24 hours can be read at ${width}`, async ({ page }) => {
    await openWindow(page, width);
    const well = (await page.locator('.hourly__well').boundingBox())!;
    const all = await texts(page);
    // Now, two hours at least, the highest, the lowest and the best chance of rain.
    expect(all.length).toBeGreaterThanOrEqual(7);
    all.forEach((a, i) => {
      expect(a.left, a.text).toBeGreaterThanOrEqual(well.x);
      expect(a.right, a.text).toBeLessThanOrEqual(well.x + well.width);
      for (const b of all.slice(i + 1)) {
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        expect(x > 0.5 && y > 3, `"${a.text}" on "${b.text}"`).toBe(false);
      }
    });
  });

  test(`the pointer reads an hour at ${width}`, async ({ page }) => {
    await openWindow(page, width);
    const plots = (await page.locator('.hourly__plots').boundingBox())!;
    for (const share of [0.01, 0.5, 0.99]) {
      await page.mouse.move(plots.x + plots.width * share, plots.y + 50);
      const read = page.locator('.hourly__read');
      await expect(read).toHaveText(/^\d+:00 [AP]M\d+\u00b0\d+%$/);
      const box = (await read.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(plots.x - 12);
      expect(box.x + box.width).toBeLessThanOrEqual(plots.x + plots.width + 12);
    }
    await page.mouse.move(plots.x + 50, plots.y - 60);
    await expect(page.locator('.hourly__read')).toHaveCount(0);
  });
}
