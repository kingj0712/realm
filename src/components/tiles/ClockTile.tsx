import type { CSSProperties, FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { useEntity, useHassEnv } from '../../hass';
import { calendarDaysBetween, formatClock, formatDate, uses12HourClock } from '../../format/time';
import { calendarDate } from '../../format/zone';
import { usePaneSize, usePaneValue } from '../pane';
import { FRAME, microFits } from '../pane/fit';
import { clockFit, timeWidth } from './clockFit';
import { DayBar } from './DayBar';
import { readSunDay } from './sunArc';
import { useTime } from './useTime';
import { WeekGrid } from './WeekGrid';
import { fitSheet } from './weekRoom';
import { firstWeekday, monthWeeks } from './weeks';

interface ClockTileProps {
  label?: string;
  icon?: ReactNode;
  showSeconds?: boolean;
  // true forces 12-hour, false forces 24-hour. Unset follows the dashboard's
  // clock format: the Time format in the HA profile, or the browser's when
  // there is no HA.
  hour12?: boolean;
}

// "8:47 PM" in its numerals and what stands before or after them. Which side
// AM and PM are on depends on the language.
function splitClock(text: string): [before: string, digits: string, after: string] {
  const m = /^(\D*)(\d.*\d)(\D*)$/.exec(text);
  return m ? [m[1], m[2], m[3]] : ['', text, ''];
}

// The time as big as the pane allows, the date under it, and then what a clock on
// a wall is asked for next: how much of the day is left, and the month. Neither
// needs setting up. The day bar is there when Home Assistant has its sun.
export const ClockTile: FC<ClockTileProps> = ({ label = 'Time', icon, showSeconds = false, hour12 }) => {
  const now = useTime(showSeconds);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const sun = useEntity('sun.sun');

  const twelve = hour12 ?? uses12HourClock(locale);
  const fit = usePaneValue((box) => {
    const { px, below, beside } = clockFit(box, { seconds: showSeconds, twelve });
    return `${px}|${Math.floor(below)}|${Math.floor(beside)}`;
  });
  const [px, below, beside] = fit.split('|').map(Number);
  const bodyH = usePaneValue((box) => Math.floor(box.h) - FRAME);

  const [before, digits, after] = splitClock(formatClock(now, { locale, hour12, seconds: showSeconds }));
  const dateStr = formatDate(now, { locale, weekday: true, year: false });
  const day = sun ? readSunDay(sun.state, sun.attributes, now.getTime()) : null;
  const roomBeside = usePaneValue((box) =>
    microFits(box, timeWidth(32, { seconds: showSeconds, twelve }), dateStr),
  );
  const short = cls === 'S' || cls === 'W';
  const hasDay = day != null && day.rise != null && day.set != null;

  const time = (
    <span className="clock-tile__time" style={{ '--clock-size': `${px}px` } as CSSProperties}>
      {before}
      <span className="clock-tile__digits">
        {digits.split(/(:)/).map((part, i) => (i % 2 ? <span key={i}>{part}</span> : part))}
      </span>
      {after && <span className="unit">{after}</span>}
    </span>
  );
  const date = <span className="clock-tile__date">{dateStr}</span>;
  const bar = hasDay && (
    <DayBar day={day} now={now.getTime()} locale={locale} full={cls === 'W' || cls === 'XL'} />
  );

  if (short) {
    return (
      <BaseTile
        label={label}
        icon={icon}
        primary={time}
        context={<div className="context-line clock-tile__date">{dateStr}</div>}
        flex={cls === 'W' && beside > 200 ? bar || undefined : undefined}
        micro={roomBeside ? bar || undefined : undefined}
      />
    );
  }
  const today = calendarDate(now.getTime(), locale);
  const sheet = monthWeeks(today, firstWeekday(locale));
  const thisWeek = sheet.findIndex((week) => calendarDaysBetween(week[0], today) < 7);
  const { low, from, count } = fitSheet(cls === 'T' ? below : bodyH, sheet.length, thisWeek);
  const month = count > 0 && (
    <WeekGrid
      weeks={sheet.slice(from, from + count)}
      low={low}
      now={now.getTime()}
      month={today}
      locale={locale}
    />
  );
  return (
    <BaseTile label={label} icon={icon}>
      <div className={`clock-tile${beside ? ' clock-tile--split' : ''}`}>
        <div className="clock-tile__now">
          {time}
          {date}
          {cls !== 'T' && below >= 28 && bar}
        </div>
        {(beside > 0 || (cls === 'T' && below >= 120)) && month}
      </div>
    </BaseTile>
  );
};
