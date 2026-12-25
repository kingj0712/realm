// A browser with Realm open in the real Home Assistant.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { RealmScreen } from '../tests/realmScreen';
import { HA_URL, SHOTS, TIME_ZONE, type Who } from './config';
import { signIn } from './homeAssistant';

// What Realm had on screen at one animation frame.
export interface Frame {
  tabs: string[];
  text: string;
  canEdit: boolean;
}

declare global {
  interface Window {
    realmFrames: Frame[];
  }
}

export interface DeviceOptions {
  as?: Who;
  width?: number;
  height?: number;
  // A phone: a finger instead of a mouse, and Home Assistant's narrow layout.
  phone?: boolean;
  // Written to localStorage before the first page loads.
  storage?: Record<string, unknown>;
  // Where to open. Null: nowhere yet.
  path?: string | null;
}

export class Device extends RealmScreen {
  // Everything the browser complained about, for the check at the end of a test.
  private complaints: string[] = [];
  private expected: RegExp[] = [
    // The demo's album covers and the integrations' icons come from the internet,
    // which the container cannot reach. Home Assistant answers 404 then.
    /api\/(media_player_proxy|brands)\//,
  ];
  private constructor(
    page: Page,
    readonly context: BrowserContext,
  ) {
    super(page);
  }

  static async open(browser: Browser, options: DeviceOptions = {}): Promise<Device> {
    const { as = 'admin', phone = false, storage = {}, path = '/realm' } = options;
    const { width = phone ? 390 : 1440, height = phone ? 844 : 900 } = options;
    const context = await browser.newContext({
      baseURL: HA_URL,
      timezoneId: TIME_ZONE,
      viewport: { width, height },
      ...(phone && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
    });
    const tokens = await signIn(as);
    await context.addInitScript(prepare, {
      // What Home Assistant's own page keeps after somebody has signed in.
      hassTokens: {
        ...tokens,
        hassUrl: HA_URL,
        clientId: `${HA_URL}/`,
        expires: Date.now() + tokens.expires_in * 1000,
      },
      ...storage,
    });
    const page = await context.newPage();
    const device = new Device(page, context);
    page.on('pageerror', (error) => device.complaints.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        device.complaints.push(`console ${message.type()}: ${message.text()} (${message.location().url})`);
      }
    });
    page.on('dialog', (dialog) => void dialog.accept());
    if (path !== null) await page.goto(path);
    return device;
  }

  // A test that breaks something on purpose says what the browser will say.
  expectComplaints(...about: RegExp[]) {
    this.expected.push(...about);
  }
  unexpected(): string[] {
    return this.complaints.filter((said) => !this.expected.some((about) => about.test(said)));
  }

  // The link to Home Assistant drops and stays down. Going offline does not end
  // a websocket that is open, it only keeps the next one from opening.
  async disconnect() {
    this.expectComplaints(/ERR_INTERNET_DISCONNECTED/);
    await this.context.setOffline(true);
    await this.page.evaluate(() => {
      const app = document.querySelector('home-assistant') as HTMLElement & {
        hass: { connection: { socket: WebSocket } };
      };
      app.hass.connection.socket.close();
    });
  }
  async reconnect() {
    await this.context.setOffline(false);
  }

  tile(id: string) {
    return this.page.locator(`[data-tile-id="${id}"]`);
  }
  // Home Assistant's own sidebar, not Realm's.
  sidebar(panel: string) {
    return this.page.locator(`#sidebar-panel-${panel}`);
  }
  stored(key: string): Promise<string | null> {
    return this.page.evaluate((k) => localStorage.getItem(k), key);
  }
  frames(): Promise<Frame[]> {
    return this.page.evaluate(() => window.realmFrames);
  }
  async shot(name: string) {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await this.page.screenshot({ path: join(SHOTS, `${name}.png`) });
  }
  async close() {
    await this.context.close();
  }
}

// `open` opens devices and looks after them: at the end of the test each one is
// asked whether its browser had anything to complain about.
export const test = base.extend<{ open: (options?: DeviceOptions) => Promise<Device> }>({
  open: async ({ browser }, run) => {
    const devices: Device[] = [];
    await run(async (options) => {
      const device = await Device.open(browser, options);
      devices.push(device);
      return device;
    });
    for (const device of devices) {
      expect.soft(device.unexpected(), 'nothing in the browser console').toEqual([]);
      await device.close();
    }
  },
});
export { expect };

// Runs in the page, before anything else, on every load. It may not use anything
// from this file.
function prepare(storage: Record<string, unknown>) {
  if (window !== window.top || !location.protocol.startsWith('http')) return;
  // Only the first time. A reload has to find what the last page left.
  if (!localStorage.getItem('test-ha:seeded')) {
    localStorage.setItem('test-ha:seeded', 'yes');
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, JSON.stringify(value));
  }

  const frames: Frame[] = [];
  window.realmFrames = frames;
  // The panel sits a few shadow roots deep, and which ones is Home Assistant's
  // business. So look for it, and look again when it is gone.
  const find = (root: ParentNode): Element | null => {
    for (const element of root.querySelectorAll('*')) {
      if (element.localName === 'realm-panel') return element;
      const inside = element.shadowRoot && find(element.shadowRoot);
      if (inside) return inside;
    }
    return null;
  };
  let panel: Element | null = null;
  const sample = () => {
    if (!panel?.isConnected) panel = find(document);
    const root = panel?.shadowRoot;
    const main = root?.querySelector<HTMLElement>('.shell__main');
    if (root && main) {
      const frame = {
        tabs: [...root.querySelectorAll('.tab-bar__label')].map((tab) => tab.textContent ?? ''),
        text: main.innerText.trim(),
        canEdit: root.querySelector('.shell__edit-toggle') !== null,
      };
      const last = frames.at(-1);
      if (!last || JSON.stringify(last) !== JSON.stringify(frame)) frames.push(frame);
    }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
}
