import { test, expect, type Locator, type Page } from '@playwright/test';

// The shared formatters and the MissingState pane, seen through real tiles on
// a seeded dashboard. Zone, language and clock are pinned so times, the 12 or
// 24 hour choice and the age of an old speed test result read the same on
// every machine. (The unit tests cover the formatters themselves; this file
// checks that they reach the screen and that the missing pane is laid out
// right.)
test.use({ locale: 'en-US', timezoneId: 'America/Detroit' });

const FIXED_NOW = new Date('2026-12-24T20:47:00-05:00');

interface SeedTile {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
}

const TILES: SeedTile[] = [
  // Row 1: readings.
  {
    id: 'value-ok',
    type: 'ValueTile',
    x: 0,
    y: 0,
    w: 3,
    h: 5,
    props: { entityId: 'sensor.outdoor_temperature' },
  },
  {
    id: 'status-closed',
    type: 'StatusTile',
    x: 3,
    y: 0,
    w: 3,
    h: 5,
    props: { entityId: 'binary_sensor.garage_door' },
  },
  {
    id: 'status-open',
    type: 'StatusTile',
    x: 6,
    y: 0,
    w: 3,
    h: 5,
    props: { entityId: 'binary_sensor.front_door' },
  },
  {
    id: 'alarm-clear',
    type: 'AlarmTile',
    x: 9,
    y: 0,
    w: 3,
    h: 5,
    props: { entityId: 'binary_sensor.smoke_basement' },
  },
  // Row 2: nothing to show.
  {
    id: 'value-gone',
    type: 'ValueTile',
    x: 0,
    y: 5,
    w: 3,
    h: 5,
    props: { entityId: 'sensor.not_in_this_house', label: 'Pond temp' },
  },
  {
    id: 'value-empty',
    type: 'ValueTile',
    x: 3,
    y: 5,
    w: 3,
    h: 5,
    props: { entityId: '', label: 'New pane' },
  },
  {
    id: 'alarm-gone',
    type: 'AlarmTile',
    x: 6,
    y: 5,
    w: 3,
    h: 5,
    props: { entityId: 'binary_sensor.no_such_leak' },
  },
  {
    id: 'speed-gone',
    type: 'SpeedTestTile',
    x: 9,
    y: 5,
    w: 3,
    h: 8,
    props: { entityId: 'sensor.no_speedtest' },
  },
  // Row 3: time and the speed test.
  { id: 'clock-auto', type: 'ClockTile', x: 0, y: 10, w: 3, h: 5, props: {} },
  { id: 'clock-24', type: 'ClockTile', x: 3, y: 10, w: 3, h: 5, props: { hour12: false } },
  { id: 'speed', type: 'SpeedTestTile', x: 6, y: 10, w: 3, h: 8, props: { entityId: 'sensor.speedtest' } },
];

async function openSeeded(page: Page) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript((items) => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Formats', items }] }),
    );
  }, TILES);
  await page.goto('/#/');
  await expect(page.locator('.tab-bar__label', { hasText: 'Formats' })).toBeVisible();
}

const tile = (page: Page, id: string): Locator => page.locator(`[data-tile-id="${id}"]`);

// Newer Chrome puts a narrow no-break space before AM and PM.
const plain = (s: string | null) => (s ?? '').replace(/\s/g, ' ');

