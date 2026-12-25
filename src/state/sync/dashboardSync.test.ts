import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeRealmServer, type ServerMessage } from '../../../tests/fakeRealmServer';
import type { LayoutItem } from '../../edit/types';
import type { HassConnection, HassLike } from '../../types';
import { createDashboardStore } from '../dashboardStore';
import { LAYOUT_VERSION, activeTabOf, type DashboardState } from '../model';
import { createLocalDashboardStorage } from '../storage';
import { sameContent } from './content';
import { createDashboardSync } from './dashboardSync';
import { createDeviceCache, type StorageArea } from './deviceCache';
import type { SyncNotice } from './engine';

// The real store, engine, cache and adapter, wired as in src/state/index.ts,
// against a Home Assistant that really stores. engine.test.ts plays out single
// races by hand; here whole devices talk to each other.

const LOCAL_KEY = 'realm:layout:overview';
const LOCAL_SNAPSHOTS = 'realm:layout:snapshots';

const tile = (id: string): LayoutItem => ({ id, type: 'value', x: 0, y: 0, w: 1, h: 2, props: {} });
const doc = (names: string[], tiles: string[] = []): DashboardState => ({
  version: LAYOUT_VERSION,
  tabs: names.map((name, i) => ({
    id: name.toLowerCase(),
    name,
    items: i === 0 ? tiles.map((id, n) => ({ ...tile(id), x: n % 12, y: 2 * Math.floor(n / 12) })) : [],
    alarmEntities: [],
  })),
  activeTabId: names[0].toLowerCase(),
});
const DEFAULT = doc(['Welcome', 'Showcase']);

function memoryArea(): StorageArea & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const settled = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

// Time for everyone in one test.
class WorldClock {
  t = 1_000_000;
  private timers = new Map<number, { at: number; run: () => void }>();
  private next = 1;
  now = () => this.t;
  set = (run: () => void, ms: number) => {
    this.timers.set(this.next, { at: this.t + ms, run });
    return this.next++;
  };
  clear = (id: unknown) => void this.timers.delete(id as number);
  async pass(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = [...this.timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.t = Math.max(this.t, due[1].at);
      due[1].run();
      await settled();
    }
    this.t = end;
  }
}

// home-assistant-js-websocket as far as Realm can see it: messages keep their
// order, everything takes a moment, and a dropped socket takes with it whatever
// was still under way, in either direction.
class Wire implements HassConnection {
  connected = true;
  subscribeCalls = 0;
  private queue: Array<() => void> = [];
  private pending = new Set<(error: unknown) => void>();
  private closers = new Set<() => void>();
  private listeners = { ready: new Set<() => void>(), disconnected: new Set<() => void>() };
  constructor(
    private server: FakeRealmServer,
    private admin: boolean,
  ) {}

  get busy() {
    return this.queue.length > 0;
  }
  step() {
    this.queue.shift()?.();
  }
  addEventListener = (event: 'ready' | 'disconnected', run: () => void) =>
    void this.listeners[event].add(run);
  removeEventListener = (event: 'ready' | 'disconnected', run: () => void) =>
    void this.listeners[event].delete(run);
  get listenerCount() {
    return this.listeners.ready.size + this.listeners.disconnected.size;
  }

  private ask<T>(run: () => T): Promise<T> {
    if (!this.connected) return Promise.reject({ error: { code: 3, message: 'Connection lost' } });
    return new Promise((resolve, reject) => {
      this.pending.add(reject);
      this.queue.push(() => {
        let answer: () => void;
        try {
          const result = run();
          answer = () => resolve(result);
        } catch (error) {
          answer = () => reject(error);
        }
        this.queue.push(() => {
          this.pending.delete(reject);
          answer();
        });
      });
    });
  }

