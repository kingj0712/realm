import type { FC } from 'react';
import { useHassEnv } from '../../hass';
import { formatDate } from '../../format/time';
import { floating } from '../../format/zone';
import { usePaneSize, usePaneValue } from '../pane';
import { roomUnderLead } from '../pane/fit';
import { dayTitle, weekdayText, type DayFormats, type DayValue } from './dailyValues';
import { heatmapLevel, type HeatmapRange } from './heatmapScale';

interface HeatGridProps {
  days: readonly DayValue[];
  // Of all the days there are, also the ones that have no room.
  range: HeatmapRange | null;
  formats: DayFormats;
  unit: string;
  cols: number;
  // The weekdays over (or under) the columns.
  names?: boolean;
  // Rows are weeks: room for the numbers and, in a wide pane, for the dates.
  weeks?: boolean;
  // Alone in a window: every cell is wide enough for its number, on a phone as well.
  alone?: boolean;
}

export const HeatGrid: FC<HeatGridProps> = ({
  days,
  range,
  formats,
  unit,
  cols,
  names = false,
  weeks = false,
  alone = false,
}) => {
  const { locale } = useHassEnv();
  const { w } = usePaneSize();
  // Today closes the last row, so a list that does not fill its rows leaves the
  // gap at the start, where the oldest day is.
  const lead = (cols - (days.length % cols)) % cols;
  const rows = Math.ceil(days.length / cols);
  // Only with whole weeks across does a column stand for a weekday.
  const named = names && (cols % 7 === 0 || rows === 1);
  const dated = weeks && named && w === 'wide';
  const numbered = usePaneValue((box) => {
    if (!weeks || alone) return alone;
    const { h } = box;
    const width = (box.w - 24 - (h >= 280 || box.w < 480 ? 0 : 216) - (dated ? 48 : 0)) / cols;
    const under =
      h >= 280 ? roomUnderLead(box) - (box.w >= 480 ? 0 : 56) : box.w >= 480 ? h - 48 : roomUnderLead(box);
    return width >= 30 && (under - 16) / rows >= 22;
  });
  const last = days.slice(-cols);
  // Less than a row: the names begin where the days do.
  const offset = (i: number) => (i === 0 && last.length < cols ? { gridColumnStart: lead + 1 } : undefined);
  const row = (d: DayValue[]) => formatDate(d[0].from, { locale: floating(locale), year: false });
  const weekRows = Array.from({ length: rows }, (_, i) =>
    days.slice(Math.max(0, i * cols - lead), (i + 1) * cols - lead),
  );
  const header = named && (
    <div className="heat-grid__names" aria-hidden>
      {last.map((d, i) => (
        <span key={d.from} className={d.today ? 'is-today' : undefined} style={offset(i)}>
          {weekdayText(d.from, dated ? 'short' : 'narrow', locale)}
        </span>
      ))}
    </div>
  );
  return (
    <div
      className={`heat-grid${weeks ? ' chart-first' : ''}${dated ? ' heat-grid--dated' : ''}`}
      style={{ '--heat-cols': cols } as React.CSSProperties}
    >
      {weeks && header}
      {dated && (
        <div className="heat-grid__dates" aria-hidden>
          {weekRows.map((d) => (
            <span key={d[0].from}>{row(d)}</span>
          ))}
        </div>
      )}
      <div className="heat-grid__cells">
        {days.map((d, i) => {
          const place = i === 0 && lead > 0 ? { gridColumnStart: lead + 1 } : undefined;
          const today = d.today ? ' is-today' : '';
          const title = dayTitle(d, formats.exact, unit, locale);
          // A gap in the data stays an empty cell. It must not borrow a color,
          // which would read as a measured low.
          if (d.value == null || !range) {
            return (
              <span
                key={d.from}
                className={`heatmap-tile__cell heatmap-tile__cell--empty${today}`}
                style={place}
                title={title}
              />
            );
          }
          const level = heatmapLevel(d.value, range);
          const number = formats.mark(d.value);
          return (
            <span
              key={d.from}
              className={`heatmap-tile__cell${today}${d.value === range.max && range.max > range.min && rows > 1 ? ' is-peak' : ''}`}
              style={{ ...place, '--heat': level.toFixed(2) } as React.CSSProperties}
              title={title}
            >
              {numbered && number && <b>{number}</b>}
            </span>
          );
        })}
      </div>
      {!weeks && header}
    </div>
  );
};
