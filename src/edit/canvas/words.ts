// What edit mode says about panes and places, in one spot. Pure.

import { lookOfType } from '../looks';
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
  const look = lookOfType(item.type);
  const id = look?.mainProp && item.props[look.mainProp];
  const name = typeof id === 'string' && id ? friendlyName(id) : undefined;
  return name ?? look?.name ?? 'pane';
}

// The name of its look, the same word everywhere.
export const typeName = (type: string): string => lookOfType(type)?.name ?? type;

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
      // The size it gets there, which can be a smaller one than it would like.
      return held ? spanName(landing.rects[0]) : countOf(landing.rects.length);
    case 'swap':
      return `Swap with ${nameOf(landing.with)}`;
    case 'row':
      return 'New row';
    case 'use':
      return 'Use here';
    case 'section':
      if (isStay(landing, header)) return 'Stays here';
      if (landing.y === 0 && landing.before === null) return 'First section';
      return landing.before === null ? 'At the end' : `Before ${nameOf(landing.before)}`;
  }
}
