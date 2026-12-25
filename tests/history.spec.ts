import { test, expect, type Page } from '@playwright/test';

// History plumbing, seen through the real tiles. The clock is pinned so the
// generated demo history (seeded per entity, anchored on "now") comes out
// identical on every load and the comparisons below cannot straddle a
// minute boundary.
const FIXED_NOW = new Date('2026-12-24T12:00:20Z');

async function openComponents(page: Page) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.goto('/#/components');
  await expect(page.locator('.shell__nav-link--active', { hasText: 'Components' })).toBeVisible();
  await expect(sparklinePanes(page).first()).toBeVisible();
}

// The Sparkline section of the catalog.
const sparklinePanes = (page: Page) =>
  page
    .locator('.demo-section', { has: page.locator('.demo-section__title', { hasText: /^SparklineTile$/ }) })
    .locator('.tile');

// Every line on those panes, as its corners: [x, y] in percent of the plot, 0 at
// the top. The colored pieces past a limit are the same line again.
const corners = (d: string) =>
  d
    .split(/[ML]/)
    .slice(1)
    .map((pair) => pair.split(',').map(Number) as [number, number]);
async function sparklines(page: Page): Promise<string[]> {
  return sparklinePanes(page)
    .locator('.trend__line:not([class*="--"])')
    .evaluateAll((lines) => lines.map((line) => line.getAttribute('d') ?? ''));
}

test.describe('Realm dashboard, history', () => {
  test('sparklines draw a full 30-point day of generated history', async ({ page }) => {
    await openComponents(page);
    const lines = await sparklines(page);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) {
      const pairs = corners(line);
      expect(pairs).toHaveLength(30);
      // Not a flat line: the series has some shape to it.
      expect(new Set(pairs.map(([, y]) => y)).size).toBeGreaterThan(5);
    }
  });

  test('history is the same picture on every visit and after a reload', async ({ page }) => {
    await openComponents(page);
    const first = await sparklines(page);

    await page.locator('.shell__nav-link', { hasText: 'Overview' }).click();
    await expect(page.locator('.overview')).toBeVisible();
    await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
    await expect(sparklinePanes(page).first()).toBeVisible();
    expect(await sparklines(page)).toEqual(first);

    await page.reload();
    await expect(sparklinePanes(page).first()).toBeVisible();
    expect(await sparklines(page)).toEqual(first);
  });

  test('plot tiles and the detail modal chart draw a line', async ({ page }) => {
    await openComponents(page);
    await expect(page.locator('.plot-tile__chart svg path').first()).toBeAttached();
    await sparklinePanes(page).first().click();
    await expect(page.locator('.entity-detail__chart .plot-tile__chart svg path').first()).toBeAttached();
  });
});

// ---- live wiring ----------------------------------------------------------
// Everything above runs on generated demo history. This part hands the panel
// a `hass` object the way Home Assistant does and watches what RealmPanel
// (src/main.tsx) asks it for. The bug this branch fixed lived exactly there:
// the filters went to callApi as a third argument, HA's frontend turns that
// into a request body, and a GET with a body never leaves the browser. The
// unit tests cover the request builder; nothing else covers the wiring.

interface SeedTile {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
}

const SHARED = 'sensor.outdoor_temperature';
const LIVE_ONLY = 'sensor.e2e_well_depth';

// Two panes on one sensor (they must share one request) and one pane on a
// sensor only HA knows about.
const LIVE_TILES: SeedTile[] = [
  { id: 'spark-shared', type: 'SparklineTile', x: 0, y: 0, w: 3, h: 6, props: { entityId: SHARED } },
  { id: 'plot-shared', type: 'PlotTile', x: 3, y: 0, w: 6, h: 13, props: { entityId: SHARED } },
  { id: 'spark-live-only', type: 'SparklineTile', x: 9, y: 0, w: 3, h: 6, props: { entityId: LIVE_ONLY } },
];

interface RecordedCall {
  // Which hass object the call went through: 1 for the first one the panel
  // was given, 2 for the second, and so on.
  hassNumber: number;
  argCount: number;
  method: unknown;
  path: unknown;
}

interface HistoryProbe {
  hassCount: number;
  calls: RecordedCall[];
}