test.describe('Realm dashboard, formats and missing states', () => {
  test('readings come out of the shared formatters', async ({ page }) => {
    await openSeeded(page);

    // No precision on the pane: a temperature gets one decimal, unit as sent.
    await expect(tile(page, 'value-ok').locator('.hero__num')).toHaveText('54.3');
    await expect(tile(page, 'value-ok').locator('.hero .unit')).toHaveText('°F');

    // State words from the device class, not ON and OFF.
    const closed = tile(page, 'status-closed');
    await expect(closed.locator('.hero-word')).toHaveText('Closed');
    await expect(closed.locator('.tile')).toHaveClass(/tile--ok/);
    const open = tile(page, 'status-open');
    await expect(open.locator('.hero-word')).toHaveText('Open');
    await expect(open.locator('.tile')).toHaveClass(/tile--warn/);
    // Natural case in the DOM, uppercase on screen: the case is a style.
    expect(await closed.locator('.hero-word').evaluate((el) => getComputedStyle(el).textTransform)).toBe(
      'uppercase',
    );

    await expect(tile(page, 'alarm-clear').locator('.hero-word')).toHaveText('Clear');
    await expect(tile(page, 'alarm-clear').locator('.missing-state')).toHaveCount(0);
  });

  test('the clock follows the dashboard format unless the pane forces one', async ({ page }) => {
    await openSeeded(page);
    // No HA here, so "the dashboard format" is the browser's: en-US, 12-hour.
    expect(plain(await tile(page, 'clock-auto').locator('.clock-tile__time').textContent())).toBe('8:47 PM');
    await expect(tile(page, 'clock-24').locator('.clock-tile__time')).toHaveText('20:47');
    await expect(tile(page, 'clock-auto').locator('.clock-tile__date')).toHaveText('Thu, Dec 24');
  });

  test('the speed test shows matching decimals and does not call an old result healthy', async ({ page }) => {
    await openSeeded(page);
    const speed = tile(page, 'speed');
    await expect(speed.locator('.hero__num')).toHaveText(['942', '36']);
    await expect(speed.locator('.context-line')).toHaveText('Ping 16 ms');
    // The demo result is dated two hours before page load (rel() in
    // MockHass.ts), so the demo pane never ages into the stale look.
    // Notes to self: it used to be a fixed date in May, and this test relied
    // on that to see the stale pane. The old result now comes in below.
    await expect(speed.locator('.tile__meta')).toHaveText('2 h ago');
    await expect(speed.locator('.tile')).toHaveClass(/tile--ok/);
    await expect(speed.locator('.tile')).not.toHaveClass(/tile--stale/);

    // A result that really is from May is months old on the pinned date.
    // Hand it over the way HA does and the pane must stop calling it healthy.
    await page.evaluate(() => {
      const stamp = '2026-05-14T11:00:00-04:00';
      const panel = document.querySelector('realm-panel') as HTMLElement & { hass: unknown };
      panel.hass = {
        states: {
          'sensor.speedtest': {
            entity_id: 'sensor.speedtest',
            state: 'idle',
            attributes: {
              friendly_name: 'Speedtest',
              download: 942.1,
              upload: 35.8,
              ping: 16,
              last_run: stamp,
            },
            last_changed: stamp,
            last_updated: stamp,
            context: { id: 'e2e', user_id: null, parent_id: null },
          },
        },
      };
    });
    await expect(speed.locator('.tile__meta')).toHaveText('7 mo ago');
    await expect(speed.locator('.tile')).toHaveClass(/tile--stale/);
    await expect(speed.locator('.tile')).not.toHaveClass(/tile--ok/);
    await expect(speed.locator('.hero__num')).toHaveText(['942', '36']);
  });

  test('a pane with nothing to show says why, top-left, in words', async ({ page }) => {
    await openSeeded(page);

    const gone = tile(page, 'value-gone');
    await expect(gone.locator('.tile__label')).toHaveText('Pond temp');
    await expect(gone.locator('.tile__word')).toHaveText('Not found');
    await expect(gone.locator('.missing-state__line')).toHaveText('sensor.not_in_this_house is missing');
    await expect(gone.locator('.missing-state__id')).toHaveText('sensor.not_in_this_house');
    await expect(gone.locator('.hero__num')).toHaveCount(0);

    const empty = tile(page, 'value-empty');
    await expect(empty.locator('.missing-state__line')).toHaveText('No device chosen');
    await expect(empty.locator('.tile__word')).toHaveCount(0);

    await expect(tile(page, 'alarm-gone').locator('.tile__word')).toHaveText('Not found');
    await expect(tile(page, 'speed-gone').locator('.missing-state__ghost--rows')).toBeVisible();

    // None of the old vocabulary is left on these panes.
    for (const id of ['value-gone', 'value-empty', 'alarm-gone', 'speed-gone']) {
      await expect(tile(page, id)).not.toContainText(/unmapped|unavail|n\/a/i);
    }

    // Layout: the line starts at the left edge of the label and sits right
    // under the header, not centered in the pane.
    for (const id of ['value-gone', 'value-empty', 'alarm-gone', 'speed-gone']) {
      const pane = tile(page, id);
      const label = (await pane.locator('.tile__label').boundingBox())!;
      const header = (await pane.locator('.tile__header').boundingBox())!;
      const line = (await pane.locator('.missing-state__line').boundingBox())!;
      const box = (await pane.locator('.tile').boundingBox())!;
      // The header's label group may start with an icon; the empty-label
      // panes have none here, so the line and label share a left edge.
      expect(Math.abs(line.x - header.x), `${id} left edge`).toBeLessThan(1.5);
      expect(line.x, `${id} label alignment`).toBeGreaterThanOrEqual(label.x - 1.5);
      const gap = line.y - (header.y + header.height);
      expect(gap, `${id} gap under header`).toBeGreaterThanOrEqual(0);
      expect(gap, `${id} gap under header`).toBeLessThan(12);
      // And the whole message is inside the pane.
      expect(line.y + line.height, `${id} line inside pane`).toBeLessThanOrEqual(box.y + box.height);
      expect(line.x + line.width, `${id} line inside pane`).toBeLessThanOrEqual(box.x + box.width);
    }
  });

  test('the ghost is a faint dashed outline with nothing inside it', async ({ page }) => {
    await openSeeded(page);
    for (const id of ['value-gone', 'speed-gone']) {
      const ghost = tile(page, id).locator('.missing-state__ghost');
      await expect(ghost).toHaveAttribute('aria-hidden', 'true');
      await expect(ghost).toHaveText('');
      const opacity = Number(await ghost.evaluate((el) => getComputedStyle(el).opacity));
      expect(opacity).toBeGreaterThanOrEqual(0.25);
      expect(opacity).toBeLessThanOrEqual(0.35);
      const block = ghost.locator('.missing-state__ghost-block').first();
      const style = await block.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: cs.borderTopStyle, background: cs.backgroundColor };
      });
      expect(style.border).toBe('dashed');
      // No fill: an outline with a fill starts to look like a level.
      expect(style.background).toBe('rgba(0, 0, 0, 0)');
    }
  });

  test('a two-line message in the shortest pane still leaves room for a whole ghost block', async ({
    page,
  }) => {
    // Short panes are 4 rows (a 64px body); the ones above are 5. The id is long
    // enough to wrap, which leaves the ghost exactly --ghost-value-height.
    await page.clock.setFixedTime(FIXED_NOW);
    await page.addInitScript(() => {
      window.localStorage.clear();
      const entityId = 'sensor.greenhouse_outdoor_humidity_probe';
      const items = [
        {
          id: 'short-gone',
          type: 'ValueTile',
          x: 0,
          y: 0,
          w: 3,
          h: 4,
          props: { entityId, label: 'Greenhouse' },
        },
      ];
      window.localStorage.setItem(
        'realm:layout:overview',
        JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Short', items }] }),
      );
    });
    await page.goto('/#/');
    const pane = tile(page, 'short-gone');
    const line = (await pane.locator('.missing-state__line').boundingBox())!;
    expect(line.height, 'the message wraps').toBeGreaterThan(30);
    const slot = (await pane.locator('.missing-state__ghost').boundingBox())!;
    const block = (await pane.locator('.missing-state__ghost-block').boundingBox())!;
    expect(block.y + block.height, 'ghost block is not cut').toBeLessThanOrEqual(slot.y + slot.height + 0.5);
  });

  test('the action shows in edit mode only, and the pane opens its settings', async ({ page }) => {
    await openSeeded(page);
    const gone = tile(page, 'value-gone');
    const action = gone.locator('.missing-state__action');
    await expect(action).toHaveText('Replace');
    await expect(action).toBeHidden();
    await expect(tile(page, 'value-empty').locator('.missing-state__action')).toBeHidden();

    await page.locator('[data-testid="edit-start"]').click();
    await expect(page.locator('[data-testid="edit-dock"]')).toBeVisible();
    await expect(action).toBeVisible();
    await expect(tile(page, 'value-empty').locator('.missing-state__action')).toHaveText('Choose device');
    await expect(tile(page, 'value-empty').locator('.missing-state__action')).toBeVisible();

    // The cue is not a button. The click lands on the pane, which selects it
    // and opens its settings, where the device is chosen.
    await gone.click({ position: { x: 20, y: 40 } });
    const settings = page.locator('[data-testid="pane-panel"]');
    await expect(settings).toBeVisible();
    await expect(settings.getByRole('button', { name: /^What it shows/ })).toBeVisible();

    // Done is above the settings, so it can always be pressed.
    await page.locator('[data-testid="edit-done"]').click();
    await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);
    await expect(action).toBeHidden();
  });

  test('a hass object from Home Assistant sets the clock format, the decimals and the offline panes', async ({
    page,
  }) => {
    await openSeeded(page);
    // Before HA speaks: browser clock format, resolver decimals, demo states.
    expect(plain(await tile(page, 'clock-auto').locator('.clock-tile__time').textContent())).toBe('8:47 PM');
    await expect(tile(page, 'value-ok').locator('.hero__num')).toHaveText('54.3');

    // Hand the panel a `hass` the way HA does: as a property on the element.
    await page.evaluate(() => {
      const stamp = '2026-12-24T14:02:00-05:00';
      const live = (entity_id: string, state: string, attributes: Record<string, unknown>) => ({
        entity_id,
        state,
        attributes,
        last_changed: stamp,
        last_updated: stamp,
        context: { id: 'e2e', user_id: null, parent_id: null },
      });
      const panel = document.querySelector('realm-panel') as HTMLElement & { hass: unknown };
      panel.hass = {
        states: {
          'sensor.outdoor_temperature': live('sensor.outdoor_temperature', '54.36', {
            friendly_name: 'Outdoor Temp',
            unit_of_measurement: '°F',
            device_class: 'temperature',
          }),
          'binary_sensor.smoke_basement': live('binary_sensor.smoke_basement', 'unavailable', {
            friendly_name: 'Basement Smoke',
            device_class: 'smoke',
          }),
          'binary_sensor.garage_door': live('binary_sensor.garage_door', 'unknown', {
            friendly_name: 'Garage Door',
            device_class: 'garage_door',
          }),
        },
        locale: { language: 'en', time_format: '24', number_format: 'language' },
        entities: {
          'sensor.outdoor_temperature': { entity_id: 'sensor.outdoor_temperature', display_precision: 2 },
        },
      };
    });

    // hass.locale.time_format is 24: the pane that follows the dashboard flips.
    await expect(tile(page, 'clock-auto').locator('.clock-tile__time')).toHaveText('20:47');
    // hass.entities display_precision wins over the unit table.
    await expect(tile(page, 'value-ok').locator('.hero__num')).toHaveText('54.36');

    // An offline smoke detector is a warning with the time it dropped, never
    // the green CLEAR it used to be.
    const smoke = tile(page, 'alarm-clear');
    await expect(smoke.locator('.tile__word')).toHaveText('Offline');
    await expect(smoke.locator('.missing-state__line')).toHaveText('Offline since 14:02');
    await expect(smoke.locator('.tile')).toHaveClass(/tile--warn/);
    await expect(smoke.locator('.hero-word')).toHaveCount(0);

    // Unknown is "no data yet", not a calm Closed. After six hours of it a door that
    // is watched is a warning as well.
    const garage = tile(page, 'status-closed');
    await expect(garage.locator('.tile__word')).toHaveText('No data');
    await expect(garage.locator('.missing-state__line')).toHaveText('No reading since 14:02');
    await expect(garage.locator('.tile')).toHaveClass(/tile--warn/);
    await expect(garage.locator('.hero-word')).toHaveCount(0);

    // A sample HA did not mention says that it is one, and not that a door is open.
    const sample = tile(page, 'status-open');
    await expect(sample.locator('.tile__tag')).toHaveText('Demo');
    await expect(sample.locator('.hero-word')).toHaveCount(0);

    // Except in the catalog, which is made of samples.
    await page.locator('.shell__nav-link', { hasText: 'Components' }).click();
    await expect(page.locator('.missing-state--demo')).toHaveCount(0);
  });

  test('missing panes stay readable on a phone-width screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSeeded(page);
    for (const id of ['value-gone', 'value-empty', 'alarm-gone', 'speed-gone']) {
      const pane = tile(page, id);
      await pane.scrollIntoViewIfNeeded();
      const line = pane.locator('.missing-state__line');
      await expect(line).toBeVisible();
      const box = (await pane.locator('.tile').boundingBox())!;
      const lineBox = (await line.boundingBox())!;
      expect(lineBox.x + lineBox.width, `${id} line inside pane`).toBeLessThanOrEqual(box.x + box.width);
      expect(lineBox.y + lineBox.height, `${id} line inside pane`).toBeLessThanOrEqual(box.y + box.height);
      // Wrapped, not cut: the text box is no wider than it is allowed to be.
      const clipped = await line.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(clipped, `${id} line clipped sideways`).toBe(false);
    }
  });
});
