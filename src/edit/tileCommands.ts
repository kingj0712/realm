// Editor commands that combine a store action with registry lookups or user
// feedback. Plain functions (not hooks) so keyboard shortcuts, buttons and
// grid overlays can all call the same thing.

import { pushToast } from '../components/toasts';
import { activeTabOf, getDashboardStore, type NewTileSpec } from '../state';
import { TILE_BY_TYPE } from './tileRegistry';
import { DEFAULT_FALLBACK_ROW_SPAN, type LayoutItem } from './types';

const UNDO_TOAST_MS = 6000;

export function newTileSpec(type: string): NewTileSpec | null {
  const meta = TILE_BY_TYPE[type];
  if (!meta) return null;
  return {
    type,
    w: meta.defaultColSpan,
    h: meta.defaultRowSpan ?? DEFAULT_FALLBACK_ROW_SPAN,
    // Deep copy so two tiles never share nested default arrays/objects.
    props: structuredClone(meta.defaultProps),
  };
}

export function addTileOfType(type: string): string | null {
  const spec = newTileSpec(type);
  return spec ? getDashboardStore().getState().actions.addTile(spec) : null;
}

// What to call a tile in messages: the first text-ish prop the user is
// likely to recognize (label, title, header text), else the type name.
export function tileDisplayName(item: LayoutItem): string {
  for (const key of ['label', 'title', 'text']) {
    const value = item.props[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return TILE_BY_TYPE[item.type]?.name ?? 'tile';
}

// Delete, then offer Undo in a toast. The Undo only fires if nothing else
// has changed since; otherwise it would undo whatever the user did next.
export function removeTileWithUndo(id: string): void {
  const store = getDashboardStore();
  const before = store.getState();
  const item = activeTabOf(before.history.present).items.find((i) => i.id === id);
  if (!item) return;
  before.actions.removeTile(id);
  const afterDelete = store.getState().history.present;
  pushToast({
    kind: 'info',
    title: `Deleted ${tileDisplayName(item)}`,
    durationMs: UNDO_TOAST_MS,
    action: {
      label: 'Undo',
      run: () => {
        const now = store.getState();
        if (now.history.present === afterDelete) now.actions.undo();
      },
    },
  });
}
