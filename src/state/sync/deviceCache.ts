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
//   both hold some and must not erase each other's. A page that opens takes
//   over the newest ones there are, and nobody can tell whether the window that
//   wrote them is still open. So it moves them to a key of its own, and removes
//   the other key only while that still says exactly what was moved.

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
  // after them.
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
  // As it is stored, to see later whether anyone has written to it since.
  text: string;
  at: number;
}

// `area` is a function because reading window.localStorage itself throws when
// the browser blocks storage.
export function createDeviceCache(area: () => StorageArea, pageId: string, now = Date.now): DeviceCache {
  const ownKey = UNSENT_PREFIX + pageId;
  // The slot this page took its edits from, until they are in its own.
  let source: { key: string; text: string } | null = null;

  const readText = (key: string): string | null => {
    try {
      return area().getItem(key);
    } catch {
      return null;
    }
  };
  const read = (key: string): unknown => {
    try {
      return JSON.parse(readText(key) || 'null');
    } catch {
      return null;
    }
  };
  const writeText = (key: string, text: string): boolean => {
    try {
      area().setItem(key, text);
      return true;
    } catch {
      return false;
    }
  };
  const write = (key: string, value: unknown): boolean => writeText(key, JSON.stringify(value));
  const remove = (key: string): void => {
    try {
      area().removeItem(key);
    } catch {
      // Blocked storage has nothing in it to remove.
    }
  };

  const dropSource = (): void => {
    if (source && readText(source.key) === source.text) remove(source.key);
    source = null;
  };
  // Without room for two copies: trade the one these edits came from for this one.
  const swapSource = (text: string): boolean => {
    if (!source || readText(source.key) !== source.text) return false;
    remove(source.key);
    if (writeText(ownKey, text)) return true;
    writeText(source.key, source.text);
    return false;
  };
  const writeOwn = (text: string): boolean => {
    const attempt = () => writeText(ownKey, text) || swapSource(text);
    if (!attempt()) {
      // Storage is full. The known document can be fetched again, these edits
      // cannot, so they get its room.
      remove(KNOWN_KEY);
      if (!attempt()) return false;
    }
    dropSource();
    return true;
  };

  const readSlot = (key: string): Slot | null => {
    const slot = read(key) as Partial<Record<'base' | 'at' | 'dashboard' | 'sent', unknown>> | null;
    const doc = readDocument(slot?.dashboard);
    if (!slot || !doc || typeof slot.base !== 'number') return null;
    return {
      key,
      text: readText(key) ?? '',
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
      if (newest.key !== ownKey) {
        source = { key: newest.key, text: newest.text };
        writeOwn(newest.text);
      }
      return { base: newest.base, doc: newest.doc, sent: newest.sent };
    },
    saveUnsent: ({ base, doc, sent }) => {
      writeOwn(JSON.stringify({ base, at: now(), dashboard: contentOf(doc), sent }));
    },
    clearUnsent: () => {
      remove(ownKey);
      dropSource();
    },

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
