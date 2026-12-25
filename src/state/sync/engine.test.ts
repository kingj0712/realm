import { describe, expect, it } from 'vitest';
import type { LayoutItem } from '../../edit/types';
import { LAYOUT_VERSION, type DashboardState, type LayoutSnapshot } from '../model';
import { createDeviceCache, type StorageArea } from './deviceCache';
import {
  ANSWER_LIMIT_MS,
  BROWSER_COPY,
  RETRY_MS,
  SAVE_DELAY_MS,
  SILENCE_LIMIT_MS,
  createSyncEngine,
  type SyncClock,
  type SyncLink,
  type SyncNotice,
} from './engine';
import type { DashboardContent } from './content';

// Every race here is played out by hand: messages and answers arrive when the
// test says so, in the order it says so.

const tile = (id: string): LayoutItem => ({ id, type: 'value', x: 0, y: 0, w: 4, h: 4, props: {} });

// A dashboard is told apart by the name of its first tab.
const doc = (name: string, activeTabId = 't1'): DashboardState => ({
  version: LAYOUT_VERSION,
  tabs: [
    { id: 't1', name, items: [tile('a')], alarmEntities: [] },
    { id: 't2', name: 'Second', items: [], alarmEntities: [] },
  ],
  activeTabId,
});
const nameOf = (content: DashboardContent | null | undefined) => content?.tabs[0].name;

class FakeClock implements SyncClock {
  private t = 1_000_000;
  private timers = new Map<number, { at: number; run: () => void }>();
  private next = 1;
  now = () => this.t;
  setTimeout = (run: () => void, ms: number) => {
    this.timers.set(this.next, { at: this.t + ms, run });
    return this.next++;
  };
  clearTimeout = (id: unknown) => {
    this.timers.delete(id as number);
  };
  get pending() {
    return this.timers.size;
  }
  async pass(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = [...this.timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.t = due[1].at;
      due[1].run();
      await settled();
    }
    this.t = end;
  }
}

// Lets every promise that can move on do so.
const settled = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

interface Save {
  dashboard: DashboardContent;
  base: number;
  ok: (revision: number) => Promise<void>;
  fail: (code: string | number) => Promise<void>;
}

class ManualLink implements SyncLink {
  up = true;
  haStarting = false;
  saysNotInstalled = false;
  // Null: subscribing works. Otherwise the code it is refused with.
  refuse: string | null = null;
  refuseSnapshots: string | null = null;
  holdSnapshots = false;
  releaseSnapshot: (() => void) | null = null;
  saves: Save[] = [];
  subscriptions: Array<{ send: (m: unknown) => void; closed: boolean }> = [];
  snapshotCalls: Array<[string, unknown]> = [];
  private watchers: Array<{ up: () => void; down: () => void }> = [];

  connected = () => this.up;
  starting = () => this.haStarting;
  notInstalled = () => this.saysNotInstalled;
  watch = (on: { up: () => void; down: () => void }) => {
    this.watchers.push(on);
    return () => {
      this.watchers = this.watchers.filter((w) => w !== on);
    };
  };
  get watcherCount() {
    return this.watchers.length;
  }
  subscribe = async (send: (m: unknown) => void) => {
    if (this.refuse) throw { code: this.refuse, message: 'refused' };
    const subscription = { send, closed: false };
    this.subscriptions.push(subscription);
    return () => {
      subscription.closed = true;
    };
  };
  save = (dashboard: DashboardContent, base: number) =>
    new Promise<{ revision: number }>((resolve, reject) => {
      this.saves.push({
        dashboard: structuredClone(dashboard),
        base,
        ok: async (revision) => {
          resolve({ revision });
          await settled();
        },
        fail: async (code) => {
          reject({ code, message: 'no' });
          await settled();
        },
      });
    });
  private snapshotCall = async (name: string, data: unknown) => {
    this.snapshotCalls.push([name, structuredClone(data)]);
    if (this.holdSnapshots) await new Promise<void>((resolve) => (this.releaseSnapshot = resolve));
    if (this.refuseSnapshots) throw { code: this.refuseSnapshots, message: 'no' };
  };
  saveSnapshot = (snapshot: unknown) => this.snapshotCall('save', snapshot);
  renameSnapshot = (id: string, name: string) => this.snapshotCall('rename', { id, name });
  deleteSnapshot = (id: string) => this.snapshotCall('delete', { id });

  async drop() {
    this.up = false;
    this.watchers.forEach((w) => w.down());
    await settled();
  }
  async comeBack() {
    this.up = true;
    this.watchers.forEach((w) => w.up());
    await settled();
  }
  // What the server says on the newest subscription.
  async say(message: Record<string, unknown>) {
    this.subscriptions.at(-1)!.send(message);
    await settled();
  }
  stored(revision: number, dashboard: DashboardState | null, extra: Record<string, unknown> = {}) {
    const wire = dashboard && { version: dashboard.version, tabs: structuredClone(dashboard.tabs) };
    return this.say({
      type: 'dashboard',
      revision,
      dashboard: wire,
      can_edit: true,
      origin: null,
      ...extra,
    });
  }
}

function memoryArea(limits: { blocked?: boolean; maxLength?: number } = {}): StorageArea & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  const guard = () => {
    if (limits.blocked) throw new Error('SecurityError');
  };
  return {
    data,
    get length() {
      guard();
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => {
      guard();
      return data.get(key) ?? null;
    },
    setItem: (key, value) => {
      guard();
      const others = [...data].reduce((sum, [k, v]) => sum + (k === key ? 0 : v.length), 0);
      if (others + value.length > (limits.maxLength ?? Infinity)) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key) => {
      guard();
      data.delete(key);
    },
  };
}

let pages = 0;

// One page on one device. Pass `area` to open another page (or the same one
// after a reload) on that device.
function open(options: { area?: StorageArea; browser?: DashboardState; link?: ManualLink } = {}) {
  const area = options.area ?? memoryArea();
  const clock = new FakeClock();
  const link = options.link ?? new ManualLink();
  const pageId = `page-${++pages}`;
  const shown: string[] = [];
  const notices: SyncNotice[] = [];
  let snapshots: LayoutSnapshot[] = [];
  const engine = createSyncEngine({
    clock,
    cache: createDeviceCache(() => area, pageId, clock.now),
    clientId: pageId,
    browserDashboard: () => options.browser ?? doc('default'),
    isDefault: (d) => nameOf(d) === 'default',
    show: (d) => shown.push(nameOf(d)!),
    showSnapshots: (list) => {
      snapshots = list;
    },
    notify: (n) => notices.push(n),
  });
  return {
    area,
    clock,
    link,
    engine,
    pageId,
    shown,
    notices,
    snapshots: () => snapshots,
    phase: () => engine.getState().phase,
    screen: () => nameOf(engine.document()),
    connect: async (mayEdit?: boolean) => {
      engine.connect(link, { mayEdit });
      await settled();
    },
  };
}

// A page that shows revision 1, "one", saved and quiet.
async function openSaved(options: Parameters<typeof open>[0] = {}) {
  const page = open(options);
  await page.connect();
  await page.link.stored(1, doc('one'));
  return page;
}

