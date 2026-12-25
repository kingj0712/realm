import { test, expect, type Page } from '@playwright/test';

// The pane system where only a real browser can see it: sizes measured from the
// page, colors after the cascade, a blink that stops. The logic behind it has
// unit tests in src/components/pane and src/layout.

type Item = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
};

const SIX: Array<[id: string, type: string, props: Record<string, unknown>]> = [
  ['value', 'ValueTile', { entityId: 'sensor.outdoor_temperature', precision: 1, icon: 'mdiThermometer' }],
  [
    'strip',
    'ValueTile',
    {
      entityId: 'sensor.basement_humidity',
      icon: 'mdiWaterPercent',
      thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } },
    },
  ],
  ['alarm', 'AlarmTile', { entityId: 'binary_sensor.water_leak_basement', label: 'Water leak' }],
  ['clear', 'AlarmTile', { entityId: 'binary_sensor.smoke_basement', label: 'Smoke' }],
  ['status', 'StatusTile', { entityId: 'binary_sensor.garage_door', icon: 'mdiGarage' }],
  ['tank', 'TankTile', { entityId: 'sensor.fuel_oil_level', icon: 'mdiBarrel', capacity: '275 GAL' }],
  [
    'gauge',
    'GaugeTile',
    {
      entityId: 'sensor.boiler_pressure',
      icon: 'mdiGauge',
      max: 30,
      thresholds: { warn: { lt: 12, gt: 18 }, alarm: { lt: 8, gt: 25 } },
    },
  ],
  [
    'network',
    'NetworkTile',
    {
      entityId: 'sensor.internet_status',
      icon: 'mdiWifi',
      downloadEntityId: 'sensor.wan_download',
      uploadEntityId: 'sensor.wan_upload',
      pingEntityId: 'sensor.wan_ping',
    },
  ],
  // The same without speed sensors: figures and no chart.
  ['plain', 'NetworkTile', { entityId: 'sensor.internet_status', icon: 'mdiWifi' }],
];

const wall = (w: number, h: number): Item[] => {
  const per = 12 / w;
  return SIX.map(([id, type, props], i) => ({
    id,
    type,
    x: (i % per) * w,
    y: Math.floor(i / per) * h,
    w,
    h,
    props,
  }));
};

async function open(page: Page, items: Item[]) {
  await page.addInitScript((list) => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Panes', items: list }] }),
    );
  }, items);
  await page.goto('/#/');
  await expect(page.locator('.grid-tile').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const pane = (page: Page, id: string) => page.locator(`[data-tile-id="${id}"] .pane`);

test.describe('pane size', () => {
  const CASES: Array<[name: string, w: number, h: number, screen: number, cls: string]> = [
    ['S', 3, 4, 1440, 'S'],
    ['M', 3, 8, 1440, 'M'],
    ['T', 3, 12, 1440, 'T'],
    ['W', 6, 4, 1440, 'W'],
    ['L', 6, 8, 1440, 'L'],
    ['XL', 6, 12, 1440, 'XL'],
    ['band', 12, 4, 1440, 'W'],
    // A pane can be dragged to any number of rows, so the heights between the
    // classes count too. Six rows (160px) is where they used to break.
    ['5 rows', 3, 5, 1440, 'S'],
    ['6 rows', 3, 6, 1440, 'M'],
    ['7 rows', 3, 7, 1440, 'M'],
    ['10 rows', 3, 10, 1440, 'M'],
    ['11 rows', 3, 11, 1440, 'T'],
    ['wide, 6 rows', 6, 6, 1440, 'L'],
    ['wide, 11 rows', 6, 11, 1440, 'XL'],
    // Just wide enough for a trend beside the hero (264px and up).
    ['laptop S', 3, 4, 1160, 'S'],
    ['small laptop S', 3, 4, 1024, 'S'],
    ['small laptop M', 3, 8, 1024, 'M'],
    ['phone S', 3, 4, 390, 'S'],
    ['phone 6 rows', 3, 6, 390, 'M'],
    ['phone M', 3, 8, 390, 'M'],
    ['phone T', 3, 12, 390, 'T'],
  ];
  for (const [name, w, h, screen, cls] of CASES) {
    test(`${name}: every migrated pane knows its size, nothing is cut off or overprinted`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: screen, height: 900 });
      await open(page, wall(w, h));
      await expect(pane(page, 'value')).toHaveAttribute('data-pane', cls);
      const cut = await page.evaluate(() => {
        const root = document.querySelector('realm-panel')!.shadowRoot!;
        const out: string[] = [];
        for (const tile of root.querySelectorAll<HTMLElement>('.grid-tile')) {
          const over = (el: Element) =>
            el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1;
          const body = tile.querySelector('.tile__body')!;
          if (over(body)) out.push(`${tile.dataset.tileId}: body`);
          for (const el of tile.querySelectorAll('.tile__label, .hero__num, .hero-word, .context-line')) {
            if (el.scrollWidth - el.clientWidth > 1) out.push(`${tile.dataset.tileId}: "${el.textContent}"`);
          }
          // Every piece of text by the box of its ink: the line box is taller
          // than the letters, and line boxes may touch.
          const ink: Array<{ text: string; l: number; r: number; t: number; b: number }> = [];
          const walker = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const text = node.textContent!.trim();
            const parent = node.parentElement!;
            const style = getComputedStyle(parent);
            // A decimal point is pulled in between its digits on purpose.
            if (!text || /^[.,]$/.test(text) || parent.closest('.sr-only') || style.visibility === 'hidden')
              continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const box = range.getBoundingClientRect();
            const middle = (box.top + box.bottom) / 2;
            const half = parseFloat(style.fontSize) * 0.36;
            ink.push({ text, l: box.left, r: box.right, t: middle - half, b: middle + half });
          }
          ink.forEach((a, i) => {
            for (const b of ink.slice(i + 1)) {
              const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
              const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
              if (x > 0.5 && y > 0.5) out.push(`${tile.dataset.tileId}: "${a.text}" on "${b.text}"`);
            }
          });
        }
        return out;
      });
      expect(cut).toEqual([]);
    });
  }

  test('the first paint is already the right size', async ({ page }) => {
    // Every class a pane has ever had since the page started. More than one
    // means it was drawn at a guess first and jumped.
    await page.addInitScript(() => {
      const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const root = attach.call(this, init);
        new MutationObserver((records) => {
          for (const r of records) {
            if (r.type === 'attributes')
              seen.push(`changed ${(r.target as Element).getAttribute('data-pane')}`);
          }
        }).observe(root, { subtree: true, attributes: true, attributeFilter: ['data-pane', 'data-pane-w'] });
        return root;
      };
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, wall(3, 4));
    await page.waitForTimeout(400);
    await expect(pane(page, 'value')).toHaveAttribute('data-pane-w', 'narrow');
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
  });

  test('a pane follows the window without a reload', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, wall(6, 8));
    await expect(pane(page, 'value')).toHaveAttribute('data-pane', 'L');
    await expect(pane(page, 'value').locator('.stats')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(pane(page, 'value')).toHaveAttribute('data-pane', 'M');
    await expect(pane(page, 'value').locator('.stats')).toHaveCount(0);
  });
});