// These sensors have a unit, so the first row is to come with it (no no_attributes).
const HISTORY_PATH =
  /^history\/period\/\d{4}-\d\d-\d\dT[\d:.]+Z\?filter_entity_id=([a-z0-9_.]+)&end_time=[^&]+&minimal_response$/;

// Give the panel a new `hass`, as HA does on every state change. Its callApi
// records each call and answers like the recorder: one full state at the
// window start, then a rise of one unit every two hours (40 up to 51).
// `state` is what HA reports right now for each of `entityIds`.
async function setHass(page: Page, state: string, entityIds: string[]) {
  await page.evaluate(
    ({ state, entityIds }) => {
      const HOUR = 3_600_000;
      const win = window as unknown as { __historyProbe?: HistoryProbe };
      const probe = (win.__historyProbe ??= { hassCount: 0, calls: [] });
      probe.hassCount += 1;
      const hassNumber = probe.hassCount;
      const iso = (ms: number) => new Date(ms).toISOString();

      const callApi = (...args: unknown[]) => {
        probe.calls.push({ hassNumber, argCount: args.length, method: args[0], path: args[1] });
        const path = String(args[1]);
        const start = Date.parse(path.slice('history/period/'.length, path.indexOf('?')));
        const entityId = new URLSearchParams(path.slice(path.indexOf('?') + 1)).get('filter_entity_id');
        const rows: Array<Record<string, unknown>> = [
          {
            entity_id: entityId,
            state: '40',
            attributes: {},
            last_changed: iso(start),
            last_updated: iso(start),
          },
        ];
        for (let i = 1; i < 12 && start + i * 2 * HOUR < Date.now(); i += 1) {
          rows.push({ state: String(40 + i), last_changed: iso(start + i * 2 * HOUR) });
        }
        return Promise.resolve([rows]);
      };

      // 51 is the recorder's newest row, in effect for two hours. Any other
      // state is a change that happened just now.
      const changed = iso(state === '51' ? Date.now() - 2 * HOUR : Date.now());
      const states: Record<string, unknown> = {};
      for (const entity_id of entityIds) {
        states[entity_id] = {
          entity_id,
          state,
          attributes: { friendly_name: entity_id, unit_of_measurement: 'ft' },
          last_changed: changed,
          last_updated: changed,
          context: { id: 'e2e', user_id: null, parent_id: null },
        };
      }
      const panel = document.querySelector('realm-panel') as HTMLElement & { hass: unknown };
      panel.hass = { states, callApi };
    },
    { state, entityIds },
  );
}

const historyCalls = (page: Page): Promise<RecordedCall[]> =>
  page.evaluate(() => (window as unknown as { __historyProbe?: HistoryProbe }).__historyProbe?.calls ?? []);

// The y of every point on a pane's sparkline, as drawn. The trend keeps a tenth of
// its range free on both sides, so the lowest and the highest reading sit here.
const TOP = 8.33;
const BOTTOM = 91.67;
async function sparklineYs(page: Page, tileId: string): Promise<number[]> {
  const line = page.locator(`[data-tile-id="${tileId}"] .trend__line`);
  if ((await line.count()) === 0) return [];
  return corners((await line.getAttribute('d')) ?? '').map(([, y]) => y);
}

// A pane drawing the fake recorder's answer: 30 points rising steadily from
// the lowest value to the current one.
async function expectRecordedRise(page: Page, tileId: string) {
  await expect.poll(async () => (await sparklineYs(page, tileId))[0]).toBe(BOTTOM);
  const ys = await sparklineYs(page, tileId);
  expect(ys).toHaveLength(30);
  expect(ys[29]).toBe(TOP);
  for (let i = 1; i < ys.length; i += 1) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1]);
}

async function openLiveLayout(page: Page, tiles: SeedTile[]) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript((items) => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Live', items }] }),
    );
  }, tiles);
  await page.goto('/#/');
  await expect(page.locator('.tab-bar__label', { hasText: 'Live' })).toBeVisible();
}