describe('before there is a dashboard', () => {
  it('stays in the browser when there is no Home Assistant', () => {
    const page = open();
    page.engine.connect(null);
    expect(page.engine.getState()).toMatchObject({
      phase: 'local',
      ready: true,
      shared: false,
      canEdit: true,
      canMove: false,
      problem: null,
    });
    page.engine.edit(doc('mine'));
    expect(page.phase()).toBe('local');
    expect((page.area as ReturnType<typeof memoryArea>).data.size).toBe(0);
  });

  it('stays in the browser when the integration is not there, and does not keep asking', async () => {
    const page = open({ browser: doc('mine') });
    page.link.refuse = 'unknown_command';
    page.engine.connect(page.link);
    expect(page.engine.getState()).toMatchObject({ phase: 'connecting', ready: false });
    await settled();
    expect(page.engine.getState()).toMatchObject({
      phase: 'local',
      ready: true,
      canEdit: true,
      canMove: false,
      problem: null,
    });
    expect(page.clock.pending).toBe(0);
    page.engine.edit(doc('mine 2'));
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
  });

  it('does not even ask when Home Assistant already says that Realm is not there', async () => {
    const page = open({ browser: doc('mine') });
    page.link.saysNotInstalled = true;
    page.engine.connect(page.link);
    // At once, not after a round trip.
    expect(page.engine.getState()).toMatchObject({ phase: 'local', ready: true, canEdit: true });
    await settled();
    expect(page.link.subscriptions).toHaveLength(0);
    page.link.saysNotInstalled = false;
    page.engine.integrationLoaded();
    await settled();
    await page.link.stored(1, doc('one'));
    expect(page.phase()).toBe('saved');
  });

  it('keeps the shared dashboard on a device that has used it when Realm was removed', async () => {
    const before = await openSaved();
    const page = open({ area: before.area, browser: doc('from before the move') });
    page.link.saysNotInstalled = true;
    page.engine.connect(page.link);
    expect(page.screen()).toBe('one');
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', problem: 'missing' });
    page.engine.edit(doc('two'));
    await page.clock.pass(600_000);
    expect(page.link.subscriptions).toHaveLength(0);
    // Set up again a week later: the edit goes out.
    const later = open({ area: before.area });
    await later.connect();
    await later.link.stored(1, doc('one'));
    expect(nameOf(later.link.saves[0].dashboard)).toBe('two');
  });

  it('gives everyone the browser when the integration is not there, administrator or not', async () => {
    const page = open();
    page.link.refuse = 'unknown_command';
    await page.connect(false);
    expect(page.engine.getState()).toMatchObject({ phase: 'local', canEdit: true });
  });

  it('asks again while Home Assistant is still starting, and takes over when Realm turns up', async () => {
    const page = open({ browser: doc('mine') });
    page.link.refuse = 'unknown_command';
    page.link.haStarting = true;
    await page.connect();
    expect(page.phase()).toBe('local');
    page.link.refuse = null;
    await page.clock.pass(RETRY_MS[0]);
    await page.link.stored(4, doc('four'));
    expect(page.phase()).toBe('saved');
    expect(page.screen()).toBe('four');
  });

  it('is not ready until Home Assistant has answered, and shows nothing until then', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    expect(page.engine.getState()).toMatchObject({ phase: 'connecting', ready: false });
    expect(page.engine.document()).toBeNull();
    await page.link.stored(3, doc('three'));
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', ready: true, shared: true });
    expect(page.screen()).toBe('three');
  });

  it('waits for hass when the page is Home Assistant and it is not there yet', async () => {
    const page = open();
    page.engine.connect(null, { expected: true });
    expect(page.engine.getState().ready).toBe(false);
    await page.connect();
    await page.link.stored(1, doc('one'));
    expect(page.screen()).toBe('one');
  });

  it('says it is offline when the link is down from the start', async () => {
    const page = open();
    page.link.up = false;
    await page.connect();
    expect(page.engine.getState()).toMatchObject({ ready: false, problem: 'offline' });
    expect(page.link.subscriptions).toHaveLength(0);
    await page.link.comeBack();
    await page.link.stored(1, doc('one'));
    expect(page.phase()).toBe('saved');
  });

  it('tries again when subscribing fails for another reason', async () => {
    const page = open();
    page.link.refuse = 'unknown_error';
    await page.connect();
    // The connection is fine, so it does not blame the connection.
    expect(page.engine.getState()).toMatchObject({ ready: false, problem: 'no-answer' });
    await page.clock.pass(RETRY_MS[0]);
    page.link.refuse = null;
    await page.clock.pass(RETRY_MS[1]);
    await page.link.stored(1, doc('one'));
    expect(page.phase()).toBe('saved');
  });
});

describe('a subscription that says nothing', () => {
  it('is replaced after a while, and an ordinary one is left alone', async () => {
    const page = open();
    await page.connect();
    await page.clock.pass(SILENCE_LIMIT_MS);
    expect(page.engine.getState()).toMatchObject({ ready: false, problem: 'no-answer' });
    expect(page.link.subscriptions[0].closed).toBe(true);
    await page.clock.pass(RETRY_MS[0]);
    expect(page.link.subscriptions).toHaveLength(2);
    await page.link.stored(1, doc('one'));
    await page.clock.pass(10 * SILENCE_LIMIT_MS);
    expect(page.link.subscriptions).toHaveLength(2);
    expect(page.phase()).toBe('saved');
  });
});

describe('saving', () => {
  it('waits a second after the last edit, then sends once with the revision it is based on', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    expect(page.phase()).toBe('dirty');
    await page.clock.pass(SAVE_DELAY_MS - 100);
    page.engine.edit(doc('two!'));
    await page.clock.pass(SAVE_DELAY_MS - 1);
    expect(page.link.saves).toHaveLength(0);
    await page.clock.pass(1);
    expect(page.link.saves).toHaveLength(1);
    expect(page.link.saves[0].base).toBe(1);
    expect(nameOf(page.link.saves[0].dashboard)).toBe('two!');
    expect(page.phase()).toBe('saving');
    await page.link.saves[0].ok(2);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', unsaved: false });
    expect(page.clock.pending).toBe(0);
  });

  it('never sends the open tab, and switching tabs is not an edit', async () => {
    const page = await openSaved();
    page.engine.edit(doc('one', 't2'));
    expect(page.phase()).toBe('saved');
    await page.clock.pass(5000);
    expect(page.link.saves).toHaveLength(0);
    page.engine.edit(doc('two', 't2'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves[0].dashboard).not.toHaveProperty('activeTabId');
  });

  it('sends at once when edit mode ends, and on flush', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(doc('two'));
    page.engine.setEditing(false);
    expect(page.link.saves).toHaveLength(1);
    await page.link.saves[0].ok(2);
    page.engine.edit(doc('three'));
    page.engine.flush();
    expect(page.link.saves).toHaveLength(2);
    expect(page.link.saves[1].base).toBe(2);
  });

  it('has nothing to send when an edit is undone before its turn', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.edit(doc('one'));
    expect(page.phase()).toBe('saved');
    await page.clock.pass(5000);
    expect(page.link.saves).toHaveLength(0);
    expect([...(page.area as ReturnType<typeof memoryArea>).data.keys()].join()).not.toContain('unsent');
  });

  it('keeps one save in flight and puts edits made meanwhile in the next', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    page.engine.edit(doc('three'));
    page.engine.flush();
    page.engine.edit(doc('four'));
    page.engine.flush();
    expect(page.link.saves).toHaveLength(1);
    await page.link.saves[0].ok(2);
    expect(page.link.saves).toHaveLength(2);
    expect(page.link.saves[1].base).toBe(2);
    expect(nameOf(page.link.saves[1].dashboard)).toBe('four');
    await page.link.saves[1].ok(3);
    expect(page.phase()).toBe('saved');
  });

  it('ignores its own echo, whether it comes before or after the answer', async () => {
    const page = await openSaved();
    page.shown.length = 0;
    // Announcement first.
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.stored(2, doc('two'), { origin: page.pageId });
    expect(page.phase()).toBe('saving');
    await page.link.saves[0].ok(2);
    expect(page.phase()).toBe('saved');
    // Answer first.
    page.engine.edit(doc('three'));
    page.engine.flush();
    await page.link.saves[1].ok(3);
    await page.link.stored(3, doc('three'), { origin: page.pageId });
    expect(page.phase()).toBe('saved');
    // The echo arrives with more edits already made on top.
    page.engine.edit(doc('four'));
    page.engine.flush();
    page.engine.edit(doc('five'));
    await page.link.stored(4, doc('four'), { origin: page.pageId });
    await page.link.saves[2].ok(4);
    expect(page.screen()).toBe('five');
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves[3].base).toBe(4);
    // Nothing was ever put on screen by an echo.
    expect(page.shown).toEqual([]);
  });

  it('recognizes its own save when it reads back a little different', async () => {
    const page = await openSaved();
    // What reading repairs: two tiles in one place, a tab without a list of
    // alarms. The screen has them as they are, the echo comes back repaired.
    const odd = doc('two');
    odd.tabs[0].items.push(tile('b'));
    delete odd.tabs[1].alarmEntities;
    page.engine.edit(odd);
    page.engine.flush();
    await page.link.stored(2, odd, { origin: page.pageId });
    await page.link.saves[0].ok(2);
    expect(page.phase()).toBe('saved');
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(1);
  });

  it('is not misled by an echo that comes very late', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.saves[0].ok(2);
    page.engine.edit(doc('three'));
    page.engine.flush();
    await page.link.saves[1].ok(3);
    await page.link.stored(2, doc('two'), { origin: page.pageId });
    expect(page.screen()).toBe('three');
    expect(page.phase()).toBe('saved');
  });

  it('does not go back to its own save when something newer was shown before the answer came', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(doc('two'));
    page.engine.flush();
    // Taken back while it was on its way, so nothing here stands against theirs.
    page.engine.edit(doc('one'));
    await page.link.stored(3, doc('three'), { origin: 'other' });
    page.engine.showNewer();
    expect(page.screen()).toBe('three');
    await page.link.saves[0].ok(2);
    expect(page.screen()).toBe('three');
    page.engine.edit(doc('four'));
    page.engine.flush();
    expect(page.link.saves[1].base).toBe(3);
  });

  it('counts a save as done when it was announced, even if the answer is an error', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.stored(2, doc('two'), { origin: page.pageId });
    await page.link.saves[0].fail('unknown_error');
    expect(page.phase()).toBe('saved');
    await page.clock.pass(120_000);
    expect(page.link.saves).toHaveLength(1);
  });
});

