// What this device remembers about the dashboard in Home Assistant, in
// localStorage:
//
//   realm:ha:dashboard    the last known document and its revision, so a reload
//                         paints it at once
//   realm:ha:unsent:<id>  edits Home Assistant does not have yet, and the
//                         revision they were made on
//   realm:ha:tab          the tab that is open on this device
//   realm:ha:copies       versions that should have become snapshots in Home
//                         Assistant but could not be sent
//
// Notes to self:
// - realm:layout:* is not touched here. Those keys hold the dashboard from
//   before it moved, and nothing that came from Home Assistant may land there.
// - Everything is allowed to fail. Storage can be full, blocked or full of
//   someone else's data, and the panel then works from memory.
// - Unsent edits get one key per page, because two windows on one device can
//   both hold some and must not erase each other's.

import { parseSnapshots, type DashboardState, type LayoutSnapshot } from '../model';
import { contentOf, readDocument } from './content';

export interface KnownDashboard {
  revision: number;
  doc: DashboardState;
}

export interface UnsentEdits {
  // The revision these edits were made on.
  base: number;
  doc: DashboardState;
  // Fingerprints of saves that went out but were never answered. If one of
  // them turns up as the stored dashboard, it was ours.
  sent: string[];
}

export interface DeviceCache {
  loadKnown(): KnownDashboard | null;
  saveKnown(known: KnownDashboard): void;

  // The newest unsent edits on this device. From then on this page looks
  // after them: saveUnsent and clearUnsent work on the same key.
  takeUnsent(): UnsentEdits | null;
  saveUnsent(edits: UnsentEdits): void;
  clearUnsent(): void;

  loadOpenTab(): string | null;
  saveOpenTab(id: string): void;

  // False when it could not be stored.
  keepCopy(copy: LayoutSnapshot): boolean;
  // Kept copies, and unsent edits left behind by other pages.
  loadCopies(): LayoutSnapshot[];
}

const KNOWN_KEY = 'realm:ha:dashboard';
const UNSENT_PREFIX = 'realm:ha:unsent:';
const TAB_KEY = 'realm:ha:tab';
const COPIES_KEY = 'realm:ha:copies';

export type StorageArea = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

interface Slot extends UnsentEdits {
  key: string;
  at: number;
}

// `area` is a function because reading window.localStorage itself throws when
// the browser blocks storage.
export function createDeviceCache(area: () => StorageArea, pageId: string, now = Date.now): DeviceCache {
  let ownKey = UNSENT_PREFIX + pageId;

  const read = (key: string): unknown => {
    try {
      const text = area().getItem(key);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: unknown): boolean => {
    try {
      area().setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };
  const remove = (key: string): void => {
    try {
      area().removeItem(key);
    } catch {
      // Blocked storage has nothing in it to remove.
    }
  };

  const readSlot = (key: string): Slot | null => {
    const slot = read(key) as Partial<Record<'base' | 'at' | 'dashboard' | 'sent', unknown>> | null;
    const doc = readDocument(slot?.dashboard);
    if (!slot || !doc || typeof slot.base !== 'number') return null;
    return {
      key,
      base: slot.base,
      at: typeof slot.at === 'number' ? slot.at : 0,
      doc,
      sent: Array.isArray(slot.sent) ? slot.sent.filter((s): s is string => typeof s === 'string') : [],
    };
  };
  const slots = (): Slot[] => {
    const keys: string[] = [];
    try {
      const store = area();
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key?.startsWith(UNSENT_PREFIX)) keys.push(key);
      }
    } catch {
      return [];
    }
    return keys
      .map(readSlot)
      .filter((slot): slot is Slot => slot !== null)
      .sort((a, b) => b.at - a.at);
  };

  return {
    loadKnown: () => {
      const known = read(KNOWN_KEY) as { revision?: unknown; dashboard?: unknown } | null;
      const doc = readDocument(known?.dashboard);
      return known && doc && typeof known.revision === 'number' ? { revision: known.revision, doc } : null;
    },
    saveKnown: ({ revision, doc }) => {
      // An old copy is worse than none: it would be painted on the next reload.
      if (!write(KNOWN_KEY, { revision, dashboard: contentOf(doc) })) remove(KNOWN_KEY);
    },

    takeUnsent: () => {
      const newest = slots()[0];
      if (!newest) return null;
      ownKey = newest.key;
      return { base: newest.base, doc: newest.doc, sent: newest.sent };
    },
    saveUnsent: ({ base, doc, sent }) => {
      const slot = { base, at: now(), dashboard: contentOf(doc), sent };
      if (write(ownKey, slot)) return;
      // Storage is full. The known document can be fetched again, these edits
      // cannot, so they get its room.
      remove(KNOWN_KEY);
      write(ownKey, slot);
    },
    clearUnsent: () => remove(ownKey),

    loadOpenTab: () => {
      const id = read(TAB_KEY);
      return typeof id === 'string' ? id : null;
    },
    saveOpenTab: (id) => {
      write(TAB_KEY, id);
    },

    keepCopy: (copy) => write(COPIES_KEY, [copy, ...parseSnapshots(read(COPIES_KEY))]),
    loadCopies: () => [
      ...slots()
        .filter((slot) => slot.key !== ownKey)
        .map((slot) => ({
          id: slot.key,
          name: 'Changes that were never saved',
          createdAt: new Date(slot.at).toISOString(),
          state: slot.doc,
        })),
      ...parseSnapshots(read(COPIES_KEY)),
    ],
  };
}
