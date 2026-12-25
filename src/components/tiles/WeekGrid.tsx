import type { FC } from 'react';
import type { FormatLocale } from '../../format/locale';
import { calendarDaysBetween, formatDate, formatWeekday } from '../../format/time';
import { calendarDate, floating } from '../../format/zone';
import { usePaneSize } from '../../layout/PaneContext';

interface WeekGridProps {
  // From weeks.ts. Days and not moments (format/zone.ts), like `month`.
  weeks: readonly (readonly Date[])[];
  now: number;
  locale: FormatLocale | undefined;
  // The day it is about (a pickup, the end of a countdown), or the days (of a calendar,
  // of the post).
  mark?: Date | readonly Date[];
  // The days of something long, a holiday: a line under them.
  span?: readonly Date[];
  // A sheet of one month: the days of the ones around it are left blank.
  month?: Date;
  // The low rows, where the usual ones do not fit. A row never stretches: four sheets on
  // one page had four rhythms, and what is left over collects under them.
  low?: boolean;
}

const sameDay = (a: Date, b: Date | undefined) => b != null && calendarDaysBetween(a, b) === 0;

// A few weeks of calendar, today on a dark square and one day in a frame. Numerals and
// nothing else, so a date gets a place in the week without another word. The frame is a
// tint and not the solid blue of something that is on: nothing runs on the 16th.
export const WeekGrid: FC<WeekGridProps> = ({ weeks, now, locale: given, mark, span = [], month, low }) => {
  const today = calendarDate(now, given);
  const marks = mark instanceof Date ? [mark] : (mark ?? []);
  const marked = marks.map((d) => calendarDate(d.getTime(), given));
  const lined = span.map((d) => calendarDate(d.getTime(), given));
  const locale = floating(given);
  const { cls, w } = usePaneSize();
  // Several are the days of a list beside it: noted, and none of them framed. That sheet
  // is small, and its days have no room for the name of a month.
  const several = Array.isArray(mark);
  const named = w !== 'narrow' && month == null && !several;
  const dense = low ?? (cls === 'M' || cls === 'W');
  return (
    <div className={`week-grid${dense ? ' week-grid--low' : ''}`} aria-hidden>
      <div className="week-grid__row week-grid__row--names">
        {weeks[0].map((d) => (
          <span key={d.getDay()}>{formatWeekday(d, { locale, style: 'narrow' })}</span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0].getTime()} className="week-grid__row">
          {week.map((d) => {
            if (month && d.getMonth() !== month.getMonth()) return <span key={d.getTime()} />;
            const classes = ['week-grid__day'];
            if (marked.some((m) => sameDay(d, m))) classes.push(several ? 'is-noted' : 'is-marked');
            if (lined.some((m) => sameDay(d, m))) classes.push('is-in-span');
            if (sameDay(d, today)) classes.push('is-today');
            else if (d < today) classes.push('is-past');
            if (named && d.getDate() === 1) classes.push('is-first');
            return (
              <span key={d.getTime()} className={classes.join(' ')}>
                {/* Where one month runs into the next, the 1st says which. */}
                {named && d.getDate() === 1 ? formatDate(d, { locale, year: false }) : d.getDate()}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};