describe('when a save does not get through', () => {
  it('asks for the current state and sends again, waiting longer each time', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    for (const wait of RETRY_MS.slice(0, 3)) {
      await page.link.saves.at(-1)!.fail('unknown_error');
      expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem: 'no-answer' });
      const before = page.link.saves.length;
      const subscriptions = page.link.subscriptions.length;
      await page.clock.pass(wait - 1);
      expect(page.link.subscriptions).toHaveLength(subscriptions);
      await page.clock.pass(1);
      expect(page.link.subscriptions).toHaveLength(subscriptions + 1);
      expect(page.link.subscriptions.at(-2)!.closed).toBe(true);
      expect(page.link.saves).toHaveLength(before);
      await page.link.stored(1, doc('one'));
      expect(page.link.saves).toHaveLength(before + 1);
    }
    await page.link.saves.at(-1)!.ok(2);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', problem: null });
  });

  it('gives up on an answer that never comes, and recognizes its own save if it was stored', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    page.engine.edit(doc('three'));
    await page.clock.pass(ANSWER_LIMIT_MS);
    expect(page.engine.getState()).toMatchObject({ problem: 'no-answer', unsaved: true });
    await page.clock.pass(RETRY_MS[0]);
    // Stored after all. A new subscription does not say by whom.
    await page.link.stored(2, doc('two'));
    expect(page.phase()).toBe('saving');
    expect(page.link.saves[1].base).toBe(2);
    expect(nameOf(page.link.saves[1].dashboard)).toBe('three');
    // The old answer straggles in and changes nothing.
    await page.link.saves[0].ok(2);
    expect(page.phase()).toBe('saving');
    await page.link.saves[1].ok(3);
    expect(page.phase()).toBe('saved');
  });

  it('does not wait for the next try when someone is done editing', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.saves[0].fail('unknown_error');
    page.engine.setEditing(false);
    await settled();
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(2);
  });

  it.each([
    ['too_large', 'too-large'],
    ['invalid_format', 'invalid'],
  ])('does not send a document refused as %s again until it changes', async (code, problem) => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.saves[0].fail(code);
    expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem, unsaved: true });
    await page.clock.pass(300_000);
    page.engine.flush();
    expect(page.link.saves).toHaveLength(1);
    page.engine.edit(doc('smaller'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves).toHaveLength(2);
    await page.link.saves[1].ok(2);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', problem: null });
  });

  it('never sends a document that is over the limit, which would cost the whole connection', async () => {
    const page = await openSaved();
    const huge = doc('huge');
    huge.tabs[0].items[0].props = { text: 'é'.repeat(1_100_000) };
    page.engine.edit(huge);
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves).toHaveLength(0);
    expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem: 'too-large', unsaved: true });
    page.engine.editSnapshots([{ id: 's', name: 's', createdAt: '2026-12-24T10:00:00Z', state: huge }]);
    await settled();
    expect(page.link.snapshotCalls).toHaveLength(0);
    expect(page.notices).toEqual([{ type: 'snapshot-kept-here', code: 'too_large' }]);
    page.engine.edit(doc('small'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves).toHaveLength(1);
  });

  it('says that the file could not be written, and keeps trying', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.saves[0].fail('write_failed');
    expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem: 'not-written' });
    await page.clock.pass(RETRY_MS[0]);
    await page.link.stored(1, doc('one'));
    await page.link.saves[1].ok(2);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', problem: null });
  });

  it('stops for good when this build is older than the stored dashboard, and keeps the edits', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.saves[0].fail('outdated');
    page.engine.edit(doc('three'));
    await page.clock.pass(300_000);
    expect(page.link.saves).toHaveLength(1);
    expect(page.engine.getState()).toMatchObject({ problem: 'outdated', unsaved: true });
    const again = open({ area: page.area });
    await again.connect();
    expect(again.screen()).toBe('three');
  });
});

describe('what makes Home Assistant hang up', () => {
  it('is never sent: half an emoji goes out as the mark for an unreadable character', async () => {
    const page = await openSaved();
    const odd = doc('Half \ud83d');
    odd.tabs[0].items[0].props = { label: '\ude00 and a whole one \u{1f600}', 'key \ud83d': 1 };
    page.engine.edit(odd);
    page.engine.flush();
    const sent = page.link.saves[0].dashboard;
    // What its JSON parser refuses, and with it the whole connection.
    expect(JSON.stringify(sent)).not.toMatch(/\\ud[89a-f]/i);
    expect(nameOf(sent)).toBe('Half \ufffd');
    expect(sent.tabs[0].items[0].props).toEqual({
      label: '\ufffd and a whole one \u{1f600}',
      'key \ufffd': 1,
    });
    // It is its own save when it comes back, now and on the next connection.
    await page.link.stored(2, { ...sent, activeTabId: 't1' }, { origin: page.pageId });
    await page.link.saves[0].ok(2);
    page.engine.setEditing(true);
    await page.link.drop();
    await page.link.comeBack();
    await page.link.stored(2, { ...sent, activeTabId: 't1' });
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(1);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', newerWaiting: false });
  });

  // Home Assistant drops the connection on every save, for a reason nobody has
  // thought of yet.
  async function hangsUp(page: Awaited<ReturnType<typeof openSaved>>) {
    await page.link.drop();
    await page.link.saves.at(-1)!.fail(3);
    await page.link.comeBack();
    await page.link.stored(1, doc('one'));
  }

  it('is tried again at once after one drop, then slower and slower, then not at all', async () => {
    const page = await openSaved();
    page.engine.edit(doc('poison'));
    page.engine.flush();
    await hangsUp(page);
    expect(page.link.saves).toHaveLength(2);
    for (const [i, wait] of RETRY_MS.entries()) {
      await hangsUp(page);
      expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem: 'no-answer' });
      // Done does not get around it.
      page.engine.flush();
      await page.clock.pass(wait - 1);
      expect(page.link.saves).toHaveLength(2 + i);
      await page.clock.pass(1);
      expect(page.link.saves).toHaveLength(3 + i);
    }
    await hangsUp(page);
    expect(page.engine.getState()).toMatchObject({ phase: 'dirty', problem: 'invalid', unsaved: true });
    const tried = page.link.saves.length;
    await page.clock.pass(3_600_000);
    page.engine.flush();
    expect(page.link.saves).toHaveLength(tried);

    // Another document gets another chance.
    page.engine.edit(doc('healthy'));
    await page.clock.pass(SAVE_DELAY_MS);
    await page.link.saves.at(-1)!.ok(2);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', problem: null });
    // And a save that worked wipes the slate: one drop is bad luck again.
    page.engine.edit(doc('next'));
    page.engine.flush();
    const before = page.link.saves.length;
    await page.link.drop();
    await page.link.comeBack();
    await page.link.stored(2, doc('healthy'));
    expect(page.link.saves).toHaveLength(before + 1);
  });
});