test.describe('pane alignment', () => {
  test('numbers and words in a band sit on one baseline, and so do the lines under them', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const h of [4, 8]) {
      await open(page, wall(3, h));
      const ys = await page.evaluate(() => {
        const root = document.querySelector('realm-panel')!.shadowRoot!;
        const top = (el: Element) => el.getBoundingClientRect().top;
        return ['value', 'strip', 'clear', 'status'].map((id) => {
          const tile = root.querySelector(`[data-tile-id="${id}"]`)!;
          // An empty inline block sits exactly on the baseline of its line.
          const text = tile.querySelector('.hero__num, .hero-word')!;
          const mark = document.createElement('span');
          mark.style.display = 'inline-block';
          text.appendChild(mark);
          const baseline = mark.getBoundingClientRect().bottom - top(tile);
          mark.remove();
          return { baseline, context: top(tile.querySelector('.tile__context')!) - top(tile) };
        });
      });
      for (const y of ys) {
        expect(Math.abs(y.baseline - ys[0].baseline), `baseline at ${h} rows`).toBeLessThan(1);
        expect(Math.abs(y.context - ys[0].context), `context at ${h} rows`).toBeLessThan(1);
      }
    }
  });
});

test.describe('pane type', () => {
  test('an alarm pane and a status pane of one size share a type size', async ({ page }) => {
    for (const [w, h, screen] of [
      [3, 4, 1440],
      [3, 8, 1440],
      [3, 12, 1440],
      [6, 8, 1440],
      [3, 4, 1024],
      [3, 8, 1024],
      [3, 4, 390],
    ]) {
      await page.setViewportSize({ width: screen, height: 900 });
      await open(page, wall(w, h));
      const size = (id: string) =>
        pane(page, id)
          .locator('.hero-word')
          .evaluate((el) => getComputedStyle(el).fontSize);
      const closed = await size('status');
      expect(await size('alarm'), `leak, ${w}x${h} at ${screen}`).toBe(closed);
      expect(await size('clear'), `clear, ${w}x${h} at ${screen}`).toBe(closed);
    }
  });

  test('a phone keeps the two network numbers at full size, right under the header', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    for (const h of [4, 8, 12]) {
      await open(page, wall(3, h));
      const number = pane(page, 'network').locator('.hero__num').first();
      await expect(number).toHaveCSS('font-size', '32px');
      const gap = await number.evaluate(
        (el) =>
          el.getBoundingClientRect().top -
          el.closest('.tile')!.querySelector('.tile__header')!.getBoundingClientRect().bottom,
      );
      expect(gap, `${h} rows`).toBeLessThan(20);
    }
  });

  test('spare height is at the bottom of a phone tank, not in the middle', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    for (const h of [8, 12]) {
      await open(page, wall(3, h));
      const gap = await pane(page, 'tank').evaluate((el) => {
        const lead = el.querySelector('.tile__lead')!.getBoundingClientRect();
        return el.querySelector('.tile__attrs')!.getBoundingClientRect().top - lead.bottom;
      });
      expect(gap, `${h} rows`).toBeCloseTo(16, 0);
    }
  });
});

