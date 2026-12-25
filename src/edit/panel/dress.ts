// The open tab with one pane in another look. Pure.
import type { House, Thing } from '../../house';
import { CANONICAL_COLS, collides, repairLayout } from '../../layout/grid';
import { resizeAlone } from '../canvas/moves';
import { classOf, sizesFor } from '../canvas/sizes';
import { firstLook, nearestSize, type Carried } from '../looks';
import { SIZE, type LayoutItem } from '../types';

export type Dress = Omit<Carried, 'kept'>;

// A pane nobody has given a size gets the one that look is made for, if there is room: a
// dial in the strip an alarm stood in is a disappointment. One that somebody has sized
// keeps it.
export function withLook(items: LayoutItem[], item: LayoutItem, { type, props, w, h }: Dress): LayoutItem[] {
  const dressed = items.map((it) => (it.id === item.id ? { ...it, type, props } : it));
  const best = SIZE[sizesFor({ type, props })[0]];
  if (classOf(item) === sizesFor(item)[0]) {
    const alone = resizeAlone(dressed, item.id, best);
    if (alone) return alone;
    const isFree = !items.some((it) => it.id !== item.id && collides(it, { ...item, ...best }));
    if (isFree && item.x + best.w <= CANONICAL_COLS) {
      return dressed.map((it) => (it.id === item.id ? { ...it, ...best } : it));
    }
  }
  return repairLayout(
    dressed.map((it) => (it.id === item.id ? { ...it, w, h } : it)),
    CANONICAL_COLS,
    [item.id],
  ).items;
}

// For something the look of a pane cannot show: the pane it would be if it had just been
// dropped. An alarm that is pointed at the level of the pit is a number, because an alarm
// about a number says that all is well for ever.
export function dressFor(item: LayoutItem, thing: Thing, house: House): Dress | null {
  const offer = firstLook(thing, house);
  if (!offer) return null;
  const { look, props } = offer;
  return { type: look.type, props: structuredClone(props), ...nearestSize(look, props, item) };
}
