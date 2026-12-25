// A device with Realm open in Home Assistant, for the Playwright tests.
//
// The server (fakeRealmServer.ts) lives in the test process, so any number of
// pages can share one, the way two devices share a Home Assistant. Each page
// gets a `hass` whose connection and callWS reach it through a binding. Nothing
// here touches a network.

import type { Browser, BrowserContext, Page } from '@playwright/test';
import { FakeRealmServer, type ServerMessage } from './fakeRealmServer';
import { RealmScreen } from './realmScreen';

export { FakeRealmServer };
export { dashboard } from './realmScreen';

// What was on screen at one animation frame.
export interface Frame {
  tabs: string[];
  text: string;
  canEdit: boolean;
}

export interface DeviceOptions {
  admin?: boolean;
  // How long the server takes for anything, in ms.
  delay?: number;
  width?: number;
  height?: number;
  // Written to localStorage before Realm runs for the first time.
  storage?: Record<string, unknown>;
  // Leave the connection out of hass, like a very old Home Assistant.
  withoutConnection?: boolean;
  // What hass.config.components says. Left out, Realm has to ask.
  components?: string[];
}

declare global {
  interface Window {
    fakeHa: {
      openPanel: () => void;
      closePanel: () => void;
      touchHass: () => void;
      event: (id: string, message: unknown) => void;
      setConnected: (up: boolean) => void;
      frames: Frame[];
    };
    realmServer: (request: { kind: string; id?: string; message?: unknown }) => Promise<{
      result?: unknown;
      error?: unknown;
    }>;
  }
}

export class Device extends RealmScreen {
  readonly errors: string[] = [];
  // Every question the browser asked. They are all answered with yes.
  readonly asked: string[] = [];
  private subscriptions = new Map<string, () => void>();
  private constructor(
    page: Page,
    readonly context: BrowserContext,
    readonly server: FakeRealmServer,
    public admin: boolean,
    public delay: number,
  ) {
    super(page);
  }

  static async open(browser: Browser, server: FakeRealmServer, options: DeviceOptions = {}): Promise<Device> {
    const { admin = true, delay = 0, width = 1440, height = 900, storage = {} } = options;
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const device = new Device(page, context, server, admin, delay);
    page.on('pageerror', (e) => device.errors.push(e.message));
    page.on('dialog', (d) => {
      device.asked.push(d.message());
      void d.accept();
    });
    await page.exposeFunction(
      'realmServer',
      (request: { kind: string; id?: string; message?: ServerMessage }) => device.answer(request),
    );
    await page.addInitScript(pretendHomeAssistant, {
      admin,
      withoutConnection: options.withoutConnection === true,
      components: options.components,
      storage,
    });
    await page.goto('/tests/fake-ha.html#/');
    return device;
  }

  private async answer(request: { kind: string; id?: string; message?: ServerMessage }) {
    if (request.kind === 'hello') {
      // A new page. Whatever the last one had open is gone.
      this.closeSubscriptions();
      return {};
    }
    if (this.delay > 0) await new Promise((resolve) => setTimeout(resolve, this.delay));
    try {
      if (request.kind === 'subscribe') {
        const id = request.id!;
        const close = this.server.subscribe(this.admin, (message) => {
          this.page
            .evaluate(([to, m]) => window.fakeHa.event(to as string, m), [id, message] as const)
            .catch(() => undefined);
        });
        this.subscriptions.set(id, close);
        return {};
      }
      if (request.kind === 'unsubscribe') {
        this.subscriptions.get(request.id!)?.();
        this.subscriptions.delete(request.id!);
        return {};
      }
      return { result: this.server.handle(this.admin, request.message!) };
    } catch (error) {
      return { error };
    }
  }

  private closeSubscriptions() {
    this.subscriptions.forEach((close) => close());
    this.subscriptions.clear();
  }

  async disconnect() {
    this.closeSubscriptions();
    await this.page.evaluate(() => window.fakeHa.setConnected(false));
  }
  async reconnect() {
    await this.page.evaluate(() => window.fakeHa.setConnected(true));
  }

  stored(key: string): Promise<string | null> {
    return this.page.evaluate((k) => localStorage.getItem(k), key);
  }
  frames(): Promise<Frame[]> {
    return this.page.evaluate(() => window.fakeHa.frames);
  }
  async close() {
    await this.context.close();
  }
}

// Runs in the page, before anything else, on every load. It may not use
// anything from this file.
function pretendHomeAssistant(options: {
  admin: boolean;
  withoutConnection: boolean;
  components?: string[];
  storage: Record<string, unknown>;
}) {
  // Only on the first load. A reload has to find what the last page left.
  if (!localStorage.getItem('fake-ha:seeded')) {
    localStorage.setItem('fake-ha:seeded', 'yes');
    for (const [key, value] of Object.entries(options.storage)) {
      localStorage.setItem(key, JSON.stringify(value));
    }
  }

  const callbacks = new Map<string, (message: unknown) => void>();
  const listeners: Record<string, Set<() => void>> = { ready: new Set(), disconnected: new Set() };
  const lost = { error: { code: 3, message: 'Connection lost' } };
  let pending: Array<(error: unknown) => void> = [];
  let count = 0;
  const pageToken = Math.random().toString(36).slice(2);

  const ask = (request: { kind: string; id?: string; message?: unknown }) =>
    new Promise<unknown>((resolve, reject) => {
      if (!connection.connected) {
        reject(lost);
        return;
      }
      pending.push(reject);
      void window.realmServer(request).then((answer) => {
        if (!pending.includes(reject)) return;
        pending = pending.filter((p) => p !== reject);
        if (answer.error) reject(answer.error);
        else resolve(answer.result);
      });
    });

  const connection = {
    connected: true,
    addEventListener: (event: string, run: () => void) => listeners[event].add(run),
    removeEventListener: (event: string, run: () => void) => listeners[event].delete(run),
    subscribeMessage: async (callback: (message: unknown) => void, message: { type: string }) => {
      const id = `${pageToken}-${++count}`;
      if (message.type !== 'realm/subscribe') throw { code: 'unknown_command', message: 'Unknown command.' };
      callbacks.set(id, callback);
      await ask({ kind: 'subscribe', id });
      return async () => {
        callbacks.delete(id);
        await ask({ kind: 'unsubscribe', id });
      };
    },
  };

  const freshHass = () => ({
    states: {},
    user: { is_admin: options.admin },
    config: { state: 'RUNNING', components: options.components },
    callWS: (message: unknown) => ask({ kind: 'call', message }),
    ...(options.withoutConnection ? {} : { connection }),
  });

  type Panel = HTMLElement & { hass: unknown };
  const panel = () => document.querySelector('realm-panel') as Panel | null;

  const frames: Frame[] = [];
  const sample = () => {
    const root = panel()?.shadowRoot;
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

  window.fakeHa = {
    frames,
    openPanel: () => {
      const element = document.createElement('realm-panel') as Panel;
      element.hass = freshHass();
      document.querySelector('home-assistant')!.append(element);
    },
    closePanel: () => panel()?.remove(),
    touchHass: () => {
      const element = panel();
      if (element) element.hass = freshHass();
    },
    event: (id, message) => callbacks.get(id)?.(message),
    setConnected: (up) => {
      connection.connected = up;
      if (!up) {
        callbacks.clear();
        const waiting = pending;
        pending = [];
        waiting.forEach((reject) => reject(lost));
      }
      listeners[up ? 'ready' : 'disconnected'].forEach((run) => run());
    },
  };
  void window.realmServer({ kind: 'hello' });
}
