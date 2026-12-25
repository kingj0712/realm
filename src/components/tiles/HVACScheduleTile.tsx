import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MIN, blockAt, changesAfter, scheduleBlocks, type ScheduleBlock } from './schedule';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import type { FormatLocale } from '../../format/locale';
import { describeMissing } from '../../format/missing';
import { formatClock } from '../../format/time';
import { floating, houseZone, partsAt } from '../../format/zone';
import { formatNumber, parseNumber } from '../../format/value';
import { Pane } from '../../layout/PaneContext';
import { paneSizeFor, type PaneBox } from '../../layout/paneSize';
import {
  ContextLine,
  Hero,
  Stats,
  WELL_MIN,
  useListsFigures,
  useMicroFits,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  type Stat,
} from '../pane';
import { useMinute } from '../pane/clock';
import { lineWidth } from '../pane/fit';
import { hourText } from './plotAxis';

interface HVACScheduleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const clock = (minute: number, locale: FormatLocale | undefined) =>
  formatClock(new Date(2026, 0, 1, 0, minute), { locale: floating(locale) });

// What the thermostat is set to now, until when, and the whole day under it. The
// number is the plan, not the room: the pane's name says schedule.
export const HVACScheduleTile: FC<HVACScheduleTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const listed = useListsFigures();
  const roomForAxis = useRoomFor(WELL_MIN);
  // The schedule is the house's, also when somebody looks at it from another zone.
  const clockNow = partsAt(useMinute() - 1, houseZone(locale));

  const blocks = scheduleBlocks(display.entity?.attributes.schedule);
  // A sensor may say which hour it is in. Otherwise the wall clock does.
  const hour = parseNumber(display.entity?.attributes.current_hour);
  const now = hour == null ? clockNow.hour * 60 + clockNow.minute : hour * 60 + 30;
  const current = blockAt(blocks, now);
  const decimals = blocks.some((b) => !Number.isInteger(b.value)) ? 1 : 0;
  const format = (v: number) => formatNumber(v, decimals, locale);
  const changes = changesAfter(blocks, now);
  const [next] = changes;
  const upcoming: Stat[] = changes
    .slice(0, 4)
    .map((c) => ({ label: clock(c.at % DAY_MIN, locale), value: `${format(c.value)}\u00b0` }));
  // Where the next changes are listed, the line does not say the first one too.
  const until = next ? `Until ${clock(next.at % DAY_MIN, locale)}` : current ? 'All day' : '';
  const line = next && !listed ? `${until}, then ${format(next.value)}\u00b0` : until;
  const text = current ? format(current.value) : '--';
  const roomBeside = useMicroFits(text, '\u00b0', line);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  if (blocks.length === 0) {
    const state = describeMissing('empty-collection', { line: 'No schedule on this device' });
    return <MissingTile label={friendly} icon={icon} state={state} />;
  }

  const chart = { blocks, now, format };
  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        onClick={() => setOpen(true)}
        primary={<Hero value={text} unit={current ? '\u00b0' : undefined} muted={!current} />}
        context={line && <ContextLine>{line}</ContextLine>}
        micro={
          roomBeside ? (
            <div className="spark-beside">
              <ScheduleChart {...chart} plain />
            </div>
          ) : undefined
        }
        flex={<ScheduleChart {...chart} plain={!roomForAxis} />}
        attrs={
          upcoming.length > 0 ? <Stats items={cls === 'T' ? upcoming.slice(0, 3) : upcoming} /> : undefined
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={current ? `${text}\u00b0` : undefined}
          onClose={() => setOpen(false)}
        >
          <Pane nominalHeight={240}>
            <div className="entity-history">
              <ScheduleChart {...chart} />
              <Stats
                as="cells"
                items={blocks.map((b) => ({
                  label: clock(b.from, locale),
                  value: `${format(b.value)}\u00b0`,
                }))}
              />
            </div>
          </Pane>
        </EntityDetailModal>
      )}
    </>
  );
};

// Px across the day. The lead column beside an L or W chart takes at least 200,
// and the chart of a 12 column strip stops at 448.
function chartWidth(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  const body = box.w - 24;
  if (cls === 'W') return Math.min(448, body - 216);
  return (cls === 'L' ? body - 216 : body) - 16;
}

interface ScheduleChartProps {
  blocks: readonly ScheduleBlock[];
  now: number;
  format: (value: number) => string;
  // Steps only: beside a short pane's number.
  plain?: boolean;
}

// The day from midnight to midnight as steps, each with its setpoint on it, and a
// line at now. Drawn in percent, with the words as HTML on top, so every hour is
// exactly where its number says.
const ScheduleChart: FC<ScheduleChartProps> = ({ blocks, now, format, plain = false }) => {
  const { locale } = useHassEnv();
  const { h, w } = usePaneSize();
  const width = usePaneValue((box) => Math.round(chartWidth(box) / 10) * 10);
  const values = blocks.map((b) => b.value);
  const hi = Math.max(...values);
  const lo = Math.min(...values);
  // Eight degrees at least, so one degree at night is not a cliff. A third of the
  // height goes under the lowest step: a step on the floor of the chart reads as
  // off.
  const span = Math.max(hi - lo, 8);
  const y = (v: number) => Math.round((1 - (v - (hi - span * 1.35)) / (span * 1.35)) * 10000) / 100;
  const x = (minute: number) => Math.round((minute / DAY_MIN) * 10000) / 100;
  const steps = blocks
    .map((b, i) => {
      const joined = i > 0 && blocks[i - 1].to === b.from;
      return `${joined ? 'L' : 'M'}${x(b.from)},${y(b.value)}L${x(b.to)},${y(b.value)}`;
    })
    .join('');
  const current = blockAt(blocks, now);
  const hours = w === 'narrow' ? [0, 12, 24] : [0, 6, 12, 18, 24];

  const classes = ['schedule', plain ? 'schedule--plain' : 'chart-first'];
  if (!plain && h !== 'short') classes.push('schedule--well');
  return (
    <div className={classes.join(' ')}>
      <div className="schedule__plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {blocks.map((b) => (
            <rect
              key={b.from}
              className={`schedule__block${b === current ? ' is-now' : ''}`}
              x={x(b.from)}
              y={y(b.value)}
              width={x(b.to) - x(b.from)}
              height={100 - y(b.value)}
            />
          ))}
          <path className="trend__line" d={steps} />
        </svg>
        {!plain &&
          blocks.map((b) => {
            const text = `${format(b.value)}\u00b0`;
            // Only where it fits on its own step. The colors and the list say the
            // rest. Not on the step of now: that is the number of the pane, and the
            // line at now goes through it.
            if (b === current || lineWidth(text) + 6 > ((b.to - b.from) / DAY_MIN) * width) return null;
            return (
              <span
                key={b.from}
                className="schedule__value"
                style={{ left: `${x((b.from + b.to) / 2)}%`, top: `${y(b.value)}%` }}
              >
                {text}
              </span>
            );
          })}
        <span className="schedule__now" style={{ left: `${x(now)}%` }}>
          {current && <i className="trend__dot" style={{ top: `${y(current.value)}%` }} />}
        </span>
      </div>
      {!plain && (
        <div className="schedule__hours" aria-hidden>
          {hours.map((hour) => (
            <span
              key={hour}
              className={hour === 0 ? 'is-start' : hour === 24 ? 'is-end' : undefined}
              style={{ left: `${(hour / 24) * 100}%` }}
            >
              {hourText(new Date(2026, 0, 1, hour).getTime(), floating(locale))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
