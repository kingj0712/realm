import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { formatClock, formatDuration } from '../../format/time';
import { stateText } from '../../format/stateText';
import {
  ContextLine,
  StateWord,
  Stats,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  useMinute,
  type Stat,
} from '../pane';
import { NUMERAL_PX, lineWidth, microFits, type Rung } from '../pane/fit';
import type { PaneClass } from '../../layout/paneSize';
import { DayBar } from './DayBar';
import { MoonGlyph, isMoonPhase } from './MoonGlyph';
import { SpanHero, SpanText, spanWidth } from './SpanHero';
import { SunArch } from './SunArch';
import { readSunDay } from './sunArc';

interface SunMoonTileProps {
  label?: string;
  icon?: ReactNode;
  sunEntityId: string;
  moonEntityId?: string;
}

// The feet of the arc: a gap, then a name and a time under each.
const FEET = 44;
const SPLIT = 32;
// What the moon and its name, or "Day length 14 h 30 min", need beside the arc.
const SIDE_LEAST = 184;

// How wide and high the arc is, for the body of a pane this size. Half an
// ellipse, but never higher than half a circle.
function archBox(cls: PaneClass, w: number, h: number): string {
  const body = { w: Math.floor(w) - 24, h: Math.floor(h) - 48 };
  const wide = cls === 'L' || cls === 'XL';
  const width = wide
    ? Math.min(Math.round((body.w - SPLIT) * (cls === 'XL' ? 0.7 : 0.55)), body.w - SPLIT - SIDE_LEAST)
    : body.w;
  // At T three rows of figures stand under it.
  const height = body.h - FEET - (cls === 'T' ? 76 : 0);
  return `${width}|${Math.min(height, Math.floor(width / 2))}`;
}

// The biggest number that stands on the horizon without touching the arc: its
// top corners are the tight spot. 26px is the caption under it and its air.
function centerRung(text: string, w: number, h: number, tall: boolean): Rung {
  const half = w / 2 - 11;
  const rise = Math.min(h - 11, half);
  const fits = (r: Rung) => {
    const top = NUMERAL_PX[r] * 0.86 + 26;
    return top < rise && 2 * half * Math.sqrt(1 - (top / rise) ** 2) >= spanWidth(text, r, 16) + 16;
  };
  const steps: Rung[] = ['regular', 'short', 'min'];
  if (tall) steps.unshift('tall');
  return steps.find(fits) ?? 'min';
}

export const SunMoonTile: FC<SunMoonTileProps> = ({
  label = 'Sun & moon',
  icon,
  sunEntityId,
  moonEntityId,
}) => {
  const display = useEntityDisplay(sunEntityId);
  const moon = useEntity(moonEntityId ?? '');
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const listed = useListsFigures();
  // The sun moves with the clock and not with the entity's updates. A minute is
  // under a px of travel.
  const now = useMinute() - MINUTE_MS;
  // One string, so a resize only re-renders when the drawing changes.
  const box = usePaneValue((b) => archBox(cls, b.w, b.h));

  const day = readSunDay(display.entity?.state ?? '', display.entity?.attributes ?? {}, now);
  const clock = (t: number | null) => (t == null ? '' : formatClock(t, { locale }));
  // The moon is optional, and a phase we do not know is not a full moon.
  const phase = isMoonPhase(moon?.state) ? moon.state : null;
  const phaseName = phase ? stateText('sensor', phase) : '';

  const left = day.leftMs == null ? null : formatDuration(Math.max(60_000, day.leftMs), { locale });
  const next = clock(day.up ? day.set : day.rise);
  const hero = (rung?: Rung) =>
    left ? (
      <SpanHero text={left} rung={rung} />
    ) : (
      <StateWord text={day.up ? 'Day' : 'Night'} active={day.up} />
    );
  const line = left ? (day.up ? `Daylight left, sunset ${next}` : `Until sunrise at ${next}`) : '';

  const roomBeside = usePaneValue((b) => microFits(b, spanWidth(left ?? 'Night', 'short', 12), line));
  const roomBelow = usePaneValue((b) => b.h - 48 - FEET - Math.min(b.h, (b.w - 24) / 2) >= 40);
  if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;

  const [archW, archH] = box.split('|').map(Number);
  const side = cls === 'L' || cls === 'XL';
  const narrow = w === 'narrow';
  const stats: Stat[] = [
    day.dayMs
      ? {
          label: narrow ? 'Day' : 'Day length',
          value: <SpanText>{formatDuration(day.dayMs, { locale })}</SpanText>,
        }
      : null,
    day.dawn != null ? { label: 'First light', value: clock(day.dawn) } : null,
    day.dusk != null ? { label: 'Last light', value: clock(day.dusk) } : null,
    day.noon != null && side ? { label: 'Solar noon', value: clock(day.noon) } : null,
  ].filter((s) => s != null);

  // The moon stands between the two feet of the arc, on a line of its own under
  // them in a phone pane, and beside the arc where there is a column for it.
  const moonAt = !phase ? null : side ? 'side' : !narrow ? 'between' : roomBelow ? 'below' : null;
  const nameFits = lineWidth(phaseName) <= archW - 2 * 64 - 56;
  const moonBlock = (size: number) =>
    phase && (
      <div className="sky__moon sky__moon--big">
        <MoonGlyph phase={phase} size={size} />
        <div>
          <div className="sky__label">Moon</div>
          <div className="sky__phase">{phaseName}</div>
        </div>
      </div>
    );

  const arch = (
    <div className={`sky${side ? ' sky--split' : ''}`}>
      <div className="sky__main" style={{ width: archW }}>
        <SunArch width={archW} height={archH} day={day} hours={archW >= 200} />
        <div className="sky__center" style={{ height: archH }}>
          {hero(centerRung(left ?? 'Night', archW, archH, cls === 'XL'))}
          {left && <span className="sky__caption">{day.up ? 'of daylight left' : 'until sunrise'}</span>}
        </div>
        <div className="sky__feet">
          <Foot name="Sunrise" time={clock(day.rise)} />
          {phase && moonAt === 'between' && (
            <span className="sky__moon" title={phaseName}>
              <MoonGlyph phase={phase} size={24} />
              {nameFits ? phaseName : <span className="sr-only">{phaseName}</span>}
            </span>
          )}
          <Foot name="Sunset" time={clock(day.set)} />
        </div>
      </div>
      {side ? (
        <div className="sky__side">
          {moonBlock(cls === 'XL' ? 72 : 56)}
          <Stats items={stats} as="rows" />
        </div>
      ) : (
        <>
          {phase && moonAt === 'below' && (
            <span className="sky__moon">
              <MoonGlyph phase={phase} size={24} />
              {phaseName}
            </span>
          )}
          {cls === 'T' && <Stats items={stats} as="rows" />}
        </>
      )}
    </div>
  );

  return (
    <BaseTile
      label={label}
      entityId={sunEntityId}
      icon={icon}
      primary={hero()}
      context={line ? <ContextLine>{line}</ContextLine> : undefined}
      micro={roomBeside ? <SunArch width={104} height={52} day={day} /> : undefined}
      visual={arch}
      flex={cls === 'W' ? <DayBar day={day} now={now} locale={locale} full /> : undefined}
      attrs={cls === 'W' && listed && stats.length > 0 ? <Stats items={stats} as="cells" /> : undefined}
    />
  );
};

const Foot: FC<{ name: string; time: string }> = ({ name, time }) => (
  <span className="sky__foot">
    <span className="sky__label">{name}</span>
    <span className="sky__time">{time || '--'}</span>
  </span>
);
