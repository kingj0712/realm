import { expect, test, type Locator, type Page } from '@playwright/test';
import { Device, FakeRealmServer } from './fakeHa';

// The first minutes: an empty tab, the pages Realm makes out of a house, and a page full of
// samples. What goes on which page is unit tested (src/edit/sections, src/edit/start). Here
// it is whether a person gets there, with a mouse, a finger or a keyboard.

async function gotoFresh(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fresh')) localStorage.clear();
    sessionStorage.setItem('fresh', 'yes');
  });
  await page.goto('/#/');
  await expect(page.locator('.start')).toBeVisible();
}

// The made-up large house of the unit tests, as if Home Assistant had just sent it.
async function moveIn(page: Page) {
  await page.evaluate(async () => {
    const { largeHouse } = await import(
      /* @vite-ignore */ `${location.origin}/src/house/fixtures/largeHouse.ts`
    );
    const { states, registries } = largeHouse();
    for (const id of Object.keys(states)) delete states[id].attributes.entity_picture;
    const panel = document.querySelector('realm-panel') as HTMLElement & { hass: unknown };
    panel.hass = { ...(panel.hass as object | null), states, ...registries };
  });
}

const tabs = (page: Page) => page.locator('.tab-bar__label');
const panes = (page: Page) => page.locator('.grid-tile');
const makes = (page: Page) => page.locator('.ed-window__says');
const create = (page: Page) => page.locator('[data-testid="start-create"]');
const numbers = async (at: Locator) => ((await at.textContent()) ?? '').match(/\d+/g)!.map(Number);

