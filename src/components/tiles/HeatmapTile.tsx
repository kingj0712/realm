import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DayFigures } from './dayFigures';
import { dayTitle, isAmount, summarizeDays, useDailyValues, weekdayText, type DayValue } from './dailyValues';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { describeMissing, notAvailable } from '../../format/missing';
import { stateText } from '../../format/stateText';
import { formatDate } from '../../format/time';
import { floating } from '../../format/zone';
import { joinUnitText } from '../../format/value';
import {
  ContextLine,
  Hero,
  StateWord,
  WELL_MIN,
  readingOf,
  useListsFigures,
  useMicroFits,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  type Stat,
} from '../pane';
import { roomUnderLead } from '../pane/fit';
import { heatmapLevel, heatmapRange, type HeatmapRange } from './heatmapScale';

interface HeatmapTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Days in a row. Seven puts every weekday in its own column.
  cols?: number;
  // Attribute name on the entity holding the array (default: 'history_28d'). An
  // entity without it is read from the recorder.
  historyAttribute?: string;
}

const DAYS = 28;

// Four weeks as a calendar: a row per week, today in the bottom right corner. The
// line under the number is the scale of the colors, so there is no legend to look
// for.
export const HeatmapTile: FC<HeatmapTileProps> = ({
  entityId,
  label,
  icon,
  cols = 7,
  historyAttribute = 'history_28d',
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls } = usePaneSize();
  const listed = useListsFigures();
  const [open, setOpen] = useState(false);
  const { locale } = env;
  const perRow = Math.max(1, Math.round(cols));
  const { phase, data } = useDailyValues(display.missing ? null : display.entity, historyAttribute, DAYS);
  const days = data ?? [];
  const reading = display.missing ? null : readingOf(display.entity, env);
  // Color runs from the data's own min to its max (see heatmapScale.ts).
  const range = heatmapRange(days.map((d) => d.value));
  const format = reading?.formatLimit ?? ((v: number) => String(v));
  const rangeLine = range ? `H ${format(range.max)} L ${format(range.min)} in ${days.length} d` : '';
  const roomBeside = useMicroFits(reading?.text ?? '', reading?.unit, rangeLine);
  const roomForNames = useRoomFor(WELL_MIN);
  // Whole weeks only. The oldest go first.
  const rows = usePaneValue((box) => {
    const room = cls === 'M' ? roomUnderLead(box) : cls === 'L' ? box.h - 48 : roomUnderLead(box) - 56;
    return Math.max(1, Math.floor((room - 16) / 11));
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const amount = isAmount(entity);
  const sum = summarizeDays(days);
  if (phase === 'ready' && !(range && sum))
    return (
      <MissingTile
        label={friendly}
        icon={icon}
        state={describeMissing('no-data', { line: 'No data for any day' })}
      />
    );

  const unit = reading?.unit ?? '';
  const text = reading?.text ?? stateText(entity).text;
  const frame = {
    entityId,
    label: friendly,
    icon,
    onClick: () => setOpen(true),
    primary: reading ? (
      <Hero value={reading.text} shorter={reading.shorter} unit={unit} />
    ) : (
      <StateWord text={text} />
    ),
  };
  const modal = open && (
    <EntityDetailModal
      entityId={entityId}
      title={friendly}
      pill={joinUnitText(text, unit)}
      onClose={() => setOpen(false)}
    />
  );
  // On their way, or refused. The number is there already.
  if (!range || !sum) {
    return (
      <>
        <BaseTile
          {...frame}
          context={phase === 'error' ? <ContextLine>{notAvailable('History')}</ContextLine> : undefined}
          // Its place, or the number beside it gets smaller when it comes.
          flex={phase === 'waiting' ? <div className="heat-grid chart-first" /> : undefined}
        />
        {modal}
      </>
    );
  }

  // All cells with as many decimals: one of exactly 10 stood between six of 10.0.
  const whole = days.every((d) => d.value == null || Number.isInteger(d.value));
  const cell = whole ? format : (reading?.format ?? format);
  const grid = { days, range, format: cell, unit };
  const date = (ms: number) => formatDate(ms, { locale: floating(locale), year: false });
  // The same cells as the bars of the same sensor: a value, and the day it was. Where
  // they are listed the scale of the colors only says which end is which.
  const exact = reading?.format ?? ((v: number) => format(Math.round(v)));
  const stats: Stat[] = [
    { label: 'High', value: exact(sum.hi.value), unit: date(sum.hi.from) },
    { label: 'Low', value: exact(sum.lo.value), unit: date(sum.lo.from) },
    { label: 'Average', value: exact(sum.average) },
  ];
  if (amount && cls !== 'T') stats.push({ label: `Total, ${sum.count} d`, value: exact(sum.total), unit });

  const under = cls === 'S' && !roomBeside;
  return (
    <>
      <BaseTile
        {...frame}
        meta={roomBeside ? undefined : `${days.length} d`}
        context={
          under ? (
            <div className="spark-under">
              <HeatGrid {...grid} cols={14} />
            </div>
          ) : // A ramp of 20px beside the small calendar says nothing. The same two
          // numbers in words do.
          roomBeside ? (
            <ContextLine>{rangeLine}</ContextLine>
          ) : (
            <HeatScale range={range} format={format} unit={unit} listed={listed} />
          )
        }
        micro={
          roomBeside ? (
            <div className="spark-beside">
              <HeatGrid {...grid} cols={14} />
            </div>
          ) : undefined
        }
        flex={
          cls === 'W' ? (
            // 64px is one row and its days, not four rows of slivers.
            <HeatGrid {...grid} cols={days.length} names />
          ) : roomForNames ? (
            <HeatGrid {...grid} days={days.slice(-rows * perRow)} cols={perRow} names weeks />
          ) : (
            <HeatGrid {...grid} cols={14} />
          )
        }
        attrs={<DayFigures items={stats} hero={{ text, unit }} />}
      />
      {modal}
    </>
  );
};

// Low end, ramp, high end with the unit: reads as "22 to 45 kWh".
const HeatScale: FC<{
  range: HeatmapRange;
  format: (v: number) => string;
  unit: string;
  // The two numbers stand in the figures.
  listed: boolean;
}> = ({ range, format, unit, listed }) => (
  <div className="heatmap-tile__legend">
    <span className="heatmap-tile__legend-value">{listed ? 'Low' : format(range.min)}</span>
    <span className="heatmap-tile__legend-bar" aria-hidden />
    <span className="heatmap-tile__legend-value">
      {listed ? 'High' : [format(range.max), unit].filter(Boolean).join(' ')}
    </span>
  </div>
);

interface HeatGridProps {
  days: readonly DayValue[];
  range: HeatmapRange;
  format: (value: number) => string;
  unit: string;
  cols: number;
  // The weekdays over (or under) the columns.
  names?: boolean;
  // Rows are weeks: room for the numbers and, in a wide pane, for the dates.
  weeks?: boolean;
}

const HeatGrid: FC<HeatGridProps> = ({ days, range, format, unit, cols, names = false, weeks = false }) => {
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
    if (!weeks) return false;
    const { h } = box;
    const width = (box.w - 24 - (h >= 280 || box.w < 480 ? 0 : 216) - (dated ? 48 : 0)) / cols;
    const under =
      h >= 280 ? roomUnderLead(box) - (box.w >= 480 ? 0 : 56) : box.w >= 480 ? h - 48 : roomUnderLead(box);
    return width >= 30 && (under - 16) / rows >= 22;
  });
  const last = days.slice(-cols);
  const row = (d: DayValue[]) => formatDate(d[0].from, { locale: floating(locale), year: false });
  const weekRows = Array.from({ length: rows }, (_, i) =>
    days.slice(Math.max(0, i * cols - lead), (i + 1) * cols - lead),
  );
  const header = named && (
    <div className="heat-grid__names" aria-hidden>
      {last.map((d) => (
        <span key={d.from} className={d.today ? 'is-today' : undefined}>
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
          const title = dayTitle(d, format, unit, locale);
          // A gap in the data stays an empty cell. It must not borrow a color,
          // which would read as a measured low.
          if (d.value == null) {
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
          return (
            <span
              key={d.from}
              className={`heatmap-tile__cell${today}${d.value === range.max && rows > 1 ? ' is-peak' : ''}`}
              style={{ ...place, '--heat': level.toFixed(2) } as React.CSSProperties}
              title={title}
            >
              {numbered && <b>{format(d.value)}</b>}
            </span>
          );
        })}
      </div>
      {!weeks && header}
    </div>
  );
};
