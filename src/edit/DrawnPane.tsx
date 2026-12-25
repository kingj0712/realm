import type { FC } from 'react';
import { TILE_BY_TYPE } from './tileRegistry';

// A pane as its type draws it, out of its saved settings.
//
// Notes to self: a component and not a call of render(). What goes wrong while the settings
// are read then happens inside the TileErrorBoundary around it. As a call it happened outside
// of every boundary, and one bad pane left the whole panel white, after a reload as well.
export const DrawnPane: FC<{ type: string; props: Record<string, unknown> }> = ({ type, props }) =>
  TILE_BY_TYPE[type]?.render(props);