describe('losing the connection', () => {
  it('keeps edits, says so, and sends them when the link is back', async () => {
    const page = await openSaved();
    await page.link.drop();
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', problem: 'offline', unsaved: false });
    page.engine.edit(doc('two'));
    await page.clock.pass(300_000);
    expect(page.link.saves).toHaveLength(0);
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', unsaved: true });
    await page.link.comeBack();
    expect(page.phase()).toBe('connecting');
    // Not before the current state is known.
    expect(page.link.saves).toHaveLength(0);
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(1);
    await page.link.saves[0].ok(2);
    expect(page.phase()).toBe('saved');
  });

  it('never closes the old subscription on the new connection', async () => {
    const page = await openSaved();
    await page.link.drop();
    await page.link.comeBack();
    expect(page.link.subscriptions).toHaveLength(2);
    expect(page.link.subscriptions[0].closed).toBe(false);
    // And hears nothing more from it.
    page.link.subscriptions[0].send({
      type: 'dashboard',
      revision: 9,
      dashboard: doc('ghost'),
      can_edit: true,
      origin: null,
    });
    expect(page.screen()).toBe('one');
  });

  it('recognizes a save that was stored while the link broke', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.drop();
    page.engine.edit(doc('three'));
    await page.link.comeBack();
    await page.link.stored(2, doc('two'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.engine.getState().theirRevision).toBeNull();
    expect(page.link.saves[1]).toMatchObject({ base: 2 });
    expect(nameOf(page.link.saves[1].dashboard)).toBe('three');
  });

  it('sends again when the save was lost with the link', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.link.drop();
    await page.link.saves[0].fail(3);
    await page.link.comeBack();
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(2);
    expect(page.link.saves[1].base).toBe(1);
  });

  it('asks when someone else saved while this device was away with edits', async () => {
    const page = await openSaved();
    await page.link.drop();
    page.engine.edit(doc('mine'));
    await page.link.comeBack();
    await page.link.stored(2, doc('theirs'));
    expect(page.phase()).toBe('conflict');
    expect(page.screen()).toBe('mine');
    await page.clock.pass(300_000);
    expect(page.link.saves).toHaveLength(0);
  });

  it('gives one reason through every retry, instead of a new one for a moment each time', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    await page.link.drop();
    page.link.refuse = 'unknown_command';
    await page.link.comeBack();
    const said = new Set<string>();
    page.engine.subscribe(() => {
      const { phase, problem } = page.engine.getState();
      said.add(`${phase} ${problem}`);
    });
    await page.clock.pass(300_000);
    expect([...said]).toEqual([]);
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', problem: 'missing' });
  });

  it('is told of a dashboard that is still in the browser, but not without the integration', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    await page.link.drop();
    expect(page.engine.getState()).toMatchObject({ phase: 'local', problem: 'offline' });

    const without = open({ browser: doc('mine') });
    without.link.refuse = 'unknown_command';
    await without.connect();
    await without.link.drop();
    expect(without.engine.getState()).toMatchObject({ phase: 'local', problem: null });
  });

  it('keeps the shared dashboard when Realm is not back yet after a restart', async () => {
    const page = await openSaved({ browser: doc('from before the move') });
    page.engine.edit(doc('two'));
    await page.link.drop();
    page.link.refuse = 'unknown_command';
    await page.link.comeBack();
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', problem: 'missing', unsaved: true });
    expect(page.screen()).toBe('two');
    page.link.refuse = null;
    await page.clock.pass(RETRY_MS[0]);
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(1);
  });
});

describe('Realm being set up while the page is open', () => {
  it('is noticed at once, in the browser and after a restart', async () => {
    const page = open();
    page.link.refuse = 'unknown_command';
    await page.connect();
    expect(page.phase()).toBe('local');
    page.link.refuse = null;
    page.engine.integrationLoaded();
    await settled();
    await page.link.stored(1, doc('one'));
    expect(page.phase()).toBe('saved');

    await page.link.drop();
    page.link.refuse = 'unknown_command';
    await page.link.comeBack();
    expect(page.phase()).toBe('offline');
    page.link.refuse = null;
    page.engine.integrationLoaded();
    await settled();
    await page.link.stored(1, doc('one'));
    expect(page.phase()).toBe('saved');
    // The planned retry is off the table.
    expect(page.clock.pending).toBe(0);
  });

  it('means nothing while connected or closed', async () => {
    const page = await openSaved();
    page.engine.integrationLoaded();
    expect(page.link.subscriptions).toHaveLength(1);
    page.engine.disconnect();
    page.engine.integrationLoaded();
    expect(page.link.subscriptions).toHaveLength(1);
  });
});

describe('changes from someone else', () => {
  it('appear by themselves when nobody is editing here', async () => {
    const page = await openSaved();
    await page.link.stored(2, doc('two'), { origin: 'other' });
    expect(page.screen()).toBe('two');
    expect(page.shown.at(-1)).toBe('two');
    expect(page.phase()).toBe('saved');
  });

  it('are offered while someone edits, and appear when they press the button', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    await page.link.stored(2, doc('two'), { origin: 'other' });
    expect(page.screen()).toBe('one');
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', newerWaiting: true });
    // Still only one offer, for the newest.
    await page.link.stored(3, doc('three'), { origin: 'other' });
    page.engine.showNewer();
    expect(page.screen()).toBe('three');
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', newerWaiting: false });
  });

  it('appear when edit mode ends without edits', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    await page.link.stored(2, doc('two'), { origin: 'other' });
    page.engine.setEditing(false);
    expect(page.screen()).toBe('two');
  });

  it('make a conflict the moment someone edits past the offer, without a save that is bound to fail', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    await page.link.stored(2, doc('two'), { origin: 'other' });
    page.engine.edit(doc('mine'));
    expect(page.engine.getState()).toMatchObject({ phase: 'conflict', newerWaiting: false });
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
    // Taking the edit back is a way out too.
    page.engine.edit(doc('one'));
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', newerWaiting: true });
  });

  it('are no conflict when both sides made the same change', async () => {
    const page = await openSaved();
    page.engine.edit(doc('same'));
    await page.link.stored(2, doc('same'), { origin: 'other' });
    expect(page.phase()).toBe('saved');
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
  });

  it('follow a restored backup back to an older revision', async () => {
    const page = open();
    await page.connect();
    await page.link.stored(9, doc('nine'));
    await page.link.drop();
    await page.link.comeBack();
    await page.link.stored(4, doc('four'));
    expect(page.screen()).toBe('four');
    page.engine.edit(doc('five'));
    page.engine.flush();
    expect(page.link.saves[0].base).toBe(4);
  });

  it('are noticed when the count started over and landed on the same number', async () => {
    const page = await openSaved();
    await page.link.drop();
    page.engine.edit(doc('mine'));
    await page.link.comeBack();
    await page.link.stored(1, doc('another one'));
    expect(page.phase()).toBe('conflict');
  });
});

describe('conflicts', () => {
  // Two versions on the table: "mine" here, "theirs" as revision 2.
  async function openConflict() {
    const page = await openSaved();
    page.engine.edit(doc('mine'));
    page.engine.flush();
    await page.link.stored(2, doc('theirs'), { origin: 'other' });
    // While the save is out its answer decides, so no question yet.
    expect(page.phase()).toBe('saving');
    await page.link.saves[0].fail('conflict');
    expect(page.phase()).toBe('conflict');
    return page;
  }

  it('use theirs: mine becomes a snapshot first, then theirs is shown', async () => {
    const page = await openConflict();
    page.link.holdSnapshots = true;
    const done = page.engine.resolveConflict('theirs');
    await settled();
    // Nothing is replaced until the copy is safe.
    expect(page.screen()).toBe('mine');
    expect(page.engine.getState().resolving).toBe(true);
    page.link.releaseSnapshot!();
    await done;
    expect(page.link.snapshotCalls).toHaveLength(1);
    const [, kept] = page.link.snapshotCalls[0] as [string, LayoutSnapshot];
    expect(nameOf(kept.state)).toBe('mine');
    expect(kept.state).not.toHaveProperty('activeTabId');
    expect(page.screen()).toBe('theirs');
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', resolving: false });
    page.engine.edit(doc('next'));
    page.engine.flush();
    expect(page.link.saves.at(-1)!.base).toBe(2);
  });

  it('keep mine: theirs becomes a snapshot, then mine is saved on top of it', async () => {
    const page = await openConflict();
    await page.engine.resolveConflict('mine');
    const [, kept] = page.link.snapshotCalls[0] as [string, LayoutSnapshot];
    expect(nameOf(kept.state)).toBe('theirs');
    expect(page.screen()).toBe('mine');
    expect(page.link.saves[1].base).toBe(2);
    expect(nameOf(page.link.saves[1].dashboard)).toBe('mine');
    await page.link.saves[1].ok(3);
    expect(page.phase()).toBe('saved');
  });

  it.each(['too_many', 'unknown_error'])(
    'keeps the loser in this browser when Home Assistant refuses it (%s)',
    async (code) => {
      const page = await openConflict();
      page.link.refuseSnapshots = code;
      await page.engine.resolveConflict('mine');
      expect(page.notices).toEqual([{ type: 'snapshot-kept-here', code }]);
      const copies = createDeviceCache(() => page.area, 'x').loadCopies();
      expect(copies.map((c) => nameOf(c.state))).toContain('theirs');
      expect(page.link.saves[1].base).toBe(2);
    },
  );

  it('changes nothing when the loser cannot be kept anywhere', async () => {
    const page = open({ area: memoryArea({ blocked: true }) });
    await page.connect();
    await page.link.stored(1, doc('one'));
    page.engine.edit(doc('mine'));
    await page.link.stored(2, doc('theirs'), { origin: 'other' });
    page.link.refuseSnapshots = 'unknown_error';
    await page.engine.resolveConflict('theirs');
    expect(page.notices).toEqual([{ type: 'no-copy' }]);
    expect(page.screen()).toBe('mine');
    expect(page.phase()).toBe('conflict');
    // The question is still open and can be answered later.
    page.link.refuseSnapshots = null;
    await page.engine.resolveConflict('theirs');
    expect(page.screen()).toBe('theirs');
  });

  it('asks again when a third version comes in during the answer, instead of overwriting it', async () => {
    const page = await openConflict();
    page.link.holdSnapshots = true;
    const done = page.engine.resolveConflict('mine');
    await settled();
    await page.link.stored(3, doc('third'), { origin: 'other' });
    page.link.releaseSnapshot!();
    await done;
    expect(page.phase()).toBe('conflict');
    expect(page.engine.getState().theirRevision).toBe(3);
    expect(page.link.saves).toHaveLength(1);
    page.link.holdSnapshots = false;
    await page.engine.resolveConflict('mine');
    expect(page.link.snapshotCalls.map(([, s]) => nameOf((s as LayoutSnapshot).state))).toEqual([
      'theirs',
      'third',
    ]);
    expect(page.link.saves[1].base).toBe(3);
  });

  it('can be answered while offline, and the loser waits in this browser', async () => {
    const page = await openConflict();
    await page.link.drop();
    expect(page.phase()).toBe('conflict');
    await page.engine.resolveConflict('mine');
    expect(page.engine.getState()).toMatchObject({ phase: 'offline', unsaved: true });
    await page.link.comeBack();
    await page.link.stored(2, doc('theirs'));
    expect(page.link.saves.at(-1)).toMatchObject({ base: 2 });
  });

  it('fetches the other version when only the refusal arrived', async () => {
    const page = await openSaved();
    page.engine.edit(doc('mine'));
    page.engine.flush();
    await page.link.saves[0].fail('conflict');
    expect(page.link.subscriptions).toHaveLength(2);
    await page.link.stored(2, doc('theirs'));
    expect(page.phase()).toBe('conflict');
  });

  it('does not hammer a server that contradicts itself', async () => {
    const page = await openSaved();
    page.engine.edit(doc('mine'));
    page.engine.flush();
    // Refused as a conflict, yet the revision is the one we built on.
    await page.link.saves[0].fail('conflict');
    await page.link.stored(1, doc('one'));
    await page.link.saves[1].fail('conflict');
    expect(page.link.subscriptions).toHaveLength(2);
    await page.clock.pass(RETRY_MS[1]);
    expect(page.link.subscriptions).toHaveLength(3);
  });
});

