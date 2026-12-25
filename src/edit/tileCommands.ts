// A new pane from the registry.

import { type NewTileSpec } from '../state';
import { placeNext } from './canvas/commands';
import { TILE_BY_TYPE } from './tileRegistry';
import { DEFAULT_FALLBACK_ROW_SPAN } from './types';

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
  return spec && placeNext(spec);
}
