// What edit mode says about panes and places, in one spot. Pure.

import { TILE_BY_TYPE } from '../tileRegistry';
import type { LayoutItem } from '../types';
import type { Box } from './geometry';
import type { Landing } from './landing';
import { spanName, type Span } from './sizes';

// What Home Assistant calls a device. Told by the canvas, which can ask: what is here is
// used by plain functions as well, and those have no hooks.
let friendlyName: (entityId: string) => string | undefined = () => undefined;
export function setFriendlyNames(source: typeof friendlyName): void {
  friendlyName = source;
}

// What to call a pane in a message, which is what it says on the pane: a text of its own,
// else the name of its device, else the name of its type.
export function tileDisplayName(item: Pick<LayoutItem, 'type' | 'props'>): string {
  for (const key of ['label', 'title', 'text']) {
    const value = item.props[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  const meta = TILE_BY_TYPE[item.type];
  // The first field for a device is the one the pane is about.
  const main = Object.keys(meta?.schema ?? {}).find((key) => meta.schema[key].kind === 'entity');
  const id = main && item.props[main];
  const name = typeof id === 'string' && id ? friendlyName(id) : undefined;
  return name ?? meta?.name ?? 'pane';
}

export const typeName = (type: string): string => TILE_BY_TYPE[type]?.name ?? type;

export const countOf = (n: number): string => (n === 1 ? '1 pane' : `${n} panes`);

export const pxText = ({ width, height }: Pick<Box, 'width' | 'height'>): string =>
  `${Math.round(width)} x ${Math.round(height)}`;

// A section over its own place.
export const isStay = (landing: Landing | null, header: string | undefined): boolean =>
  landing?.kind === 'section' && header !== undefined && landing.before === header;

// What happens when it is let go here.
export function landingWords(
  landing: Landing | null,
  held: Span | null,
  nameOf: (id: string) => string,
  // The header of the section that is held.
  header?: string,
): string {
  if (!landing) return 'Let go to cancel';
  switch (landing.kind) {
    case 'free':
      return held ? spanName(held) : countOf(landing.rects.length);
    case 'swap':
      return `Swap with ${nameOf(landing.with)}`;
    case 'row':
      return 'New row';
    case 'use':
      return `Use in ${nameOf(landing.id)}`;
    case 'section':
      if (isStay(landing, header)) return 'Stays here';
      return landing.before === null ? 'At the end' : `Before ${nameOf(landing.before)}`;
    case 'none':
      return 'No room';
  }
}