test.describe('pane names', () => {
  test('a screen reader gets the numbers, what they are, and the priority', async ({ page }) => {
    await open(page, wall(3, 8));
    const tile = (id: string) => pane(page, id).locator('.tile');
    await expect(tile('network')).toHaveAccessibleName(/Download 940.*Upload 38/);
    await expect(tile('alarm')).toHaveAccessibleName(/Alarm Leak/);
    await expect(tile('strip')).toHaveAccessibleName(/Warning/);
  });
});

test.describe('pane status', () => {
  const style = (page: Page, id: string) =>
    pane(page, id)
      .locator('.tile')
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          edge: cs.borderTopColor,
          left: cs.borderLeftColor,
          tint: cs.backgroundImage,
          tab: getComputedStyle(el, '::before').content !== 'none',
          loop: cs.animationName,
          outline: cs.outlineStyle,
        };
      });

  test('a normal pane is neutral, a warning gets the tab, an alarm the edge and the tint', async ({
    page,
  }) => {
    await open(page, wall(3, 4));
    // Checked and fine (status), and nothing to check (value).
    for (const id of ['value', 'status', 'network']) {
      const s = await style(page, id);
      expect(s.tab, id).toBe(false);
      expect(s.left, id).toBe(s.edge);
      expect(s.edge, id).toBe('rgba(255, 255, 255, 0.08)');
      expect(s.tint, id).toBe('none');
    }
    const warn = await style(page, 'strip');
    expect(warn.tab).toBe(true);
    expect(warn.tint).toBe('none');
    const alarm = await style(page, 'alarm');
    expect(alarm.tab).toBe(true);
    expect(alarm.tint).toContain('rgba(248, 113, 113, 0.24)');
  });

  test('the Showcase shows no status color on the chrome of a healthy pane', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.clear());
    await page.goto('/#/');
    await page.locator('.tab-bar__label', { hasText: 'Showcase' }).click();
    await expect(page.locator('.tile--alarm').first()).toBeVisible();
    const colored = await page.evaluate(() => {
      const root = document.querySelector('realm-panel')!.shadowRoot!;
      const neutral = new Set(['rgb(226, 232, 240)', 'rgb(176, 188, 208)', 'rgb(138, 150, 172)']);
      return [...root.querySelectorAll('.grid-tile .tile:not(.tile--warn, .tile--alarm)')].flatMap((tile) =>
        [...tile.querySelectorAll('.tile__icon, .tile__label, .tile__pill, .tile__meta, .tile__tag')]
          .filter((el) => !neutral.has(getComputedStyle(el).color))
          .map((el) => `${tile.querySelector('.tile__label')?.textContent}: ${el.className}`),
      );
    });
    expect(colored).toEqual([]);
    // Two leaks and a low tank. Recording, heating and running are not here.
    await expect(page.locator('.tile--alarm')).toHaveCount(2);
    await expect(page.locator('.tile--warn')).toHaveCount(1);
  });

  test('the alarm blinks for a minute, then holds steady and stays red', async ({ page }) => {
    await page.clock.install();
    await open(page, wall(3, 4));
    expect((await style(page, 'alarm')).loop).toBe('alarm-edge');
    await expect(pane(page, 'alarm').locator('.annunciator--alarm')).toHaveCSS(
      'animation-name',
      'alarm-blink',
    );
    await page.clock.runFor(61_000);
    await expect(pane(page, 'alarm').locator('.tile')).not.toHaveClass(/is-blinking/);
    const after = await style(page, 'alarm');
    expect(after.loop).toBe('none');
    expect(after.tint).toContain('0.24');
  });

  test('with reduced motion a new alarm is a steady ring instead', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, wall(3, 4));
    const s = await style(page, 'alarm');
    expect(s.loop).toBe('none');
    expect(s.outline).toBe('solid');
  });

  test('hovering an alarmed pane keeps its tint', async ({ page }) => {
    await open(page, wall(3, 4));
    await pane(page, 'alarm').hover();
    expect((await style(page, 'alarm')).tint).toContain('0.24');
  });
});
