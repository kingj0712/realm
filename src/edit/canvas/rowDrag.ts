// Dragging a row of the list that edit mode is on a narrow screen (CanvasList). One axis:
// the row follows the finger, a line shows between which two it goes, and nothing else
// moves until it is let go. The same picture as a new row on the canvas.

import { flushSync } from 'react-dom';
import type { NarrowBreakpoint } from '../../layout/phoneOrder';
import { isSectionHeader } from '../../layout/sections';
import { getDashboardStore } from '../../state';
import type { LayoutItem } from '../types';
import { canvasStore, setCanvas } from './canvasStore';
import { moveInOrderTo } from './commands';
import { follow } from './follow';

const SETTLE_MS = 120;
const COVERED = { top: 48, bottom: 0 };

// The places a row can go to: before the row with this index, or at the end. A header goes
// with its section, so only between two of them.
export function edgesFor(order: readonly LayoutItem[], id: string): number[] {
  const at = order.findIndex((it) => it.id === id);
  const all = Array.from({ length: order.length + 1 }, (_, i) => i);
  if (at < 0) return [];
  if (!isSectionHeader(order[at])) return all;
  return all.filter((i) => i === order.length || i === at || isSectionHeader(order[i]));
}

export function startRowDrag(
  e: PointerEvent,
  id: string,
  list: HTMLElement,
  order: readonly LayoutItem[],
  bp: NarrowBreakpoint,
): void {
  const rowOf = (one: string) => list.querySelector<HTMLElement>(`[data-row="${CSS.escape(one)}"]`);
  const row = rowOf(id);
  if (!row || e.button !== 0) return;
  const edges = edgesFor(order, id);
  const topOf = (el: HTMLElement) => list.getBoundingClientRect().top + el.offsetTop;
  // Where the line of an edge is, now: the page scrolls under the finger.
  const lineOf = (edge: number) => {
    const next = order[edge] && rowOf(order[edge].id);
    if (next) return topOf(next);
    const last = rowOf(order[order.length - 1].id)!;
    return topOf(last) + last.offsetHeight;
  };
  let grab = 0;

  const end = () => {
    delete row.dataset.lifted;
    row.style.transform = '';
    setCanvas({ busy: null });
  };
  follow(e, {
    begin: 'press',
    scrolls: list,
    covered: COVERED,
    onBegin: (at) => {
      const from = at.y - topOf(row);
      // An open row is half of the screen, and what is held is the line with its name.
      flushSync(() => {
        getDashboardStore().getState().actions.selectTile(null);
        setCanvas({ busy: { kind: 'row', id, edge: null } });
      });
      grab = Math.min(from, row.offsetHeight / 2);
      row.dataset.lifted = 'held';
    },
    onMove: (at) => {
      row.style.transform = `translateY(${at.y - grab - topOf(row)}px)`;
      const middle = at.y - grab + row.offsetHeight / 2;
      const far = (edge: number) => Math.abs(lineOf(edge) - middle);
      const edge = edges.reduce((best, one) => (far(one) < far(best) ? one : best));
      const { busy } = canvasStore.getState();
      if (busy?.kind !== 'row' || busy.edge !== edge) setCanvas({ busy: { kind: 'row', id, edge } });
    },
    onDrop: () => {
      const { busy } = canvasStore.getState();
      const from = row.getBoundingClientRect().top;
      flushSync(() => {
        if (busy?.kind === 'row' && busy.edge !== null) moveInOrderTo(id, busy.edge, bp);
      });
      end();
      // From where it was let go to its place.
      const by = from - row.getBoundingClientRect().top;
      const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!isCalm) {
        row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
          duration: SETTLE_MS,
          easing: 'ease-out',
        });
      }
      row.querySelector<HTMLElement>('.list-row__main')?.focus({ preventScroll: true });
    },
    onCancel: end,
  });
}
