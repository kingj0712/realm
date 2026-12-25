// What a person sees and does in Realm, wherever it runs: in the pretend Home
// Assistant (fakeHa.ts) or in a real one (tests_ha/). Locators go through open
// shadow roots by themselves, so neither has to say how deep the panel sits.

import { expect, type Page } from '@playwright/test';

interface Tile {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: Record<string, unknown>;
}

// One header tile per tab, saying the tab's name, so a screen can be told
// apart by reading it.
export function dashboard(names: string[]) {
  return {
    version: 5,
    tabs: names.map((name) => {
      const id = name.toLowerCase().replace(/\s+/g, '-');
      const items: Tile[] = [
        { id: `${id}-title`, type: 'HeaderTile', x: 0, y: 0, w: 12, h: 2, props: { text: `${name} title` } },
        {
          id: `${id}-temp`,
          type: 'ValueTile',
          x: 0,
          y: 2,
          w: 3,
          h: 8,
          props: { entityId: 'sensor.outdoor_temperature', label: 'Outside' },
        },
      ];
      return { id, name, items, alarmEntities: [] as string[] };
    }),
  };
}

export class RealmScreen {
  constructor(readonly page: Page) {}

  tab(name: string) {
    return this.page.locator('.tab-bar__label', { hasText: name });
  }
  get openTab() {
    return this.page.locator('.tab-bar__tab--active .tab-bar__label');
  }
  get status() {
    return this.page.locator('[data-testid="save-status"] .save-status__text');
  }
  get bar() {
    return this.page.locator('[data-testid="storage-bar"]');
  }
  // Everything that is read out about saving, now.
  spoken() {
    return this.page
      .locator('.storage-bar [role="status"], [data-testid="save-status"] [role="status"]')
      .evaluateAll((els) => els.map((el) => el.textContent).filter(Boolean));
  }
  get dialog() {
    return this.page.getByRole('dialog', { name: 'Two versions of this dashboard' });
  }
  async expectTabs(names: string[]) {
    await expect(this.page.locator('.tab-bar__label')).toHaveText(names);
  }
  // The commands of edit mode, at the bottom of the screen.
  get dock() {
    return this.page.locator('[data-testid="edit-dock"]');
  }
  async edit() {
    await this.page.getByRole('button', { name: 'Edit this dashboard' }).click();
    await expect(this.dock).toBeVisible();
  }
  async done() {
    await this.page.getByRole('button', { name: 'Done, stop editing' }).click();
    await expect(this.dock).toHaveCount(0);
  }
  // One of the things behind More.
  async more(what: 'templates' | 'build-from-ha' | 'remap' | 'alarms' | 'snapshots' | 'reset') {
    await this.page.locator('[data-testid="edit-more"]').click();
    await this.page.locator(`[data-testid="edit-${what}"]`).click();
  }
  async importFile(text: string) {
    await this.page
      .locator('[data-testid="edit-import-file"]')
      .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  }
  // The question before the dashboard is replaced.
  question(title: string) {
    return this.page.getByRole('dialog', { name: title });
  }
  // Rename the open tab. The smallest edit that shows on every device.
  async renameOpenTab(name: string) {
    await this.page.getByRole('button', { name: 'rename', exact: true }).click();
    const input = this.page.getByRole('textbox', { name: 'rename tab' });
    await input.fill(name);
    await input.press('Enter');
    await expect(this.openTab).toHaveText(name);
  }
}
