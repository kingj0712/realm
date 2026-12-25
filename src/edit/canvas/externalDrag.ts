// Holding something that is not on the canvas yet over it: an entity, a device or an area
// from the panel, a look from the gallery.
//
//   onPointerDown={(e) => beginExternalDrag(e, { label, w, h, onDrop })}
//
// A press that does not become a drag stays a press, so the same element can have an
// onClick, and should: that is the way without a pointer (placeNext in commands.ts).
//
// Notes to self:
// - Give the element touch-action: pan-y (class .drag-source). A finger scrolls the list
//   until it has rested on a row for a moment.
// - The element has to stay in the page while it is held. Move a panel out of the way with
//   a transform, do not take it down: a finger's events belong to what it touched first.
// - Without a canvas on screen (a phone, where edit mode is a list) nothing begins.

import type { PointerEvent as ReactPointerEvent } from 'react';
import { uid } from '../../hass/uid';
import type { LayoutItem } from '../types';
import { canvasStore, setCanvas, type Brought } from './canvasStore';
import { follow } from './follow';
import type { Point } from './geometry';
import { sameLanding, type Landing } from './landing';
import { landBrought, openCanvas, type Bringing } from './pointer';
import type { Span } from './sizes';

export type DropPlace =
  // A place of its own, or a new row. placePane(spec, landing) puts it there.
  | { kind: 'place'; landing: Extract<Landing, { kind: 'free' | 'row' }> }
  // Between two sections: in front of the one with this header, or at the end.
  // placeSection(panes, before) puts it there.
  | { kind: 'section'; before: string | null }
  // On a pane that can use it.
  | { kind: 'pane'; id: string };

export interface ExternalDrag extends Brought {
  // Other sizes it is good at, the largest first, for a gap it does not fit in.
  smaller?: readonly Span[];
  // An area: it lands between two sections and nowhere else.
  asSection?: boolean;
  // Panes that can take it. Dropping it there gives { kind: 'pane' }.
  canUse?: (item: LayoutItem) => boolean;
  // It is being dragged now: the moment for a panel to step aside.
  onStart?: () => void;
  onDrop: (place: DropPlace) => void;
  // Let go where it cannot be, or Escape. Also called after onStart only.
  onCancel?: () => void;
}

// ---- the chip under the pointer ----
let chip: HTMLElement | null = null;
let chipAt: Point = { x: 0, y: 0 };
function moveChip(at: Point): void {
  chipAt = at;
  if (chip) chip.style.transform = `translate(${at.x}px, ${at.y}px)`;
}
export function setChip(el: HTMLElement | null): void {
  chip = el;
  moveChip(chipAt);
}

const placeOf = (landing: Landing | null): DropPlace | null => {
  switch (landing?.kind) {
    case 'free':
    case 'row':
      return { kind: 'place', landing };
    case 'section':
      return { kind: 'section', before: landing.before };
    case 'use':
      return { kind: 'pane', id: landing.id };
    default:
      return null;
  }
};

// Gives back a way to end it.
export function beginExternalDrag(
  e: PointerEvent | ReactPointerEvent<HTMLElement>,
  drag: ExternalDrag,
): () => void {
  const event = 'nativeEvent' in e ? e.nativeEvent : e;
  const canvas = openCanvas();
  if (!canvas || event.button !== 0) return () => undefined;
  const { label, icon, w, h } = drag;
  const what: Brought = { label, icon, w: Math.min(w, canvas.metrics.cols), h };
  const { asSection, smaller, canUse: uses } = drag;
  const bringing: Bringing = { what, asSection, smaller, uses, id: uid() };
  const landingNow = () => {
    const { busy } = canvasStore.getState();
    return busy?.kind === 'bring' ? busy.landing : null;
  };
  const done = () => setCanvas({ busy: null });

  return follow(event, {
    begin: 'press',
    scrolls: canvas.root,
    covered: { top: 48, bottom: 0 },
    onBegin: (at) => {
      moveChip(at);
      setCanvas({ busy: { kind: 'bring', what, landing: null } });
      drag.onStart?.();
    },
    onMove: (at) => {
      moveChip(at);
      const landing = landBrought(bringing, at);
      if (!sameLanding(landing, landingNow())) setCanvas({ busy: { kind: 'bring', what, landing } });
    },
    onDrop: () => {
      const place = placeOf(landingNow());
      done();
      if (place) drag.onDrop(place);
      else drag.onCancel?.();
    },
    onCancel: () => {
      done();
      drag.onCancel?.();
    },
  });
}
