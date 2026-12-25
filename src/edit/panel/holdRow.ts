// Dragging something out of the panel onto the page.
import type { PointerEvent } from 'react';
import type { House } from '../../house';
import type { LayoutItem } from '../types';
import { beginExternalDrag } from '../canvas/externalDrag';
import { smallerSpans } from '../canvas/sizes';
import { specOf } from '../looks';
import { bringOf, putAt, takenBy, type Bring, type Subject } from './bring';
import { hintDone } from './hint';

// The same for something that is about nothing in the house, so no pane can take it.
export function holdBring(e: PointerEvent<HTMLElement>, bring: Bring, house: House): void {
  if (e.button !== 0) return;
  const { label, icon, w, h } = bring;
  beginExternalDrag(e, { label, icon, w, h, onDrop: (place) => putAt(bring, null, place, house) });
}

// `known`: what it becomes, when that is not simply the first guess.
export function holdSubject(
  e: PointerEvent<HTMLElement>,
  subject: Subject,
  house: House,
  known?: Bring,
): void {
  if (e.button !== 0) return;
  const bring = known ?? bringOf(subject, house);
  if (!bring) return;
  // Asked again with every move over the same pane.
  const answers = new Map<string, boolean>();
  const canUse = (item: LayoutItem): boolean => {
    let answer = answers.get(item.id);
    if (answer === undefined) answers.set(item.id, (answer = takenBy(item, subject, house) !== null));
    return answer;
  };
  beginExternalDrag(e, {
    label: bring.label,
    icon: bring.icon,
    w: bring.w,
    h: bring.h,
    asSection: bring.kind === 'section',
    ...(bring.kind === 'pane' && { canUse, smaller: smallerSpans(specOf(bring.offer), bring) }),
    onDrop: (place) => {
      hintDone();
      putAt(bring, subject, place, house);
    },
  });
}