test.describe('build from my home', () => {
  test('makes a dashboard in two presses, and Undo takes all of it back', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    await expect(page.getByRole('dialog', { name: 'Build from my home' })).toBeVisible();
    const [tabCount] = await numbers(makes(page));
    await create(page).click();

    await expect(page.locator('.ed-window--page')).toHaveCount(0);
    // In the place of the empty tab, and the first one is open.
    await expect(tabs(page)).toHaveCount(tabCount + 1);
    await expect(tabs(page).first()).toHaveText('Home');
    await expect(tabs(page).last()).toHaveText('Showcase');
    await expect(page.locator('.tab-bar__tab--active')).toHaveText('Home');
    await expect(page.locator('text=HOUSE STATUS').first()).toBeVisible();
    // Nobody is in edit mode who did not ask for it.
    await expect(page.locator('[data-testid="edit-dock"]')).toHaveCount(0);

    await page.locator('.toast__action', { hasText: 'Undo' }).click();
    await expect(tabs(page)).toHaveText(['Home', 'Showcase']);
    await expect(page.locator('.start')).toBeVisible();
  });

  test('the page at the right follows every tick', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    const window = page.locator('.ed-window--page');
    const before = await numbers(makes(page));
    const kitchen = window.getByRole('checkbox', { name: /^Kitchen/ });
    const section = window.locator('.start-section', { has: page.getByRole('heading', { name: 'Kitchen' }) });

    // Off: its floor is shown, without it.
    await kitchen.uncheck();
    await expect(window.getByRole('tab', { selected: true })).toHaveText('Ground floor');
    await expect(section).toHaveCount(0);
    const without = await numbers(makes(page));
    expect(without[1]).toBe(before[1] - 1);
    // Some of the floor, not all of it.
    const floor = window.getByRole('checkbox', { name: /^Ground floor/ });
    expect(await floor.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);

    // On again, and in view.
    await kitchen.check();
    await expect(section).toBeInViewport();
    expect(await numbers(makes(page))).toEqual(before);

    // Also from another page.
    const bedroom = window.getByRole('checkbox', { name: /^Main bedroom/ });
    await bedroom.uncheck();
    await window.getByRole('tab', { name: 'Home' }).click();
    await bedroom.check();
    await expect(window.getByRole('tab', { selected: true })).toHaveText('Upstairs');
    await expect(
      window.locator('.start-section', { has: page.getByRole('heading', { name: 'Main bedroom' }) }),
    ).toBeInViewport();
    await window.getByRole('tab', { name: 'Ground floor' }).click();

    // A pane out of it, by pressing it, and back in from the list.
    const all = section.locator('.start-pane');
    const count = await all.count();
    const name = (await all.first().getAttribute('aria-label'))!.replace('Leave out ', '');
    await all.first().click();
    await expect(all).toHaveCount(count - 1);
    expect((await numbers(makes(page)))[2]).toBe(before[2] - 1);
    const more = section.getByRole('button', { name: /more for Kitchen/ });
    await expect(more).toBeFocused();
    await more.click();
    await page.getByRole('dialog', { name: 'Panes of Kitchen' }).getByRole('button', { name }).click();
    await expect(all).toHaveCount(count);
    await page.keyboard.press('Escape');
    // Only the list, not the window behind it.
    await expect(window).toBeVisible();

    // A whole floor out.
    await floor.uncheck();
    expect((await numbers(makes(page)))[0]).toBe(before[0] - 1);
    await create(page).click();
    await expect(page.locator('.tab-bar')).not.toContainText('Ground floor');
  });

  test('two rooms and the heating: from nothing, on one tab', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    const window = page.locator('.ed-window--page');
    await window.getByRole('button', { name: 'Nothing', exact: true }).click();
    await expect(makes(page)).toHaveText('Nothing is chosen');
    for (const name of ['Heating', 'Kitchen', 'Main bedroom'])
      await window.getByRole('checkbox', { name, exact: true }).check();
    await expect(makes(page)).toHaveText(/^3 tabs, 3 sections/);
    await window.getByRole('button', { name: 'All on one tab' }).click();
    await expect(makes(page)).toHaveText(/^1 tab, 3 sections/);
    await expect(window.getByRole('heading', { level: 3 })).toHaveText([
      'Heating',
      'Kitchen',
      'Main bedroom',
    ]);

    // A name goes to its section and changes nothing.
    const row = (name: string) => window.locator('.start-tick', { hasText: name });
    await window.getByRole('button', { name: /^Main bedroom/ }).click();
    await expect(window.getByRole('heading', { name: 'Main bedroom' })).toBeInViewport();
    await expect(row('Main bedroom')).toHaveClass(/is-here/);
    await expect(row('Heating')).not.toHaveClass(/is-here/);
    await expect(makes(page)).toHaveText(/^1 tab, 3 sections/);
    // One that is not there comes first.
    await window.getByRole('button', { name: /^Garage/ }).click();
    await expect(window.getByRole('checkbox', { name: 'Garage' })).toBeChecked();
    // Four sections are what the tabs are for.
    await expect(window.getByRole('button', { name: 'All on one tab' })).toHaveCount(0);
    await window.getByRole('checkbox', { name: 'Garage' }).uncheck();

    await create(page).click();
    await expect(tabs(page).first()).toHaveText('Home');
    await expect(page.locator('.header-tile__text')).toHaveText(['Heating', 'Kitchen', 'Main bedroom']);
  });

  test('nothing chosen is nothing to make', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    const window = page.locator('.ed-window--page');
    for (const box of await window.locator('.start-tick--head input').all()) await box.uncheck();
    await expect(makes(page)).toHaveText('Nothing is chosen');
    await expect(create(page)).toBeDisabled();
  });

  test('works with the keyboard alone', async ({ page }) => {
    await gotoFresh(page);
    const start = page.getByRole('button', { name: 'Build from my home' });
    await start.focus();
    await page.keyboard.press('Enter');
    const window = page.locator('.ed-window--page');
    await expect(window).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(start).toBeFocused();
    await page.keyboard.press('Enter');
    // After the cross the way to choose from nothing, then the first box.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(window.getByRole('button', { name: 'Nothing' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(window.getByRole('checkbox').first()).toBeFocused();
    await page.keyboard.press('Space');
    await expect(window.getByRole('tab').first()).toHaveText('Ground floor');
    // Back over the start of the window to its last button.
    await create(page).focus();
    await page.keyboard.press('Enter');
    await expect(tabs(page).first()).toHaveText('Ground floor');
    // What had the focus is gone. It is on the open tab, not at the top of the page.
    await expect(page.locator('.tab-bar__tab--active .tab-bar__label')).toBeFocused();
  });

  test('is two steps on a phone, with room for a finger', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).tap();
    const window = page.locator('.ed-window--page');
    await expect(window.locator('.start-page')).toHaveCount(0);
    const low = await window
      .locator('button, .start-tick')
      .evaluateAll((els) =>
        els.filter((el) => el.getBoundingClientRect().height < 48).map((el) => el.outerHTML),
      );
    expect(low).toEqual([]);
    await page.locator('[data-testid="start-next"]').tap();
    await expect(window.locator('.start-tick')).toHaveCount(0);
    await expect(window.locator('.start-page')).toContainText('Press a pane to leave it out');
    // The page of the phone, and nothing hangs out at the side.
    const wide = await window.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(wide).toBe(0);
    await window.getByRole('button', { name: 'Back' }).tap();
    await expect(window.locator('.start-tick').first()).toBeVisible();
    await page.locator('[data-testid="start-next"]').tap();
    await create(page).tap();
    await expect(page.locator('text=HOUSE STATUS').first()).toBeVisible();
    await context.close();
  });

  test('a second one gets names of its own, behind what is there', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    await create(page).click();
    const names = await tabs(page).allTextContents();
    await page.locator('[data-testid="edit-start"]').click();
    await page.locator('[data-testid="edit-more"]').click();
    await page.locator('[data-testid="edit-build-from-ha"]').click();
    await create(page).click();
    await expect(tabs(page)).toHaveCount(2 * names.length - 1);
    await expect(page.locator('.tab-bar__tab--active')).toHaveText('Home 2');
    await expect(page.locator('[data-testid="edit-more"]')).toBeFocused();
  });
});