  call = (message: ServerMessage) => this.ask(() => this.server.handle(this.admin, message));
  subscribeMessage: HassConnection['subscribeMessage'] = async (callback) => {
    this.subscribeCalls += 1;
    const close = await this.ask(() => {
      const end = this.server.subscribe(this.admin, (m) => this.queue.push(() => callback(m)));
      this.closers.add(end);
      return () => {
        this.closers.delete(end);
        end();
      };
    });
    return async () => close();
  };
  drop() {
    this.connected = false;
    this.queue = [];
    this.closers.forEach((close) => close());
    this.closers.clear();
    const lost = [...this.pending];
    this.pending.clear();
    lost.forEach((reject) => reject({ error: { code: 3, message: 'Connection lost' } }));
    this.listeners.disconnected.forEach((run) => run());
  }
  comeBack() {
    this.connected = true;
    this.listeners.ready.forEach((run) => run());
  }
}

let pages = 0;

class Page {
  alive = true;
  readonly wire: Wire;
  readonly notices: SyncNotice[] = [];
  readonly element = {};
  hass: HassLike;
  readonly sync;
  private made: ReturnType<typeof createDashboardStore> | null = null;

  constructor(
    readonly world: World,
    readonly area: ReturnType<typeof memoryArea>,
    readonly admin = true,
  ) {
    this.wire = new Wire(world.server, admin);
    const id = `page-${++pages}`;
    this.hass = this.freshHass();
    this.sync = createDashboardSync({
      local: createLocalDashboardStorage(() => area),
      cache: createDeviceCache(() => area, id, world.clock.now),
      clientId: id,
      clock: {
        now: world.clock.now,
        // A page that is gone does nothing any more.
        setTimeout: (run, ms) => world.clock.set(() => this.alive && run(), ms),
        clearTimeout: world.clock.clear,
      },
      makeDefault: () => structuredClone(DEFAULT),
      isDefault: (d) => sameContent(d, DEFAULT),
      notify: (n) => this.notices.push(n),
    });
  }
  freshHass(): HassLike {
    return {
      states: {},
      connection: this.wire,
      callWS: <T>(m: ServerMessage) => this.wire.call(m) as Promise<T>,
      user: { is_admin: this.admin },
      config: { state: 'RUNNING' },
    };
  }
  mount() {
    this.sync.setHass(this.hass);
    this.sync.mount(this.element, true);
    return this;
  }
  unmount() {
    this.sync.unmount(this.element);
  }
  // Like React: the store is made by the first thing that wants a dashboard,
  // and nothing does before the gate is open.
  get store() {
    if (!this.sync.engine.getState().ready) throw new Error('the gate is still closed');
    if (!this.made) {
      this.made = createDashboardStore({
        storage: this.sync.storage,
        makeDefault: () => structuredClone(DEFAULT),
        now: this.world.clock.now,
      });
      this.sync.attachStore(this.made);
    }
    return this.made;
  }
  get actions() {
    return this.store.getState().actions;
  }
  get doc() {
    return this.store.getState().history.present;
  }
  get tabNames() {
    return this.doc.tabs.map((t) => t.name);
  }
  get state() {
    return this.sync.engine.getState();
  }
  close() {
    this.alive = false;
    this.wire.drop();
  }
}

class World {
  readonly clock = new WorldClock();
  readonly server = new FakeRealmServer();
  readonly pages: Page[] = [];

  open(area = memoryArea(), admin = true): Page {
    const page = new Page(this, area, admin).mount();
    this.pages.push(page);
    return page;
  }
  reload(page: Page): Page {
    this.close(page);
    return this.open(page.area, page.admin);
  }
  close(page: Page) {
    page.close();
    this.pages.splice(this.pages.indexOf(page), 1);
  }
  closeAll() {
    [...this.pages].forEach((page) => this.close(page));
  }
  // For what may never be quiet: pass() waits for the last message.
  async passAtMost(ms: number, steps = 400) {
    for (let left = ms; left > 0; left -= 250) {
      await this.clock.pass(250);
      for (; steps > 0 && this.pages.some((p) => p.wire.busy); steps--) {
        this.pages.forEach((p) => p.wire.step());
        await settled();
      }
    }
  }
  // Deliver everything that is on its way.
  async deliver() {
    await settled();
    while (this.pages.some((p) => p.wire.busy)) {
      this.pages.forEach((p) => p.wire.step());
      await settled();
    }
  }
  async pass(ms: number) {
    for (let left = ms; left > 0; left -= 250) {
      await this.clock.pass(Math.min(250, left));
      await this.deliver();
    }
  }
}

