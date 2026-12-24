// Date and duration helpers shared by tiles.
// Notes to self: this file starts small on purpose. It holds the two parsing
// fixes that were causing wrong output today. The locale-aware formatting
// (relative ages, one clock format per dashboard) is planned to land here
// later, so add to this module instead of starting another one.

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

// True for a bare calendar date like '2026-05-16'. HA sends these for all-day
// calendar events and for things like a trash pickup date. They carry no time
// and no zone.
export function isDateOnly(s: string): boolean {
  return DATE_ONLY.test(s);
}

// Notes to self: '2026-05-16' must stay May 16 in every time zone.
// new Date(s) treats a date-only string as UTC midnight, which is the evening
// before anywhere west of UTC (a Saturday pickup rendered as Friday in
// Michigan). Build date-only strings from their parts in local time instead.
// Anything with a time in it goes through the normal parser untouched.
export function parseHaDate(s: string): Date {
  const m = DATE_ONLY.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
}

// True when a duration string means "nothing left": '0:00', '00:00',
// '0:00:00', a bare '0' and so on. Appliances report idle with different zero
// padding (the demo microwave says '0:00', others say '00:00'), so compare the
// parsed numbers and never the text. Text that is not numbers ('Done', an
// empty string, a dash placeholder) is not treated as zero: the caller decides
// what to do with it.
export function isZeroDuration(s: string): boolean {
  return s
    .trim()
    .split(':')
    .every((p) => /^\d+(\.\d+)?$/.test(p) && Number(p) === 0);
}
