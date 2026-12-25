// A day of setpoints as blocks of time, and what comes next. Pure, in minutes
// since midnight.
//
// Notes to self: the shape is our own (a `schedule` attribute with one setpoint
// per hour). No Home Assistant integration sends it as it is, a template sensor
// has to. Any number of even steps works: 48 values are half hours.
export const DAY_MIN = 24 * 60;

export interface ScheduleBlock {
  from: number;
  to: number;
  value: number;
}

export interface ScheduleChange {
  // Minutes since today's midnight. Past 1440 it is tomorrow.
  at: number;
  value: number;
}

// Neighbors with the same setpoint are one block. A step that is not a number is
// a hole, not a zero.
export function scheduleBlocks(raw: unknown): ScheduleBlock[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const step = DAY_MIN / raw.length;
  const out: ScheduleBlock[] = [];
  raw.forEach((value: unknown, i) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    const from = i * step;
    const last = out[out.length - 1];
    if (last && last.value === value && last.to === from) last.to = from + step;
    else out.push({ from, to: from + step, value });
  });
  return out;
}

export const blockAt = (blocks: readonly ScheduleBlock[], minute: number): ScheduleBlock | null =>
  blocks.find((b) => minute >= b.from && minute < b.to) ?? null;

// Every change in the next 24 hours, soonest first. The day repeats, so late in
// the evening the list goes on into tomorrow morning.
export function changesAfter(blocks: readonly ScheduleBlock[], minute: number): ScheduleChange[] {
  const out: ScheduleChange[] = [];
  let value = blockAt(blocks, minute)?.value;
  for (const shift of [0, DAY_MIN]) {
    for (const b of blocks) {
      const at = b.from + shift;
      if (at <= minute || at > minute + DAY_MIN || b.value === value) continue;
      out.push({ at, value: b.value });
      value = b.value;
    }
  }
  return out;
}