afterEach(() => vi.restoreAllMocks());

describe('two devices', () => {
  async function two() {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home', 'Garage'], ['a']));
    const desk = world.open();
    const wall = world.open();
    await world.deliver();
    return { world, desk, wall };
  }

  it('see each other’s edits and keep their own tab open', async () => {
    const { world, desk, wall } = await two();
    wall.actions.switchTab('garage');
    desk.actions.addTile({ type: 'value', w: 2, h: 2, props: {} });
    await world.pass(1500);
    expect(world.server.revision).toBe(2);
    expect(wall.doc.tabs[0].items).toHaveLength(2);
    expect(activeTabOf(wall.doc).id).toBe('garage');
    expect(activeTabOf(desk.doc).id).toBe('home');
    // Switching tabs reached nobody.
    await world.pass(5000);
    expect(world.server.revision).toBe(2);
    expect(world.server.dashboard).not.toHaveProperty('activeTabId');
  });

  it('falls back to the first tab when the open one was deleted elsewhere', async () => {
    const { world, desk, wall } = await two();
    wall.actions.switchTab('garage');
    desk.actions.deleteTab('garage');
    await world.pass(1500);
    expect(activeTabOf(wall.doc).id).toBe('home');
  });

  it('does not make the other device’s change an undo step, or let undo take it out', async () => {
    const { world, desk, wall } = await two();
    wall.actions.renameTab('garage', 'Barn');
    await world.pass(1500);
    desk.actions.renameTab('home', 'House');
    await world.pass(1500);
    expect(wall.tabNames).toEqual(['House', 'Barn']);
    expect(wall.store.getState().history.past).toHaveLength(0);
    wall.actions.undo();
    await world.pass(1500);
    expect(desk.tabNames).toEqual(['House', 'Barn']);
  });

  it('keeps a selection that still exists and drops one that does not', async () => {
    const { world, desk, wall } = await two();
    const id = desk.actions.addTile({ type: 'value', w: 2, h: 2, props: {} });
    await world.pass(1500);
    wall.actions.selectTile('a');
    desk.actions.updateTile(id, { w: 3 });
    await world.pass(1500);
    expect(wall.store.getState().selectedTileId).toBe('a');
    desk.actions.changeItems((items) => items.filter((it) => it.id !== 'a'));
    await world.pass(1500);
    expect(wall.store.getState().selectedTileId).toBeNull();
  });

  it('undo, import and reset are edits and reach the other device', async () => {
    const { world, desk, wall } = await two();
    desk.actions.renameTab('home', 'House');
    await world.pass(1500);
    desk.actions.undo();
    await world.pass(1500);
    expect(wall.tabNames).toEqual(['Home', 'Garage']);
    desk.actions.importLayout(JSON.stringify(doc(['Imported'])));
    await world.pass(1500);
    expect(wall.tabNames).toEqual(['Imported']);
    desk.actions.resetLayout();
    await world.pass(1500);
    expect(wall.tabNames).toEqual(['Welcome', 'Showcase']);
    desk.actions.undo();
    await world.pass(1500);
    expect(wall.tabNames).toEqual(['Imported']);
  });

  it('share snapshots, and a restore keeps the open tab', async () => {
    const { world, desk, wall } = await two();
    desk.actions.saveSnapshot('Before');
    await world.deliver();
    expect(wall.store.getState().snapshots.map((s) => s.name)).toEqual(['Before']);
    desk.actions.renameTab('home', 'House');
    await world.pass(1500);
    wall.actions.switchTab('garage');
    wall.actions.restoreSnapshot(wall.store.getState().snapshots[0].id);
    expect(activeTabOf(wall.doc).id).toBe('garage');
    await world.pass(1500);
    expect(desk.tabNames).toEqual(['Home', 'Garage']);
    wall.actions.renameSnapshot(wall.store.getState().snapshots[0].id, 'Before the move');
    await world.deliver();
    expect(desk.store.getState().snapshots.map((s) => s.name)).toEqual(['Before the move']);
    wall.actions.deleteSnapshot(wall.store.getState().snapshots[0].id);
    await world.deliver();
    expect(desk.store.getState().snapshots).toEqual([]);
  });

  it('does not save a repaired layout until someone edits', async () => {
    const world = new World();
    const stacked = doc(['Home'], ['a', 'b']);
    stacked.tabs[0].items.forEach((it) => (it.x = 0));
    world.server.storeFromElsewhere(stacked);
    const pages = [world.open(), world.open()];
    await world.deliver();
    // On screen from here on. A store made after the wait would have nothing to
    // save during it, whatever the engine does.
    expect(pages.map((page) => page.doc.tabs[0].items[1].x)).not.toContain(0);
    await world.pass(5000);
    expect(world.server.revision).toBe(1);
    pages[0].actions.renameTab('home', 'House');
    await world.pass(1500);
    expect(world.server.revision).toBe(2);
    expect(pages[1].state.phase).toBe('saved');
  });

  it('settles after a snapshot with overlapping tiles is restored', async () => {
    const { world, desk, wall } = await two();
    const stacked = doc(['Home'], ['a', 'b']);
    stacked.tabs[0].items.forEach((it) => (it.x = 0));
    desk.actions.restoreVersion(stacked);
    // Not on top of each other, as after a reload.
    expect(desk.doc.tabs[0].items[1].x).not.toBe(0);
    await world.passAtMost(5000);
    expect(world.server.revision).toBe(2);
    expect([desk.state.phase, wall.state.phase]).toEqual(['saved', 'saved']);
  });
});

