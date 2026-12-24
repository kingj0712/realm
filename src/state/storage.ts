// Where the dashboard document lives. The store only talks to this interface,
// so moving storage into Home Assistant later is a new adapter, not a store
// rewrite. Loads return raw parsed JSON; migrate() in model.ts decides what
// is usable.

import type { DashboardState, LayoutSnapshot } from './model';

export interface DashboardStorage {
  loadState(): unknown;
  saveState(state: DashboardState): void;
  loadSnapshots(): unknown;
  saveSnapshots(snapshots: LayoutSnapshot[]): void;
  // Called once at startup when a saved document exists but can't be read
  // (newer version, corrupt). Keep a copy before the default overwrites it.
  backupUnreadable(raw: unknown): void;
}

const STATE_KEY = 'realm:layout:overview';
const SNAPSHOT_KEY = 'realm:layout:snapshots';

function readJson(key: string): unknown {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    // Unparsable text comes back as the raw string so the caller can back
    // it up instead of losing it.
    return raw;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage disabled. Not fatal: the session keeps working
    // in memory, it just won't survive a reload.
  }
}

export const localDashboardStorage: DashboardStorage = {
  loadState: () => readJson(STATE_KEY),
  saveState: (state) => writeJson(STATE_KEY, state),
  loadSnapshots: () => readJson(SNAPSHOT_KEY),
  saveSnapshots: (snapshots) => writeJson(SNAPSHOT_KEY, snapshots),
  backupUnreadable: (raw) => writeJson(`${STATE_KEY}:unreadable:${Date.now()}`, raw),
};

// In-memory adapter for unit tests. Exposes what was last saved.
export function memoryDashboardStorage(initialState: unknown = null, initialSnapshots: unknown = null) {
  const saved: { state: unknown; snapshots: unknown; backups: unknown[] } = {
    state: initialState,
    snapshots: initialSnapshots,
    backups: [],
  };
  const storage: DashboardStorage = {
    loadState: () => saved.state,
    saveState: (state) => {
      saved.state = state;
    },
    loadSnapshots: () => saved.snapshots,
    saveSnapshots: (snapshots) => {
      saved.snapshots = snapshots;
    },
    backupUnreadable: (raw) => {
      saved.backups.push(raw);
    },
  };
  return { storage, saved };
}