describe('reloading', () => {
  it('paints the last known dashboard at once and lets the first message correct it', async () => {
    const before = await openSaved();
    const page = open({ area: before.area });
    page.engine.connect(page.link);
    expect(page.engine.getState()).toMatchObject({ ready: true, phase: 'connecting', shared: true });
    expect(page.screen()).toBe('one');
    await settled();
    await page.link.stored(5, doc('five'));
    expect(page.screen()).toBe('five');
    expect(page.phase()).toBe('saved');
  });

  it('sends edits that did not get out before the reload', async () => {
    const before = await openSaved();
    await before.link.drop();
    before.engine.edit(doc('unsent'));
    const page = open({ area: before.area });
    page.engine.connect(page.link);
    expect(page.screen()).toBe('unsent');
    expect(page.engine.getState()).toMatchObject({ phase: 'connecting', unsaved: true });
    await settled();
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(1);
    expect(page.link.saves[0].base).toBe(1);
    await page.link.saves[0].ok(2);
    // Sent, so the next reload has nothing left over.
    const after = open({ area: before.area });
    after.engine.connect(after.link);
    expect(after.engine.getState().unsaved).toBe(false);
    expect(after.screen()).toBe('unsent');
  });

  it('asks when Home Assistant has moved on past the unsent edits', async () => {
    const before = await openSaved();
    await before.link.drop();
    before.engine.edit(doc('unsent'));
    const page = open({ area: before.area });
    await page.connect();
    await page.link.stored(7, doc('seven'));
    expect(page.phase()).toBe('conflict');
    expect(page.link.saves).toHaveLength(0);
  });

  it('recognizes a save that was on its way when the page went away', async () => {
    const before = await openSaved();
    before.engine.edit(doc('two'));
    before.engine.flush();
    before.engine.edit(doc('three'));
    const page = open({ area: before.area });
    await page.connect();
    await page.link.stored(2, doc('two'));
    expect(page.phase()).toBe('saving');
    expect(page.link.saves[0].base).toBe(2);
    expect(nameOf(page.link.saves[0].dashboard)).toBe('three');
  });

  it('keeps unsent edits of two windows apart', async () => {
    const area = memoryArea();
    const first = await openSaved({ area });
    const second = await openSaved({ area });
    await first.link.drop();
    await second.link.drop();
    first.engine.edit(doc('first window'));
    await second.clock.pass(10);
    second.engine.edit(doc('second window'));
    const page = open({ area });
    await page.connect();
    expect(page.screen()).toBe('second window');
    const copies = createDeviceCache(() => area, 'x').loadCopies();
    expect(copies.map((c) => nameOf(c.state))).toContain('first window');
  });
});

describe('opening and closing the panel', () => {
  it('sends a waiting edit on the way out and has one subscription at a time', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.disconnect();
    expect(page.link.saves).toHaveLength(1);
    expect(page.link.subscriptions[0].closed).toBe(true);
    expect(page.link.watcherCount).toBe(0);
    await page.link.saves[0].ok(2);
    expect(page.clock.pending).toBe(0);

    await page.connect();
    expect(page.link.subscriptions.filter((s) => !s.closed)).toHaveLength(1);
    expect(page.link.watcherCount).toBe(1);
    await page.link.stored(2, doc('two'));
    expect(page.phase()).toBe('saved');
  });

  it('still sends an edit made while the save on the way out was in flight', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.flush();
    page.engine.edit(doc('three'));
    page.engine.disconnect();
    expect(page.link.saves).toHaveLength(1);
    await page.link.saves[0].ok(2);
    expect(page.link.saves).toHaveLength(2);
    await page.link.saves[1].ok(3);
    expect(page.engine.getState().unsaved).toBe(false);
  });

  it('ends a subscription that opened after the panel was closed', async () => {
    const page = open();
    page.engine.connect(page.link);
    page.engine.disconnect();
    await settled();
    expect(page.link.subscriptions).toHaveLength(1);
    expect(page.link.subscriptions[0].closed).toBe(true);
  });

  it('stops trying while closed', async () => {
    const page = await openSaved();
    page.engine.edit(doc('two'));
    page.engine.disconnect();
    await page.link.saves[0].fail('unknown_error');
    expect(page.clock.pending).toBe(0);
    // The edit is still there for the next time.
    await page.connect();
    await page.link.stored(1, doc('one'));
    expect(page.link.saves).toHaveLength(2);
  });
});

