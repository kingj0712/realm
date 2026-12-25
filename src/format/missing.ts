// Words and status for a pane that has nothing to show: the one vocabulary
// for "no device", "not found", "offline" and the rest. Before this, tiles
// said unmapped, unavail, n/a, empty, unset, PLACEHOLDER and NO SIGNAL for
// the same handful of situations.
//
// Notes to self:
// - Seven kinds, and no pane invents an eighth. If a new situation shows up,
//   it is almost certainly one of these with a different line.
// - Text here is natural case. The pill is uppercased by the pill's CSS.
// - No kind is ever alarm, and none is ok: a missing pane was not evaluated,
//   and a sample must never raise an alarm. Offline is warn for the entities
//   that guard something, stale for the rest.
// - A normal Off, Closed or 0 is NOT a missing state. It goes through the
//   pane's normal value style.
import type { TileStatus } from '../components/tiles/BaseTile';

export type MissingKind =
  | 'no-entity' // the pane's device slot is empty
  | 'not-found' // the slot names an entity HA does not have
  | 'offline' // the entity is there and reports unavailable
  | 'no-data' // the entity is there and has no reading yet (unknown, or no history)
  | 'empty-collection' // a list with nothing in it (no events, no mail)
  | 'needs-setup' // the pane needs something other than an entity (a URL, a picture)
  | 'demo'; // sample data on an install that has real devices

export const MISSING_KINDS: readonly MissingKind[] = [
  'no-entity',
  'not-found',
  'offline',
  'no-data',
  'empty-collection',
  'needs-setup',
  'demo',
];

export interface MissingDescriptor {
  kind: MissingKind;
  // Header pill. Absent when the body line already says it all.
  pill?: string;
  status: TileStatus;
  // The one line under the header, as plain text.
  line: string;
  // At most one short extra line.
  hint?: string;
  // What the owner can do about it. Shown in edit mode only.
  action?: string;
  // not-found only: the id inside `line`, so the pane can set it in mono.
  entityId?: string;
}

export interface DescribeMissingOptions {
  // not-found: the id that is missing.
  entityId?: string;
  // offline, and no-data with safety: since when, already formatted ("14:02",
  // "Wed 14:02").
  since?: string;
  // offline and no-data: the entity guards something, so it is a warning that it
  // does not answer.
  safety?: boolean;
  // Replaces the default line. empty-collection and needs-setup should
  // always pass one ("No mail", "Add a radar map URL"): only the pane knows
  // what it is waiting for.
  line?: string;
  hint?: string;
  // Replaces the default action. null removes it.
  action?: string | null;
}

interface Defaults {
  pill?: string;
  status: TileStatus;
  line: string;
  action?: string;
}

const DEFAULTS: Record<MissingKind, Defaults> = {
  'no-entity': { status: 'idle', line: 'No device chosen', action: 'Choose device' },
  'not-found': { pill: 'Not found', status: 'idle', line: 'Device is missing', action: 'Replace' },
  offline: { pill: 'Offline', status: 'stale', line: 'Offline' },
  'no-data': { pill: 'No data', status: 'stale', line: 'Waiting for first reading' },
  'empty-collection': { status: 'idle', line: 'Nothing to show' },
  'needs-setup': { pill: 'Setup', status: 'idle', line: 'Needs setup', action: 'Set up' },
  // Only what it is. What can be done about it is said once for the page (edit/start/SampleOffer).
  demo: { pill: 'Demo', status: 'idle', line: 'Sample data', action: 'Replace' },
};

// Something that is asked for by itself (a forecast, the tasks of a list, a month of
// history) and was refused, while the rest of the pane is there. One sentence for all of
// them, said once, where the thing would stand.
export const notAvailable = (
  what: 'Forecast' | 'Hourly forecast' | 'Events' | 'Later events' | 'Tasks' | 'Notifications' | 'History',
): string => `${what} not available`;

export function describeMissing(kind: MissingKind, opts: DescribeMissingOptions = {}): MissingDescriptor {
  const base = DEFAULTS[kind];
  const out: MissingDescriptor = { kind, status: base.status, line: opts.line ?? base.line };
  if (base.pill) out.pill = base.pill;
  if (opts.hint) out.hint = opts.hint;

  const action = opts.action === undefined ? base.action : opts.action;
  if (action) out.action = action;

  if (kind === 'not-found' && opts.entityId) {
    out.entityId = opts.entityId;
    if (opts.line == null) out.line = `${opts.entityId} is missing`;
  }
  if (kind === 'offline') {
    if (opts.safety) out.status = 'warn';
    if (opts.line == null && opts.since) out.line = `Offline since ${opts.since}`;
  }
  // A smoke detector nobody has heard from guards as much as one that is offline.
  if (kind === 'no-data' && opts.safety) {
    out.status = 'warn';
    if (opts.line == null) out.line = opts.since ? `No reading since ${opts.since}` : 'No reading';
  }
  return out;
}