// Two windows of one browser share its localStorage, and nothing else.
describe('two windows on one device', () => {
  const extra = { type: 'value', w: 1, h: 2, props: {} };
  async function windows() {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home'], ['a']));
    const area = memoryArea();
    const first = world.open(area);
    const second = world.open(area);
    await world.deliver();
    return { world, area, first, second };
  }

  it('loses nothing when a reload finds the edits of a window that is still open', async () => {
    const { world, area, first, second } = await windows();
    // Home Assistant restarts: the web server is up, Realm is not yet.
    world.server.installed = false;
    const one = second.actions.addTile(extra);
    await world.pass(3000);
    const reloaded = world.reload(first);
    await world.pass(500);
    expect(JSON.stringify(reloaded.doc)).toContain(one);
    const two = second.actions.addTile(extra);
    await world.pass(500);
    world.close(second);

    world.server.installed = true;
    await world.pass(70_000);
    expect(reloaded.state.phase).toBe('saved');
    const kept = JSON.stringify([world.server.dashboard, reloaded.sync.browserCopies([])]);
    expect(kept).toContain(one);
    expect(kept).toContain(two);
    // And after the next reload it is asked about, not forgotten.
    const again = world.open(area);
    await world.deliver();
    expect(JSON.stringify([again.doc, again.sync.browserCopies([])])).toContain(two);
  });

  it('gives each window its own slot when a second one opens on unsent edits', async () => {
    const { world, area, first, second } = await windows();
    world.close(second);
    first.wire.drop();
    const before = first.actions.addTile(extra);
    const slots = () => [...area.data.keys()].filter((key) => key.includes('unsent'));
    const one = world.reload(first);
    one.wire.drop();
    // Moved along with the page, not copied on every reload.
    expect(slots()).toHaveLength(1);
    const two = world.open(area);
    two.wire.drop();
    const mine = one.actions.addTile(extra);
    const other = two.actions.addTile(extra);
    expect(slots()).toHaveLength(2);
    const stored = [...area.data.values()].join();
    for (const id of [before, mine, other]) expect(stored).toContain(id);
  });

  it('asks when the other window saved after the edits that were left behind', async () => {
    const { world, area, first, second } = await windows();
    first.wire.drop();
    const mine = first.actions.addTile(extra);
    // Another one: two of the same are no question.
    const theirs = second.actions.addTile({ ...extra, props: { label: 'Other' } });
    await world.pass(3000);
    expect(world.server.revision).toBe(2);
    world.closeAll();

    // The cached dashboard is revision 2 now, the edits were made on 1.
    const again = world.open(area);
    await world.pass(5000);
    expect(again.state.phase).toBe('conflict');
    expect(world.server.revision).toBe(2);
    expect(JSON.stringify(world.server.dashboard)).toContain(theirs);
    expect(JSON.stringify(again.doc)).toContain(mine);
  });
});