test.describe('the other two ways', () => {
  test('a template: three to choose from, and the chosen one as a page', async ({ page }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'From a template' }).click();
    const window = page.getByRole('dialog', { name: 'From a template' });
    await expect(window.getByRole('radio')).toHaveText(['Smart Home Starter', 'Homestead Ops', 'Showcase']);
    await window.getByRole('radio', { name: 'Homestead Ops' }).click();
    await expect(window.getByRole('radio', { name: 'Homestead Ops' })).toBeChecked();
    // The arrows go through them, and Tab goes on to the page.
    await page.keyboard.press('ArrowDown');
    await expect(window.getByRole('radio', { name: 'Showcase' })).toBeFocused();
    await expect(window.getByRole('radio', { name: 'Showcase' })).toBeChecked();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    await expect(window.getByRole('region', { name: 'The page Homestead Ops' })).toBeFocused();
    // Samples, so nothing was looked for.
    await expect(window).not.toContainText('found a device');
    const [, headers, count] = await numbers(makes(page));
    await create(page).click();
    await expect(tabs(page)).toHaveText(['Homestead Ops', 'Showcase']);
    await expect(panes(page)).toHaveCount(headers + count);
  });

  test('empty: the grid with a first place, and the house beside it', async ({ page, browser }) => {
    await gotoFresh(page);
    await page.getByRole('button', { name: 'Start empty' }).click();
    const first = page.getByRole('button', { name: 'Add the first pane' });
    await expect(first).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search your home' })).toBeFocused();
    // Closed again, the place opens it.
    await page.keyboard.press('Escape');
    await expect(page.locator('.panel--add')).toHaveCount(0);
    await first.click();
    await expect(page.locator('.panel--add')).toBeVisible();
    // A room that is held over it says what it will be, and the place makes way.
    const kitchen = (await page.locator('.hrow--area', { hasText: 'Kitchen' }).boundingBox())!;
    await page.mouse.move(kitchen.x + 60, kitchen.y + 18);
    await page.mouse.down();
    await page.mouse.move(kitchen.x + 40, kitchen.y + 22);
    await page.mouse.move(400, 300, { steps: 6 });
    await expect(page.locator('.drag-chip')).toContainText('First section');
    await expect(first).toBeHidden();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    // Done with nothing on it: the three ways are there again.
    await page.locator('[data-testid="edit-done"]').click();
    await expect(page.locator('.start')).toBeVisible();

    // On a phone the house covers all of it, so the place comes first.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const phone = await context.newPage();
    await gotoFresh(phone);
    await phone.getByRole('button', { name: 'Start empty' }).tap();
    await expect(phone.locator('.panel--add')).toHaveCount(0);
    await phone.getByRole('button', { name: 'Add the first pane' }).tap();
    await expect(phone.locator('.panel--add')).toBeVisible();
    await context.close();
  });

  test('somebody who may not edit gets one quiet sentence', async ({ browser }) => {
    const server = new FakeRealmServer();
    const guest = await Device.open(browser, server, { admin: false });
    // In somebody's house there is no page of samples.
    await guest.expectTabs(['Home']);
    await expect(guest.page.locator('.start-quiet')).toHaveText(
      'There is nothing here yet. An administrator can set up this dashboard.',
    );
    await expect(guest.page.locator('.start')).toHaveCount(0);
    // One that has it from before gets no offer either.
    const samples = ['boiler_pressure', 'fuel_oil_level', 'ups_battery', 'nas_cpu'].map((id, i) => ({
      id,
      type: 'ValueTile',
      x: i * 3,
      y: 0,
      w: 3,
      h: 4,
      props: { entityId: `sensor.${id}` },
    }));
    server.storeFromElsewhere({ version: 5, tabs: [{ id: 's', name: 'Showcase', items: samples }] });
    await guest.expectTabs(['Showcase']);
    await moveIn(guest.page);
    await expect(guest.page.locator('[data-missing="demo"]').first()).toBeVisible();
    await expect(guest.page.locator('.start-offer')).toHaveCount(0);
    await guest.close();
  });
});

