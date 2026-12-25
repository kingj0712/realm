// The tasks of one list: what is open, what is late, and how much of it a pane
// has room for. Pure; the tile draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import type { FormatLocale } from '../../format/locale';
import { calendarDaysBetween, formatWhen, isDateOnly, parseHaDate } from '../../format/time';
import type { HassEntity } from '../../types';
import { FRAME, FRAME_SHORT, GROUP_GAP, INSET_X, NUMERAL_PX, TOUCH_FINE, roomUnderLead } from '../pane/fit';
import { columnsThatFit } from '../pane/rows';

export interface TodoItem {
  uid: string;
  summary: string;
  status: 'needs_action' | 'completed';
  // A date, or a date and a time. Home Assistant's own names for both.
  due?: string;
  description?: string;
}

export const isDone = (item: TodoItem) => item.status === 'completed';

// Null when the entity does not carry its items. Home Assistant's own to-do lists
// do not: their state is the number of open ones, and that is all a pane can say.
export function readTasks(entity: HassEntity | null): TodoItem[] | null {
  const items = entity?.attributes.items;
  if (!Array.isArray(items)) return null;
  return items.filter((i): i is TodoItem => i != null && typeof i.summary === 'string');
}

export function isLate(item: TodoItem, now: number, locale?: FormatLocale): boolean {
  if (!item.due || isDone(item)) return false;
  // A day that is not over yet is not late.
  return isDateOnly(item.due)
    ? calendarDaysBetween(now, item.due, locale) < 0
    : parseHaDate(item.due, locale).getTime() < now;
}

// "Tomorrow", "Mon 3:00 PM", "2 d late". Empty without a date.
export function dueText(item: TodoItem, now: number, locale?: FormatLocale): string {
  if (!item.due || isDone(item)) return '';
  const days = calendarDaysBetween(now, item.due, locale);
  if (isLate(item, now, locale)) return days < 0 ? `${-days} d late` : 'Late';
  return formatWhen(item.due, { locale, now });
}

export interface TodoPlan {
  hero: boolean;
  context: boolean;
  rowPx: number;
  // The done ones get rows as well. All of them, or a count in the text. 'beside' =
  // a column of their own.
  done: 'none' | 'below' | 'beside';
}

// Px of the narrowest column of tasks. XL has two, a cell wide each.
export const TASK_PX = 180;
export const TASK_PX_XL = 260;

// The open tasks first, then the count as the hero, then the ones already done.
// Every row is ticked off with a finger or a mouse, so none is lower than that.
export function planTodo(box: PaneBox, open: number, done: number, touch: number): string {
  const { cls, h, w } = paneSizeFor(box.w, box.h);
  const row = Math.max(touch, TOUCH_FINE);
  const plan = (head: 'full' | 'hero' | 'none', room: number, across: number = 1) => {
    const holds = (px: number, count: number) => Math.floor(room / px) * across >= count;
    const all = done > 0 && holds(row, open + done);
    const roomy = holds(40, all ? open + done : open) && row < 40;
    return `${head}|${roomy ? 40 : row}|${all ? 'below' : 'none'}`;
  };
  if (cls === 'S') return plan('full', 0);
  const lead = box.w >= 480 ? 216 : 0;
  const split = (width: number) => columnsThatFit(width - 2 * INSET_X, TASK_PX, 32);
  if (cls === 'W') return plan('full', box.h - FRAME_SHORT, split(box.w - lead));
  const body = box.h - FRAME;
  if (cls === 'L') return plan('full', body, split(box.w - lead));
  const under = roomUnderLead(box);
  if (cls === 'XL') {
    const fits = (px: number) => Math.max(open, done) * px <= under;
    if (open > 0 && done > 0 && fits(row)) return `full|${row < 40 && fits(40) ? 40 : row}|beside`;
    return plan('full', under, 2);
  }
  const bare = body - NUMERAL_PX[h] - GROUP_GAP;
  // In a phone pane a task needs two lines more often than the pane needs its
  // context line.
  if (cls === 'T' && w === 'narrow' && row < 40 && done > 0 && (open + done) * 40 <= bare) {
    return 'hero|40|below';
  }
  if (open * row <= under) return plan('full', under);
  if (open * row <= bare) return plan('hero', bare);
  return plan('none', body);
}

export function readTodoPlan(text: string): TodoPlan {
  const [head, rowPx, done] = text.split('|');
  return {
    hero: head !== 'none',
    context: head === 'full',
    rowPx: Number(rowPx),
    done: done as TodoPlan['done'],
  };
}