describe('what stays in the browser', () => {
  it('writes the browser’s own keys, and only those, without the integration', async () => {
    const world = new World();
    world.server.installed = false;
    const page = world.open();
    await world.deliver();
    page.actions.renameTab('welcome', 'Mine');
    page.actions.saveSnapshot('One');
    await world.pass(5000);
    expect([...page.area.data.keys()].sort()).toEqual([LOCAL_KEY, LOCAL_SNAPSHOTS]);
    expect(JSON.parse(page.area.data.get(LOCAL_KEY)!)).toMatchObject({ activeTabId: 'welcome' });
    expect(page.sync.browserCopies([])).toEqual([]);
  });

  it('never touches the old dashboard once Home Assistant has one', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Shared']));
    const area = memoryArea();
    const own = JSON.stringify(doc(['Old one'], ['x']));
    const snapshots = JSON.stringify([
      { id: 's', name: 'Old snapshot', createdAt: '2026-01-01T00:00:00Z', state: doc(['Older']) },
    ]);
    area.setItem(LOCAL_KEY, own);
    area.setItem(LOCAL_SNAPSHOTS, snapshots);
    const page = world.open(area);
    await world.deliver();
    expect(page.tabNames).toEqual(['Shared']);
    page.actions.addTab('New');
    page.actions.switchTab('shared');
    page.actions.saveSnapshot('Now');
    await world.pass(1500);
    expect(area.data.get(LOCAL_KEY)).toBe(own);
    expect(area.data.get(LOCAL_SNAPSHOTS)).toBe(snapshots);

    const copies = page.sync.browserCopies(page.store.getState().snapshots);
    expect(copies.map((c) => c.name)).toEqual(['Dashboard from this browser', 'Old snapshot']);
    page.actions.restoreVersion(copies[0].state);
    await world.pass(1500);
    expect(world.server.dashboard).toMatchObject({ tabs: [{ name: 'Old one' }] });
    // It is the current dashboard now, so it is not only in this browser.
    expect(page.sync.browserCopies([]).map((c) => c.name)).toEqual(['Old snapshot']);
    page.actions.undo();
    expect(page.tabNames).toEqual(['Shared', 'New']);
  });

  it('moves the dashboard with one call and leaves the old copy where it was', async () => {
    const world = new World();
    const area = memoryArea();
    area.setItem(LOCAL_KEY, JSON.stringify(doc(['Mine', 'Two'])));
    const page = world.open(area);
    await world.deliver();
    expect(page.state).toMatchObject({ canMove: true, shared: false });
    page.actions.switchTab('two');
    page.sync.engine.moveToHomeAssistant();
    await world.deliver();
    expect(world.server.dashboard).toMatchObject({ tabs: [{ name: 'Mine' }, { name: 'Two' }] });
    expect(activeTabOf(page.doc).id).toBe('two');
    page.actions.renameTab('mine', 'Changed');
    await world.pass(1500);
    expect(area.data.get(LOCAL_KEY)).toContain('"name":"Mine"');
    expect(page.notices).toEqual([{ type: 'moved' }]);
  });

  it('opens on the same tab after a reload', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home', 'Garage']));
    let page = world.open();
    await world.deliver();
    page.actions.switchTab('garage');
    page = world.reload(page);
    // Before anything arrives.
    expect(activeTabOf(page.doc).id).toBe('garage');
    await world.deliver();
    expect(activeTabOf(page.doc).id).toBe('garage');
  });
});