test.describe('Realm dashboard, live history', () => {
  test('a saved Plot requests its legacy duration and opens details on the same stretch', async ({
    page,
  }) => {
    await openLiveLayout(page, [
      {
        id: 'plot',
        type: 'PlotTile',
        x: 0,
        y: 0,
        w: 6,
        h: 13,
        props: { entityId: LIVE_ONLY, timeRange: '90m', points: 60 },
      },
    ]);
    await setHass(page, '52', [LIVE_ONLY]);
    const tile = page.locator('[data-tile-id="plot"]');
    await expect(tile.locator('.plot-chart__span')).toHaveText('90 min');
    const calls = await historyCalls(page);
    expect(calls).toHaveLength(1);
    const [path, query] = String(calls[0].path).split('?');
    expect(path).toBe(`history/period/${new Date(FIXED_NOW.getTime() - 90 * 60_000).toISOString()}`);
    expect(new URLSearchParams(query).get('end_time')).toBe(FIXED_NOW.toISOString());
    await tile.locator('.hero__num').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('radio', { checked: true })).toHaveText('90 min');
    await expect(dialog.locator('.plot-chart__span')).toHaveText('90 min');
    await dialog.getByRole('radio', { name: '24 h' }).click();
    await expect.poll(async () => (await historyCalls(page)).length).toBe(2);
    await expect(dialog.locator('.plot-chart__span')).toHaveText('24 h');
    await expect(tile.locator('.plot-chart__span')).toHaveText('90 min');
  });

  test('a hass object makes one bodiless GET per sensor and the answer is drawn', async ({ page }) => {
    await openLiveLayout(page, LIVE_TILES);

    const shared = page.locator('[data-tile-id="spark-shared"]');
    const liveOnly = page.locator('[data-tile-id="spark-live-only"]');
    // Before HA speaks: demo history for the sensor in the demo pool, and
    // nothing to draw for the one that is not.
    await expect(shared.locator('.trend__line')).toBeVisible();
    await expect(liveOnly.locator('.trend__line')).toHaveCount(0);
    expect(await historyCalls(page)).toEqual([]);

    // First hass: HA knows one of the two sensors.
    await setHass(page, '51', [SHARED]);
    await expect(shared.locator('.hero__num')).toHaveText('51.0');
    await expectRecordedRise(page, 'spark-shared');
    await expect(
      page.locator('[data-tile-id="plot-shared"] .plot-tile__chart svg path').first(),
    ).toBeAttached();
    await expect(liveOnly.locator('.trend__line')).toHaveCount(0);

    // One request, though two panes show that sensor. A GET with exactly two
    // arguments: a third one is a request body, which is the bug that kept
    // live charts empty.
    let calls = await historyCalls(page);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ hassNumber: 1, argCount: 2, method: 'GET' });
    expect(HISTORY_PATH.exec(String(calls[0].path))?.[1]).toBe(SHARED);
    // A full day: the window in the path opens 24 hours before now.
    const start = Date.parse(String(calls[0].path).slice('history/period/'.length).split('?')[0]);
    expect(start).toBe(FIXED_NOW.getTime() - 24 * 3_600_000);

    // Second hass: the other sensor shows up. Its history is fetched once,
    // through the NEW object's callApi (the panel must not hold on to the
    // first hass it was given), and the sensor already loaded is left alone.
    await setHass(page, '51', [SHARED, LIVE_ONLY]);
    await expect(liveOnly.locator('.hero__num')).toHaveText('51.0');
    await expectRecordedRise(page, 'spark-live-only');
    calls = await historyCalls(page);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ hassNumber: 2, argCount: 2, method: 'GET' });
    expect(HISTORY_PATH.exec(String(calls[1].path))?.[1]).toBe(LIVE_ONLY);

    // Third hass: a state change. That appends to the cached series; it
    // must not ask the recorder again.
    await setHass(page, '60', [SHARED, LIVE_ONLY]);
    await expect(shared.locator('.hero__num')).toHaveText('60.0');
    await expect(liveOnly.locator('.hero__num')).toHaveText('60.0');
    for (const id of ['spark-shared', 'spark-live-only']) {
      // The trend ends on the new reading at once: 60 is the new top of the
      // chart, so the 51 before it has moved down.
      await expect.poll(async () => (await sparklineYs(page, id))[28]).toBeGreaterThan(TOP);
      const ys = await sparklineYs(page, id);
      expect(ys).toHaveLength(30);
      expect(ys[29]).toBe(TOP);
      expect(ys[0]).toBe(BOTTOM);
    }
    expect(await historyCalls(page)).toHaveLength(2);
  });
});
