// What a dashboard says, apart from who is looking at it. Pure functions.
//
// Notes to self: "content" is the document without the open tab. The open tab
// belongs to the device (rule 3 of docs/design/dashboard-storage.md): it is
// never sent, and two documents that differ only in it are the same dashboard.
// Everything that decides "is there something to save" goes through
// sameContent(), so switching tabs can never cause a save.

import { migrate, repairState, type DashboardState } from '../model';

export type DashboardContent = Pick<DashboardState, 'version' | 'tabs'>;

export function contentOf(doc: DashboardState): DashboardContent {
  return { version: doc.version, tabs: doc.tabs };
}

// Half an emoji is what a script leaves behind when it cuts a string in two.
// JavaScript does not mind, but Home Assistant cannot parse a message with one
// in it and drops the connection, and with it the whole frontend. So it becomes
// the mark for an unreadable character, which is how it looks on screen anyway.
// Returns the value itself when there is nothing to change.
const HALF_CHARACTER = /[\ud800-\udfff]/gu; // with u, only one without its other half
export function wellFormed<T>(value: T): T;
export function wellFormed(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(HALF_CHARACTER, '\ufffd');
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) {
    const next = value.map((item) => wellFormed<unknown>(item));
    return next.some((item, i) => item !== value[i]) ? next : value;
  }
  const entries = Object.entries(value);
  const next = entries.map(([key, v]) => [wellFormed(key), wellFormed<unknown>(v)] as const);
  return next.some(([key, v], i) => key !== entries[i][0] || v !== entries[i][1])
    ? Object.fromEntries(next)
    : value;
}

// Bring a document from outside (Home Assistant, this device's cache) up to
// date. Null when this build cannot read it, which in practice means a newer
// Realm wrote it. Overlaps are repaired on the way in, as at startup, and the
// caller treats the repaired version as what is stored: if every device saved
// its own repair, they would all collide with each other.
export function readDocument(raw: unknown): DashboardState | null {
  const doc = migrate(raw);
  return doc && wellFormed(repairState(doc)?.state ?? doc);
}

// Equal the way JSON sees it: key order does not matter, and a key set to
// undefined is the same as a missing one (it does not survive the trip).
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, i) => sameJson(value, b[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (!sameJson(left[key], right[key])) return false;
  }
  return true;
}

export function sameContent(a: DashboardContent, b: DashboardContent): boolean {
  return sameJson(a.tabs, b.tabs);
}

// The size the server's limit is about: UTF-8 bytes, as JSON.stringify writes it.
export function sizeInBytes(content: DashboardContent): number {
  return new TextEncoder().encode(JSON.stringify(content)).length;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

// cyrb53, a small public domain string hash (53 bits). crypto.subtle would be
// the obvious choice, but it does not exist over plain HTTP on the LAN. This
// recognizes documents, it does not protect anything.
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// A short stand-in for a whole document, for remembering "this is what I sent"
// without storing the dashboard twice.
export function fingerprint(doc: DashboardContent): string {
  return hash(canonical(doc.tabs));
}

// The same without tab and tile ids, which are random on every install. Two
// untouched copies of one default dashboard have the same shape.
export function shapeFingerprint(doc: DashboardContent): string {
  return hash(
    canonical(
      doc.tabs.map(({ id: _tab, ...tab }) => ({
        ...tab,
        alarmEntities: tab.alarmEntities ?? [],
        items: tab.items.map(({ id: _tile, ...item }) => item),
      })),
    ),
  );
}
