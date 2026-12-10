// What a brand-new install (or RESET) starts with. Kept out of model.ts
// because it pulls in the sample layouts and, through them, the tile registry.

import { showcaseLayout, welcomeLayout } from '../edit/sampleLayouts';
import { uid } from '../hass/uid';
import { LAYOUT_VERSION, type DashboardState, type Tab } from './model';

export function freshDefault(): DashboardState {
  // Welcome holds first-run instructions; Showcase is a curated example of a
  // finished dashboard (the exhaustive catalog lives on /components).
  const welcome: Tab = { id: uid(), name: 'Welcome', items: welcomeLayout(), alarmEntities: [] };
  const showcase: Tab = { id: uid(), name: 'Showcase', items: showcaseLayout(), alarmEntities: [] };
  return { version: LAYOUT_VERSION, tabs: [welcome, showcase], activeTabId: welcome.id };
}