describe('the element comes and goes', () => {
  it('keeps one subscription through a flood of hass updates, remounts and a second element', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home']));
    const page = world.open();
    await world.deliver();
    for (let i = 0; i < 50; i++) page.sync.setHass(page.freshHass());
    await world.deliver();
    expect(page.wire.subscribeCalls).toBe(1);
    expect(world.server.subscriberCount).toBe(1);
    expect(page.wire.listenerCount).toBe(2);

    page.unmount();
    await world.deliver();
    expect(world.server.subscriberCount).toBe(0);
    expect(page.wire.listenerCount).toBe(0);

    // Home Assistant attaches the new element before it drops the old one.
    page.sync.mount(page.element, true);
    const second = {};
    page.sync.mount(second, true);
    page.unmount();
    await world.deliver();
    expect(world.server.subscriberCount).toBe(1);
    page.sync.unmount(second);
    await world.deliver();
    expect(world.server.subscriberCount).toBe(0);
  });

  it('moves to a new connection when hass brings one', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home']));
    const page = world.open();
    await world.deliver();
    const next = new Wire(world.server, true);
    page.sync.setHass({ ...page.hass, connection: next });
    page.wire.step();
    await settled();
    while (next.busy) {
      next.step();
      await settled();
    }
    expect(world.server.subscriberCount).toBe(1);
    expect(page.state.phase).toBe('saved');
  });

  it('sends the last edit when the panel is closed right after it, and when the page is hidden', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home']));
    const page = world.open();
    await world.deliver();
    page.actions.renameTab('home', 'House');
    page.unmount();
    await world.deliver();
    expect(world.server.dashboard).toMatchObject({ tabs: [{ name: 'House' }] });

    page.sync.mount(page.element, true);
    await world.deliver();
    page.actions.renameTab('home', 'Cabin');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await world.deliver();
    expect(world.server.dashboard).toMatchObject({ tabs: [{ name: 'Cabin' }] });
  });

  it('asks before the page closes only when that would lose edits', async () => {
    const world = new World();
    world.server.storeFromElsewhere(doc(['Home']));
    const page = world.open();
    await world.deliver();
    const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    page.wire.drop();
    page.actions.renameTab('home', 'House');
    // They wait on the device.
    expect(asks()).toBe(false);
    const setItem = page.area.setItem;
    page.area.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    page.actions.renameTab('home', 'Cabin');
    expect(asks()).toBe(true);
    // Also from another page of Home Assistant, where the panel is closed.
    page.unmount();
    expect(asks()).toBe(true);
    page.sync.mount(page.element, true);
    page.wire.comeBack();
    await world.pass(1500);
    expect(world.server.dashboard).toMatchObject({ tabs: [{ name: 'Cabin' }] });
    expect(asks()).toBe(false);
    page.area.setItem = setItem;
  });

  it('takes over without a reload when Realm is set up in Home Assistant', async () => {
    const world = new World();
    world.server.installed = false;
    const page = world.open();
    page.sync.setHass({ ...page.hass, config: { state: 'RUNNING', components: ['light'] } });
    await world.deliver();
    expect(page.state).toMatchObject({ phase: 'local', shared: false });
    world.server.installed = true;
    page.sync.setHass({ ...page.hass, config: { state: 'RUNNING', components: ['light', 'realm'] } });
    await world.deliver();
    expect(page.state).toMatchObject({ phase: 'saved', shared: true });
  });

  it('starts from the browser when hass cannot do websocket commands', () => {
    const world = new World();
    const page = new Page(world, memoryArea());
    page.hass = { states: {} };
    page.mount();
    expect(page.state).toMatchObject({ phase: 'local', ready: true });
    expect(page.tabNames).toEqual(['Welcome', 'Showcase']);
  });
});