describe('the first save', () => {
  it('offers to move a dashboard of their own, and leaves it alone until then', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    expect(page.engine.getState()).toMatchObject({
      phase: 'local',
      ready: true,
      shared: false,
      canMove: true,
    });
    page.engine.edit(doc('mine 2'));
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
    page.engine.moveToHomeAssistant();
    expect(page.link.saves[0].base).toBe(0);
    expect(nameOf(page.link.saves[0].dashboard)).toBe('mine 2');
    // Still the browser's until Home Assistant has it.
    expect(page.engine.getState()).toMatchObject({
      phase: 'local',
      canMove: false,
      moving: true,
      shared: false,
    });
    page.engine.edit(doc('mine 3'));
    await page.link.saves[0].ok(1);
    expect(page.engine.getState()).toMatchObject({ phase: 'saving', moving: false, shared: true });
    expect(page.notices).toEqual([{ type: 'moved' }]);
    // What was changed on the way follows by itself.
    expect(page.link.saves[1].base).toBe(1);
    expect(nameOf(page.link.saves[1].dashboard)).toBe('mine 3');
    await page.link.saves[1].ok(2);
    expect(page.phase()).toBe('saved');
    expect([...(page.area as ReturnType<typeof memoryArea>).data.keys()]).toEqual(['realm:ha:dashboard']);
  });

  it.each(['too_large', 'invalid_format', 'write_failed', 'unauthorized'])(
    'says that the move did not work, and offers it again (%s)',
    async (code) => {
      const page = open({ browser: doc('mine') });
      await page.connect();
      await page.link.stored(0, null);
      page.engine.moveToHomeAssistant();
      await page.link.saves[0].fail(code);
      expect(page.notices).toEqual([{ type: 'not-moved', code }]);
      expect(page.engine.getState()).toMatchObject({
        shared: false,
        moving: false,
        canMove: code !== 'unauthorized',
      });
      await page.clock.pass(600_000);
      expect(page.link.saves).toHaveLength(1);

      // The same after a reload: nothing is on its way, and the button is there.
      const again = open({ area: page.area, browser: doc('mine') });
      await again.connect();
      await again.link.stored(0, null);
      expect(again.engine.getState()).toMatchObject({ shared: false, moving: false, canMove: true });
      again.engine.moveToHomeAssistant();
      await again.link.stored(1, doc('mine'), { origin: again.pageId });
      await again.link.saves[0].ok(1);
      expect(again.phase()).toBe('saved');
      expect(again.notices).toEqual([{ type: 'moved' }]);
    },
  );

  it('does not send a dashboard that is too large to move', async () => {
    const huge = doc('huge');
    huge.tabs[0].items[0].props = { text: 'x'.repeat(2_200_000) };
    const page = open({ browser: huge });
    await page.connect();
    await page.link.stored(0, null);
    page.engine.moveToHomeAssistant();
    expect(page.link.saves).toHaveLength(0);
    expect(page.notices).toEqual([{ type: 'not-moved', code: 'too_large' }]);
    expect(page.engine.getState()).toMatchObject({ moving: false, canMove: true });
  });

  it('moves when the connection is back, also through a restart of Home Assistant', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    await page.link.drop();
    page.engine.moveToHomeAssistant();
    expect(page.engine.getState()).toMatchObject({ moving: true, canMove: false, problem: 'offline' });
    expect(page.notices).toEqual([]);
    // A promise for the next page as well.
    const reloaded = open({ area: page.area, browser: doc('mine') });
    await reloaded.connect();
    expect(reloaded.engine.getState()).toMatchObject({ moving: true });
    reloaded.engine.disconnect();
    page.link.refuse = 'unknown_command';
    await page.link.comeBack();
    expect(page.engine.getState()).toMatchObject({ moving: true, problem: 'missing' });
    page.link.refuse = null;
    await page.clock.pass(RETRY_MS[0]);
    await page.link.stored(0, null);
    await page.link.saves[0].ok(1);
    expect(page.phase()).toBe('saved');
    expect(page.notices).toEqual([{ type: 'moved' }]);
  });

  it('gives up on the move when Realm was removed from Home Assistant', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    await page.link.drop();
    page.engine.moveToHomeAssistant();
    page.link.saysNotInstalled = true;
    await page.link.comeBack();
    expect(page.engine.getState()).toMatchObject({ phase: 'local', moving: false, canMove: false });
    expect(page.notices).toEqual([{ type: 'not-moved', code: 'missing' }]);
    expect(page.clock.pending).toBe(0);
  });

  it('does not ask about an untouched default, whose first edit is simply saved', async () => {
    const page = open();
    await page.connect();
    await page.link.stored(0, null);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', canMove: false, shared: true });
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
    page.engine.edit(doc('first edit'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves[0].base).toBe(0);
    await page.link.saves[0].ok(1);
    expect(page.phase()).toBe('saved');
    expect(page.notices).toEqual([]);
  });

  it('gives way to another device that moved its dashboard first', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    await page.link.stored(1, doc('theirs'), { origin: 'other' });
    expect(page.screen()).toBe('theirs');
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', canMove: false });
  });

  it('asks when both devices press the button at the same time', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    page.engine.moveToHomeAssistant();
    await page.link.stored(1, doc('theirs'), { origin: 'other' });
    await page.link.saves[0].fail('conflict');
    expect(page.phase()).toBe('conflict');
    await page.engine.resolveConflict('theirs');
    expect(page.screen()).toBe('theirs');
    expect(page.notices).toEqual([]);
  });

  it('survives a reload and a dead link half way through the move', async () => {
    const before = open({ browser: doc('mine') });
    await before.connect();
    await before.link.stored(0, null);
    before.engine.moveToHomeAssistant();
    await before.link.drop();
    const page = open({ area: before.area, browser: doc('mine') });
    page.link.up = false;
    await page.connect();
    // On screen and still announced, not an empty frame.
    expect(page.engine.getState()).toMatchObject({ ready: true, moving: true, problem: 'offline' });
    await page.link.comeBack();
    await page.link.stored(0, null);
    expect(page.link.saves).toHaveLength(1);
    expect(page.link.saves[0].base).toBe(0);

    // The same when it had arrived after all.
    const later = open({ area: before.area, browser: doc('mine') });
    await later.connect();
    await later.link.stored(1, doc('mine'));
    expect(later.engine.getState()).toMatchObject({ phase: 'saved', shared: true, moving: false });
    expect(later.notices).toEqual([{ type: 'moved' }]);
    expect(later.link.saves).toHaveLength(0);
  });

  it('offers to put back what Home Assistant has lost, instead of doing it unasked', async () => {
    const page = await openSaved();
    await page.link.drop();
    await page.link.comeBack();
    await page.link.stored(0, null);
    expect(page.engine.getState()).toMatchObject({ phase: 'local', canMove: true });
    page.engine.edit(doc('two'));
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
    page.engine.moveToHomeAssistant();
    expect(page.link.saves[0].base).toBe(0);
    // Not a success until it is one.
    await page.link.saves[0].fail('write_failed');
    expect(page.engine.getState()).toMatchObject({ phase: 'local', canMove: true, moving: false });
    page.engine.moveToHomeAssistant();
    await page.link.stored(1, doc('two'), { origin: page.pageId });
    await page.link.saves[1].ok(1);
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', shared: true });
  });
});

describe('a shared dashboard in the place of another one', () => {
  const copies = (page: ReturnType<typeof open>) =>
    createDeviceCache(() => page.area, 'x')
      .loadCopies()
      .map((copy) => nameOf(copy.state));

  it('is announced once when this browser had its own, until somebody has read it', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    expect(page.engine.getState().swapped).toBeNull();
    await page.link.stored(1, doc('theirs'), { origin: 'other' });
    expect(page.screen()).toBe('theirs');
    expect(page.engine.getState().swapped).toBe(BROWSER_COPY);

    // A wall tablet reloads before anyone has walked by.
    const again = open({ area: page.area, browser: doc('mine') });
    await again.connect();
    expect(again.engine.getState().swapped).toBe(BROWSER_COPY);
    again.engine.dismissSwapped();
    expect(again.engine.getState().swapped).toBeNull();
    await again.link.stored(2, doc('newer'), { origin: 'other' });
    // Also when the cached dashboard is gone, which makes it look like the first time.
    page.area.removeItem('realm:ha:dashboard');
    const last = open({ area: page.area, browser: doc('mine') });
    await last.connect();
    await last.link.stored(2, doc('newer'));
    expect(last.screen()).toBe('newer');
    expect(last.engine.getState().swapped).toBeNull();
  });

  it('is announced on the first visit too, and not when nobody would miss anything', async () => {
    const visit = async (browser?: DashboardState) => {
      const page = open({ browser });
      await page.connect();
      await page.link.stored(1, doc('theirs'));
      return page.engine.getState().swapped;
    };
    expect(await visit(doc('mine'))).toBe(BROWSER_COPY);
    expect(await visit()).toBeNull();
    expect(await visit(doc('theirs'))).toBeNull();
  });

  it('waits as another dashboard, not as a change to this one, while someone edits their own', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.stored(0, null);
    page.engine.setEditing(true);
    page.engine.edit(doc('mine 2'));
    await page.link.stored(1, doc('theirs'), { origin: 'other' });
    expect(page.engine.getState()).toMatchObject({ sharedWaiting: true, newerWaiting: false });
    expect(page.screen()).toBe('mine 2');
    page.engine.showNewer();
    expect(page.screen()).toBe('theirs');
    expect(page.engine.getState()).toMatchObject({ sharedWaiting: false, swapped: BROWSER_COPY });
  });

  it('does not take the last copy of a dashboard Home Assistant has lost', async () => {
    const page = await openSaved();
    await page.link.drop();
    await page.link.comeBack();
    await page.link.stored(0, null);
    // A phone that never had Realm open starts over.
    await page.link.stored(1, doc('started over'), { origin: 'other' });
    expect(page.screen()).toBe('started over');
    expect(copies(page)).toEqual(['one']);
    const [copy] = createDeviceCache(() => page.area, 'x').loadCopies();
    expect(page.engine.getState().swapped).toBe(copy.id);

    // Not twice, and not for the one that comes back by itself.
    await page.link.stored(2, doc('newer'), { origin: 'other' });
    expect(copies(page)).toEqual(['one']);
    const back = await openSaved();
    await back.link.stored(0, null);
    await back.link.stored(1, doc('one'), { origin: 'other' });
    expect(copies(back)).toEqual([]);
    expect(back.engine.getState().swapped).toBeNull();
  });

  it('is asked about when there is no room to keep the lost one', async () => {
    const page = await openSaved({ area: memoryArea({ blocked: true }) });
    await page.link.stored(0, null);
    await page.link.stored(1, doc('started over'), { origin: 'other' });
    expect(page.phase()).toBe('conflict');
    expect(page.screen()).toBe('one');
  });

  it('keeps the last known one when a device was off while it all started over', async () => {
    const before = open();
    await before.connect();
    await before.link.stored(5, doc('five'));
    const page = open({ area: before.area });
    await page.connect();
    await page.link.stored(1, doc('started over'));
    expect(page.screen()).toBe('started over');
    expect(copies(page)).toEqual(['five']);
    // A restored backup looks the same from here, and somebody did that on
    // purpose. So the copy is there, and no message.
    expect(page.engine.getState().swapped).toBeNull();
  });
});