test.describe('in a house with devices of its own', () => {
  test('the templates say what they found, and what they left out', async ({ page }) => {
    await gotoFresh(page);
    await expect(page.locator('.start__known')).toContainText('sample house');
    await moveIn(page);
    await expect(page.locator('.start__known')).toHaveText(
      /^Home Assistant knows 4 floors, 28 rooms and \d+ devices\.$/,
    );
    await page.getByRole('button', { name: 'From a template' }).click();
    const window = page.locator('.ed-window--page');
    await expect(window.locator('.start-card__found')).toHaveText([
      'All 17 panes found a device',
      /^\d+ of 24 panes found a device$/,
      /^\d+ of 43 panes found a device$/,
    ]);
    await window.getByRole('radio', { name: 'Showcase' }).click();
    await expect(window.locator('.start-left')).toContainText('Left out');
  });

  test('the first pages out of the house take the place of the samples too', async ({ page }) => {
    await gotoFresh(page);
    await moveIn(page);
    await expect(tabs(page)).toHaveText(['Home', 'Showcase']);
    await page.getByRole('button', { name: 'Build from my home' }).click();
    await create(page).click();
    await expect(tabs(page).first()).toHaveText('Home');
    await expect(tabs(page).filter({ hasText: 'Showcase' })).toHaveCount(0);
    await page.locator('.toast__action', { hasText: 'Undo' }).click();
    await expect(tabs(page)).toHaveText(['Home', 'Showcase']);
  });

  test('a page of samples offers once to be filled', async ({ page }) => {
    await gotoFresh(page);
    await tabs(page).nth(1).click();
    // Without Home Assistant the samples are what there is.
    await expect(panes(page).first()).toBeVisible();
    await expect(page.locator('.start-offer')).toHaveCount(0);
    await moveIn(page);
    const offer = page.locator('.start-offer');
    await expect(offer).toBeVisible();
    // Edit mode moves nothing, also with it on the page.
    const top = async () => (await panes(page).first().boundingBox())!.y;
    const before = await top();
    await page.locator('[data-testid="edit-start"]').click();
    expect(await top()).toBe(before);
    await page.locator('[data-testid="edit-done"]').click();

    await offer.getByRole('button', { name: 'Fill with my devices' }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.locator('.toast')).toContainText(/\d+ of 43 panes found a device/);
    await expect(page.locator('[data-missing="demo"]')).toHaveCount(0);
    await page.locator('.toast__action', { hasText: 'Undo' }).click();
    await expect(offer).toBeVisible();
  });

  test('and leaves what somebody made on it alone, with a way back', async ({ page }) => {
    const pane = (id: string, x: number, y: number, type: string, props: object) => ({
      id,
      type,
      x,
      y,
      w: 3,
      h: 4,
      props,
    });
    const mine = [
      pane('lamp', 0, 0, 'ToggleTile', { entityId: 'light.floor_lamp', label: 'The good lamp' }),
      pane('desk', 3, 0, 'ValueTile', {
        entityId: 'sensor.study_climate_temperature',
        label: 'By my desk',
        thresholds: { alarm: { lt: 15 } },
      }),
      pane('old', 6, 0, 'NoLongerThere', { what: 'nobody knows' }),
    ];
    const samples = ['sensor.boiler_pressure', 'sensor.fuel_oil_level', 'sensor.ups_battery'].map(
      (entityId, i) => pane(`sample ${i}`, i * 3, 4, 'ValueTile', { entityId }),
    );
    await gotoFresh(page);
    await page.evaluate(
      (items) => {
        const tabs = [{ id: 't', name: 'Mine', items, alarmEntities: [] }];
        localStorage.setItem('realm:layout:overview', JSON.stringify({ version: 5, activeTabId: 't', tabs }));
      },
      [...mine, ...samples],
    );
    await page.reload();
    await moveIn(page);
    await page.getByRole('button', { name: 'Fill with my devices' }).click();
    await expect(page.locator('.toast')).toContainText(/\d of 3 panes found a device/);
    const kept = (key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
    const { items } = (await kept('realm:layout:overview')).tabs[0];
    expect(items).toEqual(expect.arrayContaining(mine));
    // The message is gone in six seconds, and this was not in edit mode.
    const [snapshot] = await kept('realm:layout:snapshots');
    expect(snapshot.name).toBe('Before filling');
    expect(snapshot.state.tabs[0].items).toHaveLength(6);
  });

  test('Replace devices has the best one beside each, and is one step', async ({ page }) => {
    await gotoFresh(page);
    await moveIn(page);
    await tabs(page).nth(1).click();
    await page.locator('[data-testid="edit-start"]').click();
    await page.locator('[data-testid="edit-more"]').click();
    await page.locator('[data-testid="edit-remap"]').click();
    const window = page.getByRole('dialog', { name: 'Replace devices' });
    const row = (name: string) => window.locator('.swap-row', { hasText: name });
    await expect(row('Sump pit').first().locator('.ent')).toContainText('Sump pump High water');
    const replace = window.locator('[data-testid="replace-devices"]');
    const [all] = await numbers(replace);

    // Another one, by typing.
    await row('Fuel Oil').locator('.ent').click();
    await page.keyboard.type('softener');
    const picker = page.getByRole('dialog', { name: 'Instead of Fuel Oil' });
    await picker
      .getByRole('button', { name: /softener/i })
      .first()
      .click();
    await expect(row('Fuel Oil').locator('.ent')).toContainText(/softener/i);
    // And one that stays.
    await row('Sump pit')
      .first()
      .getByRole('button', { name: /^Take .* away$/ })
      .click();
    await expect(replace).toHaveText(`Replace ${all - 1}`);

    const samples = page.locator('[data-missing="demo"]');
    const before = await samples.count();
    await replace.click();
    await expect(window).toHaveCount(0);
    expect(await samples.count()).toBeLessThan(before / 2);
    await page.locator('[data-testid="edit-undo"]').click();
    await expect(samples).toHaveCount(before);
    await expect(page.locator('[data-testid="edit-undo"]')).toBeDisabled();
  });
});
