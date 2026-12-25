import type { HassStore } from '../hass/HassStore';
import { SIZE, type LayoutItem, type SizeClass } from './types';
import { CANONICAL_COLS, findFreeSlot } from '../layout/grid';
import { uid } from '../hass/uid';

// Scan a HassStore for live entities by domain and propose a starter set of
// tiles. Pure builder — does not mutate state; the caller decides whether to
// keep, edit, or discard the suggestion. Designed to be conservative: pick
// representative entities, not all of them.

const MAX_PER_DOMAIN: Record<string, number> = {
  weather: 1,
  climate: 2,
  light: 4,
  switch: 4,
  cover: 3,
  camera: 2,
  sensor: 6,
  binary_sensor: 4,
  person: 4,
};

const STARTER_DOMAINS = Object.keys(MAX_PER_DOMAIN);

export interface StarterSuggestion {
  domain: string;
  entityId: string;
  tileType: string;
  description: string;
}

// Decide which tile type best represents a live entity, and how big. Numeric sensors
// get ValueTile; binary sensors get StatusTile; etc. Always biased toward the most
// general tile so suggestions stay reliable.
const STARTER_PANES: Record<string, { type: string; size: SizeClass }> = {
  weather: { type: 'WeatherTile', size: 'L' },
  climate: { type: 'SetpointTile', size: 'S' },
  light: { type: 'ToggleTile', size: 'S' },
  switch: { type: 'ToggleTile', size: 'S' },
  cover: { type: 'ButtonTile', size: 'S' },
  camera: { type: 'CameraTile', size: 'M' },
  person: { type: 'PersonTile', size: 'S' },
  binary_sensor: { type: 'StatusTile', size: 'S' },
};

function pickPane(entityId: string, store: HassStore): { type: string; size: SizeClass } | null {
  const domain = entityId.split('.')[0];
  const entity = store.getEntity(entityId);
  if (!entity) return null;
  if (domain === 'sensor') {
    const isNumeric = Number.isFinite(parseFloat(entity.state));
    return { type: isNumeric ? 'ValueTile' : 'StatusTile', size: 'S' };
  }
  return STARTER_PANES[domain] ?? null;
}

// Something that has never reported makes a pane with nothing in it. Every Home
// Assistant has a few, and they come first in the alphabet: the backup integration
// alone took four of the six places for sensors.
const hasReported = (id: string, store: HassStore): boolean =>
  !['unknown', 'unavailable'].includes(store.getEntity(id)?.state ?? 'unknown');

export function scanStarterEntities(store: HassStore): StarterSuggestion[] {
  const all = Object.keys(store.getAllEntities())
    .filter((id) => store.isLiveEntity(id) && hasReported(id, store))
    .sort();
  const byDomain = new Map<string, string[]>();
  for (const id of all) {
    const dom = id.split('.')[0];
    if (!STARTER_DOMAINS.includes(dom)) continue;
    const arr = byDomain.get(dom) ?? [];
    arr.push(id);
    byDomain.set(dom, arr);
  }
  const suggestions: StarterSuggestion[] = [];
  for (const dom of STARTER_DOMAINS) {
    const ids = byDomain.get(dom) ?? [];
    const limit = MAX_PER_DOMAIN[dom] ?? 0;
    for (const id of ids.slice(0, limit)) {
      const pick = pickPane(id, store);
      if (!pick) continue;
      suggestions.push({
        domain: dom,
        entityId: id,
        tileType: pick.type,
        description: (store.getEntity(id)?.attributes?.friendly_name as string | undefined) ?? id,
      });
    }
  }
  return suggestions;
}

// Lay suggestions out in order, each in the first gap it fits, so the small panes
// stack up beside the weather and the cameras instead of leaving holes under them.
export function buildStarterLayout(suggestions: StarterSuggestion[], store: HassStore): LayoutItem[] {
  const items: LayoutItem[] = [];
  for (const s of suggestions) {
    const pick = pickPane(s.entityId, store);
    if (!pick) continue;
    const { w, h } = SIZE[pick.size];
    const { x, y } = findFreeSlot(items, w, h, CANONICAL_COLS);
    items.push({
      id: uid(),
      type: pick.type,
      x,
      y,
      w,
      h,
      props: defaultPropsFor(pick.type, s.entityId),
    });
  }
  return items;
}

function defaultPropsFor(type: string, entityId: string): Record<string, unknown> {
  // Keep this aligned with tileRegistry defaultProps for the tile types we
  // emit. We only need the entity binding for the v1 starter; users will
  // tweak the rest in Inspector.
  switch (type) {
    case 'WeatherTile':
      return { entityId };
    case 'CameraTile':
      return { entityId };
    case 'PersonTile':
      return { entityId };
    case 'SetpointTile':
      return { entityId };
    case 'ToggleTile':
      return { entityId };
    case 'StatusTile':
      return { entityId };
    // No precision: one of its own would win over the one set in Home Assistant.
    default:
      return { entityId };
  }
}