describe('view only', () => {
  it('shows the dashboard and follows it, but offers no editing', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect(false);
    await page.link.stored(1, doc('one'), { can_edit: false });
    expect(page.engine.getState()).toMatchObject({ phase: 'view-only', canEdit: false, canMove: false });
    await page.link.stored(2, doc('two'), { can_edit: false, origin: 'other' });
    expect(page.screen()).toBe('two');
  });

  it('knows from the user before Home Assistant has answered', async () => {
    const before = await openSaved();
    const page = open({ area: before.area });
    page.engine.connect(page.link, { mayEdit: false });
    expect(page.engine.getState()).toMatchObject({ ready: true, canEdit: false });
  });

  it('is not offered to move a dashboard', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect(false);
    await page.link.stored(0, null, { can_edit: false });
    expect(page.engine.getState()).toMatchObject({ phase: 'view-only', canMove: false, shared: false });
  });

  it('leaves an administrator’s unsent edits on the device for the administrator', async () => {
    const before = await openSaved();
    await before.link.drop();
    before.engine.edit(doc('unsent'));
    const guest = open({ area: before.area });
    await guest.connect(false);
    await guest.link.stored(1, doc('one'), { can_edit: false });
    expect(guest.screen()).toBe('one');
    const admin = open({ area: before.area });
    await admin.connect(true);
    await admin.link.stored(1, doc('one'));
    expect(nameOf(admin.link.saves[0].dashboard)).toBe('unsent');
  });

  it('keeps the edits on screen until Done when the right to edit ends half way, then sets them aside', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(doc('mine'));
    page.engine.flush();
    await page.link.saves[0].fail('unauthorized');
    expect(page.engine.getState()).toMatchObject({ phase: 'view-only', canEdit: false });
    expect(page.screen()).toBe('mine');
    page.engine.setEditing(false);
    expect(page.screen()).toBe('one');
    const copies = createDeviceCache(() => page.area, 'x').loadCopies();
    expect(copies.map((c) => nameOf(c.state))).toEqual(['mine']);
    expect(page.notices).toEqual([{ type: 'set-aside' }]);
  });
});

describe('a dashboard from a newer Realm', () => {
  const newer = { type: 'dashboard', revision: 8, dashboard: { version: 99, pages: [] }, can_edit: true };

  it('holds the frame and says why when there is nothing else to show', async () => {
    const page = open({ browser: doc('mine') });
    await page.connect();
    await page.link.say(newer);
    expect(page.engine.getState()).toMatchObject({ ready: false, problem: 'outdated', canEdit: false });
  });

  it('keeps the last known one on screen, view only, and never writes over the newer one', async () => {
    const page = await openSaved();
    await page.link.say(newer);
    expect(page.engine.getState()).toMatchObject({ phase: 'view-only', problem: 'outdated', ready: true });
    expect(page.screen()).toBe('one');
    page.engine.edit(doc('two'));
    page.engine.flush();
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
  });
});

describe('snapshots', () => {
  const snap = (id: string, name = id): LayoutSnapshot => ({
    id,
    name,
    createdAt: '2026-12-24T10:00:00.000Z',
    state: doc(id),
  });

  it('are Home Assistant’s, one change at a time', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: [snap('a'), snap('b')] });
    expect(page.snapshots().map((s) => s.id)).toEqual(['a', 'b']);
    page.engine.editSnapshots([snap('c'), snap('a', 'renamed')]);
    await settled();
    expect(page.link.snapshotCalls.map(([name]) => name)).toEqual(['save', 'rename', 'delete']);
    expect(page.link.snapshotCalls[0][1]).toMatchObject({ id: 'c' });
    expect((page.link.snapshotCalls[0][1] as LayoutSnapshot).state).not.toHaveProperty('activeTabId');
    expect(page.link.snapshotCalls[1][1]).toEqual({ id: 'a', name: 'renamed' });
    expect(page.link.snapshotCalls[2][1]).toEqual({ id: 'b' });
  });

  it('that cannot be stored stay in this browser, and leave the shared list', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: [snap('a')] });
    page.link.refuseSnapshots = 'too_many';
    page.engine.editSnapshots([snap('b'), snap('a')]);
    await settled();
    expect(page.snapshots().map((s) => s.id)).toEqual(['a']);
    expect(page.notices).toEqual([{ type: 'snapshot-kept-here', code: 'too_many' }]);
    expect(
      createDeviceCache(() => page.area, 'x')
        .loadCopies()
        .map((s) => s.id),
    ).toEqual(['b']);
  });

  it('come back when a delete or a rename is refused', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: [snap('a')] });
    await page.link.drop();
    page.engine.editSnapshots([]);
    await settled();
    expect(page.snapshots().map((s) => s.id)).toEqual(['a']);
    expect(page.notices).toEqual([{ type: 'snapshot-unchanged', code: 'offline' }]);
  });
});

describe('a dashboard that was lost, and counts from one again', () => {
  // Two windows of one browser, which share what the device remembers.
  it('is not written over by a window that still has edits on the old one', async () => {
    const area = memoryArea();
    const first = await openSaved({ area });
    await first.link.drop();
    first.engine.edit(doc('mine'));
    const second = createDeviceCache(() => area, 'second window');
    second.saveKnown({ revision: 1, doc: doc('made anew') });
    const again = open({ area });
    await again.connect();
    expect(again.screen()).toBe('mine');
    await again.link.stored(1, doc('made anew'));
    await again.clock.pass(60_000);
    expect(again.phase()).toBe('conflict');
    expect(again.link.saves).toHaveLength(0);
  });
});

describe('a version that is what this page started from', () => {
  // The answer to a save got lost, another device took the new pane out again, and this page
  // cannot know: to it, it looks as if nobody had done anything.
  it('stays a question, because somebody may have taken out what was saved here', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(doc('mine'));
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves).toHaveLength(1);
    await page.link.drop();
    page.engine.setEditing(false);
    await page.link.comeBack();
    await page.link.stored(3, doc('one'));
    await page.clock.pass(60_000);
    expect(page.phase()).toBe('conflict');
    expect(page.link.saves).toHaveLength(1);
    await page.engine.resolveConflict('theirs');
    expect(page.screen()).toBe('one');
    expect(page.link.saves).toHaveLength(1);
  });

  it('is what somebody gets who has chosen the other one, also when it changes on the way', async () => {
    const page = await openSaved();
    page.engine.edit(doc('mine'));
    await page.link.stored(2, doc('theirs'));
    page.link.holdSnapshots = true;
    const answer = page.engine.resolveConflict('theirs');
    await settled();
    await page.link.stored(3, doc('one'));
    page.link.releaseSnapshot!();
    await answer;
    await page.clock.pass(SAVE_DELAY_MS);
    expect(page.link.saves).toHaveLength(0);
  });
});

