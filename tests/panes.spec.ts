import { test, expect, type Page } from '@playwright/test';
import { SIZES, TOUCH_SIZES, type PaneCase } from './panes/cases';
import { charts } from './panes/charts';
import { controls } from './panes/controls';
import { environment } from './panes/environment';
import { lists } from './panes/lists';
import { findCutOrOverprinted } from './panes/measure';
import { systems } from './panes/systems';

// Every pane at every size a pane can be dragged to. The six reference
// panes, and what is special about them, are in pane.spec.ts.
// PANE_GROUP=charts runs one group while you work on it.
const GROUPS: Record<string, PaneCase[]> = { controls, charts, environment, lists, systems };
const only = process.env.PANE_GROUP;
const CASES = Object.entries(GROUPS)
  .filter(([name]) => !only || name === only)
  .flatMap(([, panes]) => panes);

async function holds(page: Page, [, w, h, screen, cls]: (typeof SIZES)[number]) {
  const per = 12 / w;
  const items = CASES.map(([id, type, props], i) => ({
    id,
    type,
    x: (i % per) * w,
    y: Math.floor(i / per) * h,
    w,
    h,
    props,
  }));
  await page.setViewportSize({ width: screen, height: 900 });
  await page.addInitScript((list) => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'realm:layout:overview',
      JSON.stringify({ version: 5, activeTabId: 't1', tabs: [{ id: 't1', name: 'Panes', items: list }] }),
    );
  }, items);
  await page.goto('/#/');
  await expect(page.locator('.grid-tile')).toHaveCount(CASES.length);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.pane').first()).toHaveAttribute('data-pane', cls);
  expect(await page.evaluate(findCutOrOverprinted)).toEqual([]);
}

test.describe('panes', () => {
  test.skip(CASES.length === 0, 'no group of that name');
  for (const size of SIZES)
    test(`${size[0]}: nothing is cut off or overprinted`, ({ page }) => holds(page, size));
});

test.describe('panes with a finger', () => {
  test.skip(CASES.length === 0, 'no group of that name');
  test.use({ hasTouch: true, isMobile: true });
  for (const size of TOUCH_SIZES)
    test(`${size[0]}: nothing is cut off or overprinted`, ({ page }) => holds(page, size));
});