// ---- the whole thing, shaken ------------------------------------------------
// Three devices edit, drop off, reload and answer conflicts in a random order.
// Tiles are only ever added, each with its own id, so "never lose a dashboard"
// becomes something to count: in the end every tile ever added is in the shared
// dashboard or in a version that was kept.
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function shake(seed: number, start: (world: World) => Page[]): Promise<void> {
  const next = random(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
  const world = new World();
  const slots = start(world);
  const added: string[] = [];

  for (let step = 0; step < 250; step++) {
    const i = Math.floor(next() * slots.length);
    const page = slots[i];
    const roll = next();
    const open = page.sync.engine.getState().ready;
    if (roll < 0.35) {
      page.wire.step();
      await settled();
    } else if (roll < 0.5) {
      await world.clock.pass(Math.floor(next() * 1500));
    } else if (roll < 0.68) {
      // Each about something of its own. Two dashboards in which only the ids are different
      // are the same one, and then one of them is enough.
      const props = { label: `${added.length}` };
      if (open) added.push(page.actions.addTile({ type: 'value', w: 1, h: 2, props }));
    } else if (roll < 0.76) {
      if (open) page.actions.setEditing(!page.store.getState().isEditing);
    } else if (roll < 0.8) {
      if (open) page.actions.switchTab(pick(['home', 'garage']));
    } else if (roll < 0.86) {
      if (page.wire.connected) page.wire.drop();
      else page.wire.comeBack();
      await settled();
    } else if (roll < 0.89) {
      slots[i] = world.reload(page);
      // Now and then the new page has no connection either.
      if (next() < 0.2) slots[i].wire.drop();
      await settled();
    } else if (roll < 0.93) {
      page.sync.engine.showNewer();
    } else if (roll < 0.95) {
      page.sync.engine.moveToHomeAssistant();
      await settled();
    } else if (roll < 0.98) {
      void page.sync.engine.resolveConflict(pick(['mine', 'theirs']));
      await settled();
    } else {
      page.unmount();
      page.sync.mount(page.element, true);
    }
  }

  // Everyone comes back, finishes editing and answers what is asked.
  for (let round = 0; round < 12; round++) {
    for (const page of slots) {
      if (!page.wire.connected) page.wire.comeBack();
      await world.deliver();
      page.actions.setEditing(false);
      page.sync.engine.moveToHomeAssistant();
      void page.sync.engine.resolveConflict(pick(['mine', 'theirs']));
      await world.deliver();
    }
    await world.pass(1000);
  }
  await world.pass(70_000);

  expect(slots.map((p) => p.state.phase)).toEqual(['saved', 'saved', 'saved']);
  for (const page of slots) {
    expect(sameContent(page.doc, world.server.dashboard as DashboardState)).toBe(true);
  }
  expect(world.server.subscriberCount).toBe(slots.length);
  const everything = JSON.stringify([
    world.server.dashboard,
    world.server.snapshots,
    slots.map((p) => p.sync.browserCopies([])),
  ]);
  expect(added.length).toBeGreaterThan(5);
  expect(added.filter((id) => !everything.includes(id))).toEqual([]);
}

describe('any order of events loses nothing and ends in agreement', () => {
  const runs = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
  const onServer = (world: World) => world.server.storeFromElsewhere(doc(['Home', 'Garage']));

  it.each(runs(30))('on three devices (run %i)', (seed) =>
    shake(seed, (world) => {
      onServer(world);
      return [world.open(), world.open(), world.open()];
    }),
  );

  it.each(runs(30))('when two of them are windows of one browser (run %i)', (seed) =>
    shake(seed, (world) => {
      onServer(world);
      const area = memoryArea();
      return [world.open(area), world.open(area), world.open()];
    }),
  );

  it.each(runs(30))('when each starts with a dashboard of its own (run %i)', (seed) =>
    shake(seed, (world) =>
      ['One', 'Two', 'Three'].map((name) => {
        const area = memoryArea();
        area.setItem(LOCAL_KEY, JSON.stringify(doc(['Home', 'Garage', name])));
        return world.open(area);
      }),
    ),
  );
});
