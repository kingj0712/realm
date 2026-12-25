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
  evaluateThresholds,
  readingOf,
  useMicroFits,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  type Stat,
  type Thresholds,
} from '../pane';
import { lineWidth, roomUnderLead } from '../pane/fit';
import { paneSizeFor, type PaneBox } from '../../layout/paneSize';

interface HistoryBarsTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // How many days.
  bars?: number;
  precision?: number;
  // An attribute with one number per day, today last. Without it the days come
  // from the recorder.
  attributeKey?: string;
  thresholds?: Thresholds;
}

// What each day came to. The number is the entity's own state, which for a daily
// meter is today so far, and today is the solid bar at the right.
export const HistoryBarsTile: FC<HistoryBarsTileProps> = ({
  entityId,
  label,
  icon,
  bars = 14,
  precision,
  attributeKey,
  thresholds,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const { locale } = env;
  const { phase, data } = useDailyValues(
    display.missing ? null : display.entity,
    attributeKey || undefined,
    Math.max(1, Math.round(bars)),
  );
  const days = data ?? [];
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const amount = display.entity ? isAmount(display.entity) : false;
  const sum = summarizeDays(days);
  const format = reading?.format ?? ((v: number) => String(Math.round(v)));
  let line = phase === 'error' ? notAvailable('History') : '';
  // One day has no average, it is a bar in the chart.
  if (sum && sum.averaged > 1)
    line = `Average ${format(sum.average)} ${amount ? 'a day' : `in ${sum.averaged} d`}`;
  const roomBeside = useMicroFits(reading?.text ?? '', reading?.unit, line);
  const roomForAxis = useRoomFor(WELL_MIN);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;
  // Not while they are on their way: the number is there already.
  if (!sum && phase === 'ready')
    return (
      <MissingTile
        label={friendly}
        icon={icon}
        state={describeMissing('no-data', { line: 'No days recorded yet' })}
      />
    );

  const unit = reading?.unit ?? '';
  const text = reading?.text ?? stateText(entity).text;
  const chart = { days, format, unit, thresholds };
  const drawn = sum != null && sum.count > 1;
  const under = cls === 'S' && drawn && !roomBeside;

  const date = (ms: number) => formatDate(ms, { locale: floating(locale), year: false });
  const stats: Stat[] = drawn
    ? [
        { label: 'High', value: format(sum.hi.value), unit: date(sum.hi.from) },
        { label: 'Low', value: format(sum.lo.value), unit: date(sum.lo.from) },
      ]
    : [];
  if (amount && drawn) stats.push({ label: `Total, ${sum.count} d`, value: format(sum.total), unit });

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={reading ? evaluateThresholds(reading.value, thresholds) : 'idle'}
        onClick={() => setOpen(true)}
        primary={
          reading ? (
            <Hero value={reading.text} shorter={reading.shorter} unit={unit} />
          ) : (
            <StateWord text={text} />
          )
        }
        context={
          under ? (
            <div className="spark-under">
              <DayBars {...chart} days={w === 'narrow' ? days.slice(-14) : days} plain />
            </div>
          ) : (
            line && <ContextLine>{line}</ContextLine>
          )
        }
        micro={
          roomBeside && drawn ? (
            <div className="spark-beside">
              <DayBars {...chart} plain />
            </div>
          ) : undefined
        }
        flex={
          drawn ? (
            <DayBars {...chart} average={sum.average} plain={!roomForAxis} />
          ) : // The place of the bars, or a long number beside them gets smaller when they come.
          phase === 'waiting' ? (
            <div className="day-bars chart-first" />
          ) : undefined
        }
        attrs={stats.length > 0 ? <DayFigures items={stats} hero={{ text, unit }} /> : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={joinUnitText(text, unit)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

// Px the bars have between them. The lead column beside an L or W chart takes at
// least 200, and the chart of a 12 column strip stops at 448.
function chartWidth(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  const body = box.w - 24;
  if (cls === 'W') return Math.min(448, body - 216) - 24;
  if (cls === 'L') return body - 216 - 40;
  return body - 40;
}

interface DayBarsProps {
  days: readonly DayValue[];
  format: (value: number) => string;
  unit: string;
  thresholds?: Thresholds;
  average?: number;
  // Bars only: beside or under a short pane's number.
  plain?: boolean;
}

const NAME_PX = 28; // Wed
const LETTER_PX = 13; // W
const DATE_PX = 46; // Dec 24 and some air

const DayBars: FC<DayBarsProps> = ({ days, format, unit, thresholds, average, plain = false }) => {
  const { locale } = useHassEnv();
  const { h } = usePaneSize();
  const slot = usePaneValue((box) => Math.floor((chartWidth(box) / days.length) * 2) / 2);
  // A pane dragged low has 28px of bars. A number on each would be most of it.
  const tall = usePaneValue((box) => paneSizeFor(box.w, box.h).h !== 'regular' || roomUnderLead(box) >= 80);
  const values = days.map((d) => d.value ?? 0);
  // Bars start at zero, also when some of them go below it.
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const at = (v: number) => ((v - lo) / span) * 100;
  const peak = values.indexOf(hi);
  const every =
    tall && Math.max(...days.map((d) => (d.value == null ? 0 : lineWidth(format(d.value))))) + 6 <= slot;

  // A name under every bar, or its first letter, or the date of every week that
  // has room for one.
  const weeks = Math.max(1, Math.ceil(DATE_PX / (7 * Math.max(1, slot))));
  const nameOf = (d: DayValue, i: number): string => {
    if (slot >= NAME_PX) return weekdayText(d.from, 'short', locale);
    if (slot >= LETTER_PX) return weekdayText(d.from, 'narrow', locale);
    const roomBefore = (i + 1) * slot >= DATE_PX - 6;
    return (days.length - 1 - i) % (7 * weeks) === 0 && roomBefore
      ? formatDate(d.from, { locale: floating(locale), year: false })
      : '';
  };

  const classes = ['day-bars', plain ? 'day-bars--plain' : 'chart-first'];
  if (!plain && h !== 'short') classes.push('day-bars--well');
  return (
    <div className={classes.join(' ')}>
      <div className="day-bars__plot">
        <div className="day-bars__cols">
          {days.map((d, i) => {
            const v = d.value;
            const verdict = v == null ? 'idle' : evaluateThresholds(v, thresholds);
            const tone = verdict === 'warn' || verdict === 'alarm' ? ` day-bars__bar--${verdict}` : '';
            return (
              <div key={d.from} className="day-bars__col" title={dayTitle(d, format, unit, locale)}>
                {v != null && (
                  <span
                    className={`day-bars__bar${tone}${d.today ? ' is-today' : ''}`}
                    style={{ bottom: `${at(Math.min(0, v))}%`, height: `${(Math.abs(v) / span) * 100}%` }}
                  >
                    {!plain && (every || i === peak) && <b className="day-bars__num">{format(v)}</b>}
                  </span>
                )}
              </div>
            );
          })}
          {!plain && average != null && (
            // Across the bars it runs into the numbers that stand on them: a bar a little
            // under the average has its number just there. Then it is a mark at the edge.
            <span
              className={`day-bars__average${every ? ' is-mark' : ''}`}
              style={{ bottom: `${at(average)}%` }}
            >
              <b>{format(average)}</b>
            </span>
          )}
        </div>
      </div>
      {!plain && (
        <div className="day-bars__axis" aria-hidden>
          {days.map((d, i) => (
            <span key={d.from} className={d.today ? 'is-today' : undefined}>
              <i className={slot < LETTER_PX ? 'is-date' : undefined}>{nameOf(d, i)}</i>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
