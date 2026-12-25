// Home Assistant's half of docs/design/dashboard-storage.md, in memory.
// Shared by the unit tests (src/state/sync) and the Playwright tests
// (tests/storage.spec.ts), so both are held to one reading of the contract.
// Not a mock with canned answers: it stores, counts revisions and refuses.

export interface ServerSnapshot {
  id: string;
  name: string;
  createdAt: string;
  state: unknown;
}

export interface ServerMessage {
  type: string;
  [key: string]: unknown;
}

interface Subscriber {
  admin: boolean;
  send: (message: ServerMessage) => void;
}

// Home Assistant refuses a command with a key it does not know, and `id` is
// taken: the connection puts its own message number there.
const KEYS: Record<string, string[]> = {
  'realm/dashboard/save': ['dashboard', 'base_revision', 'client_id'],
  'realm/snapshots/save': ['snapshot'],
  'realm/snapshots/rename': ['snapshot_id', 'name'],
  'realm/snapshots/delete': ['snapshot_id'],
};
const LIMIT = 2 * 1024 * 1024;

const refuse = (code: string, message = code) => ({ code, message });
// What a trip over the wire does to a value.
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class FakeRealmServer {
  revision = 0;
  dashboard: { version: number; tabs: unknown[] } | null = null;
  snapshots: ServerSnapshot[] = [];
  // False: the integration is not set up, every command is unknown.
  installed = true;
  // Every dashboard that was ever stored, for "was it lost" questions.
  readonly history: unknown[] = [];
  // Every command that came in, in order.
  readonly log: ServerMessage[] = [];
  private readonly subscribers = new Set<Subscriber>();

  get subscriberCount(): number {
    return this.subscribers.size;
  }

  subscribe(admin: boolean, send: Subscriber['send']): () => void {
    if (!this.installed) throw refuse('unknown_command', 'Unknown command.');
    const subscriber = { admin, send };
    this.subscribers.add(subscriber);
    send(this.dashboardMessage(admin, null));
    send(this.snapshotsMessage());
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  // Answers like callWS: returns the result or throws { code, message }.
  handle(admin: boolean, raw: ServerMessage): unknown {
    const message = copy(raw);
    this.log.push(message);
    if (!this.installed) throw refuse('unknown_command', 'Unknown command.');
    const { type, ...data } = message;
    if (Object.keys(data).sort().join() !== [...(KEYS[type] ?? [])].sort().join()) {
      throw refuse('invalid_format', `Unexpected keys: ${Object.keys(data).join()}`);
    }
    if (!admin) throw refuse('unauthorized', 'Unauthorized');
    if ('snapshot_id' in data && !this.snapshots.some((s) => s.id === data.snapshot_id)) {
      throw refuse('not_found');
    }
    switch (message.type) {
      case 'realm/dashboard/save':
        return this.save(message);
      case 'realm/snapshots/save':
        return this.saveSnapshot(message.snapshot as ServerSnapshot);
      case 'realm/snapshots/rename':
        this.snapshots = this.snapshots.map((s) =>
          s.id === data.snapshot_id ? { ...s, name: data.name as string } : s,
        );
        break;
      case 'realm/snapshots/delete':
        this.snapshots = this.snapshots.filter((s) => s.id !== data.snapshot_id);
        break;
      default:
        throw refuse('unknown_command', 'Unknown command.');
    }
    this.announce(() => this.snapshotsMessage());
    return null;
  }

  // Someone else saves, without going through a page.
  storeFromElsewhere(dashboard: unknown, origin = 'somewhere-else'): number {
    this.store(dashboard, origin);
    return this.revision;
  }

  private save(message: ServerMessage): { revision: number } {
    const dashboard = message.dashboard as { version: number; tabs: unknown[] };
    if (!dashboard || !Array.isArray(dashboard.tabs) || dashboard.tabs.length === 0) {
      throw refuse('invalid_format');
    }
    if (JSON.stringify(dashboard).length > LIMIT) throw refuse('too_large');
    if (this.dashboard && dashboard.version < this.dashboard.version) throw refuse('outdated');
    if (message.base_revision !== this.revision) {
      // Sent again because the answer got lost. Not a conflict with itself.
      if (JSON.stringify(dashboard) === JSON.stringify(this.dashboard)) return { revision: this.revision };
      throw refuse('conflict');
    }
    this.store(dashboard, message.client_id as string);
    return { revision: this.revision };
  }

  private store(dashboard: unknown, origin: string): void {
    this.dashboard = copy(dashboard) as FakeRealmServer['dashboard'];
    this.revision += 1;
    this.history.push(this.dashboard);
    this.announce((admin) => this.dashboardMessage(admin, origin));
  }

  private saveSnapshot(snapshot: ServerSnapshot): null {
    if (this.snapshots.some((s) => s.id === snapshot.id)) {
      this.snapshots = this.snapshots.map((s) => (s.id === snapshot.id ? snapshot : s));
    } else {
      if (this.snapshots.length >= 50) throw refuse('too_many');
      this.snapshots = [snapshot, ...this.snapshots];
    }
    this.announce(() => this.snapshotsMessage());
    return null;
  }

  private announce(message: (admin: boolean) => ServerMessage): void {
    for (const subscriber of [...this.subscribers]) subscriber.send(message(subscriber.admin));
  }

  private dashboardMessage(admin: boolean, origin: string | null): ServerMessage {
    return {
      type: 'dashboard',
      revision: this.revision,
      dashboard: copy(this.dashboard),
      can_edit: admin,
      origin,
    };
  }

  private snapshotsMessage(): ServerMessage {
    return { type: 'snapshots', snapshots: copy(this.snapshots) };
  }
}
