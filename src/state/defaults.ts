// What a brand-new install (or RESET) starts with. Kept out of model.ts
// because it pulls in the sample layouts and, through them, the tile registry.

import { showcaseLayout, welcomeLayout } from '../edit/sampleLayouts';
import { uid } from '../hass/uid';
import { LAYOUT_VERSION, type DashboardState, type Tab } from './model';
import { shapeFingerprint, type DashboardContent } from './sync/content';

export function freshDefault(): DashboardState {
  // Welcome holds first-run instructions; Showcase is a curated example of a
  // finished dashboard (the exhaustive catalog lives on /components).
  const welcome: Tab = { id: uid(), name: 'Welcome', items: welcomeLayout(), alarmEntities: [] };
  const showcase: Tab = { id: uid(), name: 'Showcase', items: showcaseLayout(), alarmEntities: [] };
  return { version: LAYOUT_VERSION, tabs: [welcome, showcase], activeTabId: welcome.id };
}

// Every default dashboard Realm has ever shipped, oldest first (rebuilt from
// git history, v0.9 up to now). This is how "nobody has changed anything here"
// is told apart from a dashboard someone made, also when the default was saved
// by an older version. A browser that only holds one of these is not asked
// whether to move its dashboard to Home Assistant.
//
// Notes to self: a changed template or changed default props make a new
// default. defaults.test.ts then fails and prints the line to add. Never
// remove a line: somebody's browser still holds that one.
const SHIPPED_DEFAULTS: ReadonlySet<string> = new Set([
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
]);

export function isShippedDefault(doc: DashboardContent): boolean {
  return SHIPPED_DEFAULTS.has(shapeFingerprint(doc));
}
