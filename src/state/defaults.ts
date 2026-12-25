// What a brand-new install (or RESET) starts with. Kept out of model.ts
// because it pulls in the sample layouts and, through them, the tile registry.

import { showcaseLayout } from '../edit/sampleLayouts';
import { uid } from '../hass/uid';
import { LAYOUT_VERSION, migrate, type DashboardState, type Tab } from './model';
import type { DashboardStorage } from './storage';
import { shapeFingerprint, type DashboardContent } from './sync/content';

export function freshDefault(): DashboardState {
  // Nothing on the first tab: there the three ways to begin stand (edit/start/StartPage),
  // and what somebody makes takes its place. The Showcase is an example of a finished one.
  const home: Tab = { id: uid(), name: 'Home', items: [], alarmEntities: [] };
  const showcase: Tab = { id: uid(), name: 'Showcase', items: showcaseLayout(), alarmEntities: [] };
  return { version: LAYOUT_VERSION, tabs: [home, showcase], activeTabId: home.id };
}

// Every default dashboard Realm has ever shipped, oldest first (rebuilt from
// git history, v0.9 up to now). This is how "nobody has changed anything here"
// is told apart from a dashboard someone made, also when the default was saved
// by an older version. A browser that only holds one of these is not asked
// whether to move its dashboard to Home Assistant.
//
// Notes to self: a changed template or changed default props make a new
// default. defaults.test.ts then fails and prints the line to add, which goes
// last. Never remove a line: somebody's browser still holds that one.
const SHIPPED = [
  '19exnmhqwfy', // v0.9.0, one Overview tab
  'p21z2g99c5', // v0.10.0, Welcome and Demo
  '13et4xxmg09', // v0.12.0
  'ixcqzn9i8k', // v0.14.1, Showcase replaces Demo
  'dlyam1i8nu', // v0.14.2
  '1kru66wzhsx', // v0.14.3
  'f1n3j37aum', // v0.14.4
  '1orwrlw3h8u', // cell grid
  '18oasaozy6z', // pane correctness
  '1ofkr5pjuec', // visual language
  '292lzixnt0', // panes that know their size
  'q9hlzcjir7', // all panes on the new design
  '3ue6yy3l5m', // live data, notifications without a sensor
  'li9usr6o2y', // three ways to start instead of instructions
];
const SHIPPED_DEFAULTS: ReadonlySet<string> = new Set(SHIPPED);

export function isShippedDefault(doc: DashboardContent): boolean {
  return SHIPPED_DEFAULTS.has(shapeFingerprint(doc));
}

// An untouched default of an older Realm is as good as no dashboard. Nobody put anything
// in it, and what its first tab says about the editor is not true any more. So a browser
// that holds one starts with the default of today.
export function withoutOldDefaults(
  storage: DashboardStorage,
  printOf: (doc: DashboardContent) => string = shapeFingerprint,
): DashboardStorage {
  return {
    ...storage,
    loadState: () => {
      const raw = storage.loadState();
      const doc = migrate(raw);
      const print = doc && printOf(doc);
      return print && SHIPPED_DEFAULTS.has(print) && print !== SHIPPED.at(-1) ? null : raw;
    },
  };
}
