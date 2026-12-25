// Days of the test house, on whatever clock the machine is that runs the tests.
import { TIME_ZONE } from './config';

export const HOUR = 3_600_000;

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
});
const read = (ms: number) =>
  Object.fromEntries(parts.formatToParts(ms).map(({ type, value }) => [type, value]));

// 2026-12-25
export const dateAt = (ms: number): string => {
  const { year, month, day } = read(ms);
  return `${year}-${month}-${day}`;
};
export const hourAt = (ms: number): number => Number(read(ms).hour);

// The date of a day from today: 1 is tomorrow. From noon, so that no change of the clocks
// makes it another one.
export function houseDate(daysFromNow: number, now = Date.now()): string {
  const noon = Date.parse(`${dateAt(now)}T12:00:00Z`);
  return new Date(noon + daysFromNow * 24 * HOUR).toISOString().slice(0, 10);
}

// "Fri, Dec 25", as the panes write a date.
export const inWords = (date: string): string =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
