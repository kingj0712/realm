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
  // The day it is about (a pickup, the end of a countdown).
  mark?: Date;
  // A sheet of one month: the days of the ones around it are left blank.
  month?: Date;
}

const sameDay = (a: Date, b: Date | undefined) => b != null && calendarDaysBetween(a, b) === 0;

// A few weeks of calendar, today outlined and one day filled in. Numerals and
// nothing else, so a date gets a place in the week without another word.
export const WeekGrid: FC<WeekGridProps> = ({ weeks, now, locale: given, mark, month }) => {
  const today = calendarDate(now, given);
  const marked = mark && calendarDate(mark.getTime(), given);
  const locale = floating(given);
  const named = usePaneSize().w !== 'narrow' && month == null;
  return (
    <div className="week-grid" aria-hidden>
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
            if (sameDay(d, marked)) classes.push('is-marked');
            else if (sameDay(d, today)) classes.push('is-today');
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