describe('two dashboards in which only the ids are different', () => {
  const made = (...ids: string[]): DashboardState => ({
    ...doc('Home'),
    tabs: ids.map((id) => ({ id, name: 'Home', items: [tile(`${id}-pane`)], alarmEntities: [] })),
    activeTabId: ids[0],
  });

  it('are one, and nobody is asked to choose', async () => {
    const page = await openSaved();
    page.engine.edit(made('mine'));
    await page.link.stored(2, made('theirs'));
    expect(page.phase()).toBe('saved');
    expect(page.engine.document()!.tabs[0].id).toBe('theirs');
    expect(page.link.saves).toHaveLength(0);
    expect(page.link.snapshotCalls).toHaveLength(0);
  });

  it('wait until nobody is editing, and until then nothing is said about it', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(made('mine'));
    await page.link.stored(2, made('theirs'));
    expect(page.engine.getState()).toMatchObject({ phase: 'saved', unsaved: false, newerWaiting: false });
    // The panes under the hand would be others.
    expect(page.engine.document()!.tabs[0].id).toBe('mine');
    await page.link.drop();
    expect(page.phase()).toBe('offline');
    await page.link.comeBack();
    await page.link.stored(2, made('theirs'));
    page.engine.setEditing(false);
    expect(page.phase()).toBe('saved');
    expect(page.engine.document()!.tabs[0].id).toBe('theirs');
    expect(page.link.saves).toHaveLength(0);
  });

  it('are two again with the next edit, and what each of them did is told from the same start', async () => {
    const page = await openSaved();
    page.engine.setEditing(true);
    page.engine.edit(made('mine'));
    await page.link.stored(2, made('theirs'));
    page.engine.edit(made('mine', 'more'));
    expect(page.phase()).toBe('conflict');
    expect(page.engine.base()).toMatchObject(doc('one'));
    await page.clock.pass(60_000);
    expect(page.link.saves).toHaveLength(0);
  });

  it('are two when anything else is different', async () => {
    const page = await openSaved();
    page.engine.edit(made('mine'));
    await page.link.stored(2, made('theirs', 'and another'));
    expect(page.phase()).toBe('conflict');
  });
});

describe('the snapshot nobody asked for', () => {
  const auto = (n: number): LayoutSnapshot => ({
    id: `before-edit-${n}`,
    name: 'Before edit',
    createdAt: '2026-12-24T10:00:00.000Z',
    state: doc(`${n}`),
  });
  const five = [5, 4, 3, 2, 1].map(auto);
  const next = [auto(6), ...five.slice(0, 4)];
  const calls = (page: { link: ManualLink }) =>
    page.link.snapshotCalls.map(([name, data]) => `${name} ${(data as { id: string }).id}`);

  it('makes room for the next one before that is sent', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: five });
    page.link.holdSnapshots = true;
    page.engine.editSnapshots(next);
    await settled();
    // With 50 in the list the new one would be refused while the old one still stands there.
    expect(calls(page)).toEqual(['delete before-edit-1']);
    page.link.releaseSnapshot!();
    await settled();
    expect(calls(page)).toEqual(['delete before-edit-1', 'save before-edit-6']);
    expect(page.notices).toEqual([]);
  });

  it('is not talked about when another device has already taken the old one out', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: five });
    page.link.refuseSnapshots = 'not_found';
    page.engine.editSnapshots(next);
    await settled();
    expect(calls(page)).toEqual(['delete before-edit-1', 'save before-edit-6']);
    expect(page.notices).toEqual([]);
  });

  it('nor without a connection, where the new one stays in this browser', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: five });
    await page.link.drop();
    page.engine.editSnapshots(next);
    await settled();
    expect(page.notices).toEqual([]);
    expect(page.snapshots()).toHaveLength(5);
    expect(
      createDeviceCache(() => page.area, 'x')
        .loadCopies()
        .map((s) => s.id),
    ).toEqual(['before-edit-6']);
  });

  it('is like any other when somebody deletes it', async () => {
    const page = await openSaved();
    await page.link.say({ type: 'snapshots', snapshots: five });
    page.link.refuseSnapshots = 'not_found';
    page.engine.editSnapshots(five.slice(1));
    await settled();
    expect(page.notices).toEqual([{ type: 'snapshot-unchanged', code: 'not_found' }]);
  });
});

describe('storage that is blocked or full', () => {
  it('works from memory when storage is blocked', async () => {
    const page = open({ area: memoryArea({ blocked: true }) });
    await page.connect();
    await page.link.stored(1, doc('one'));
    page.engine.edit(doc('two'));
    await page.clock.pass(SAVE_DELAY_MS);
    await page.link.saves[0].ok(2);
    expect(page.phase()).toBe('saved');
    await page.link.stored(3, doc('three'), { origin: 'other' });
    expect(page.screen()).toBe('three');
  });

  it('gives unsent edits the room of the cached dashboard when storage is full', async () => {
    const size = JSON.stringify({ revision: 1, dashboard: doc('one') }).length;
    const area = memoryArea({ maxLength: Math.round(size * 1.5) });
    const page = open({ area });
    await page.connect();
    await page.link.stored(5, doc('one'));
    expect([...area.data.keys()]).toEqual(['realm:ha:dashboard']);
    await page.link.drop();
    page.engine.edit(doc('two'));
    expect([...area.data.keys()]).toEqual([`realm:ha:unsent:${page.pageId}`]);
    // Without the cached one the revision is known but not what was in it.
    const again = open({ area });
    await again.connect();
    expect(again.screen()).toBe('two');
    await again.link.stored(5, doc('one'));
    expect(again.link.saves[0].base).toBe(5);

    // The same number with something else in it: Home Assistant lost the dashboard, and somebody
    // has made another one. The number says nothing then.
    const lost = open({ area });
    await lost.connect();
    await lost.link.stored(5, doc('made anew'));
    expect(lost.phase()).toBe('conflict');
    expect(lost.link.saves).toHaveLength(0);

    // Any other revision, higher or lower, cannot be written over unasked.
    for (const revision of [7, 3]) {
      const later = open({ area });
      await later.connect();
      await later.link.stored(revision, doc('other'));
      expect(later.phase()).toBe('conflict');
    }
  });

  it('says so when edits that wait are only in memory', async () => {
    const limits = { blocked: false };
    const page = await openSaved({ area: memoryArea(limits) });
    await page.link.drop();
    page.engine.edit(doc('two'));
    expect(page.engine.getState()).toMatchObject({ unsaved: true, keepsEdits: true });
    limits.blocked = true;
    page.engine.edit(doc('three'));
    expect(page.engine.getState()).toMatchObject({ unsaved: true, keepsEdits: false });
    limits.blocked = false;
    page.engine.edit(doc('four'));
    expect(page.engine.getState()).toMatchObject({ unsaved: true, keepsEdits: true });

    // Known before the first edit too, from trying to cache the dashboard.
    const blocked = await openSaved({ area: memoryArea({ blocked: true }) });
    expect(blocked.engine.getState()).toMatchObject({ unsaved: false, keepsEdits: false });
  });

  it('moves the slot of the last page when there is no room for a second one', async () => {
    const size = JSON.stringify({ revision: 1, dashboard: doc('one') }).length;
    const area = memoryArea({ maxLength: Math.round(size * 1.5) });
    const before = await openSaved({ area });
    await before.link.drop();
    before.engine.edit(doc('two'));
    const page = open({ area });
    page.link.up = false;
    await page.connect();
    page.engine.edit(doc('three'));
    expect(page.engine.getState()).toMatchObject({ unsaved: true, keepsEdits: true });
    expect([...area.data.keys()]).toEqual([`realm:ha:unsent:${page.pageId}`]);
    expect([...area.data.values()].join()).toContain('three');
  });

  it('never removes what another window wrote after its edits were taken', async () => {
    const size = JSON.stringify({ revision: 1, dashboard: doc('one') }).length;
    const limits = { maxLength: Infinity };
    const area = memoryArea(limits);
    const other = await openSaved({ area });
    await other.link.drop();
    other.engine.edit(doc('two'));
    // No room to move them, not even in the place of the ones that are there.
    limits.maxLength = Math.round(size / 2);
    const page = open({ area });
    page.link.up = false;
    await page.connect();
    expect(page.screen()).toBe('two');
    limits.maxLength = Infinity;
    other.engine.edit(doc('two and more'));
    page.engine.edit(doc('three'));
    const stored = [...area.data.values()].join();
    expect(stored).toContain('two and more');
    expect(stored).toContain('three');
  });

  it('leaves no old dashboard behind when the new one does not fit', async () => {
    const area = memoryArea({ maxLength: 700 });
    const page = await openSaved({ area });
    expect(area.data.has('realm:ha:dashboard')).toBe(true);
    const big = doc('two');
    big.tabs[0].items[0].props = { text: 'x'.repeat(700) };
    await page.link.stored(2, big, { origin: 'other' });
    // The next reload waits for a moment instead of painting "one" again.
    expect([...area.data.keys()]).toEqual([]);
  });

  it('ignores storage full of nonsense', async () => {
    const area = memoryArea();
    area.setItem('realm:ha:dashboard', '{"revision":');
    area.setItem('realm:ha:unsent:zzz', '[1,2]');
    area.setItem('realm:ha:copies', '"no"');
    const page = await openSaved({ area });
    expect(page.phase()).toBe('saved');
    expect(createDeviceCache(() => area, 'x').loadCopies()).toEqual([]);
  });
});
