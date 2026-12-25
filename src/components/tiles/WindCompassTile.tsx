import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  DAY_MS,
  useEntity,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { stateText } from '../../format/stateText';
import { joinUnitText, parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  StateWord,
  Stats,
  TrendSlot,
  dayStats,
  hasTrend,
  minSpanFor,
  readingOf,
  useMicroFits,
  usePaneSize,
  usePaneValue,
  useListsFigures,
  type Stat,
} from '../pane';
import { WindDial, useWindDialSize } from './WindDial';
import { compassPoint, convertSpeed, windName } from './windMath';

interface WindCompassTileProps {
  label?: string;
  icon?: ReactNode;
  speedEntityId: string;
  directionEntityId: string;
  // The station's gust sensor, when it has one.
  gustEntityId?: string;
}

const BUCKETS = 96;
// Under this pane width there is no column for figures beside the dial.
const SIDE_MIN = 320;

export const WindCompassTile: FC<WindCompassTileProps> = ({
  label = 'Wind',
  icon,
  speedEntityId,
  directionEntityId,
  gustEntityId,
}) => {
  const display = useEntityDisplay(speedEntityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const direction = useEntity(directionEntityId);
  const gustEntity = useEntity(gustEntityId ?? '');
  const reading = display.missing ? null : readingOf(display.entity, env);
  const points = useHistoryPoints(reading ? speedEntityId : '', BUCKETS, DAY_MS);
  const day = useHistorySummary(reading ? speedEntityId : '');
  const beside = usePaneValue((box) => box.w >= SIDE_MIN);
  // How many figures of 40px and their gaps stand beside the dial.
  const cells = usePaneValue((box) => Math.floor((Math.min(168, box.h - 48) + 8) / 48));

  // No direction sensor, one that is offline, or no wind to have a direction: no
  // marker. It used to fall back to 0, a confident arrow from the north.
  const bearing = parseNumber(direction?.state);
  const from = bearing != null && reading && reading.value > 0 ? bearing : null;
  const name = reading && windName(reading.value, reading.unit);
  const gust = gustEntity && reading ? readingOf(gustEntity, env) : null;
  // The gust sensor can be of another make, with a unit of its own. The two stand side
  // by side, so they are in one unit, or each says its own.
  const converted = gust && reading && convertSpeed(gust.value, gust.unit || reading.unit, reading.unit);
  const gustUnit = converted == null ? (gust?.unit ?? '') : (reading?.unit ?? '');
  const gustText = gust && reading ? (converted == null ? gust.text : reading.format(converted)) : null;
  // A 12 column strip lists all of that, so there the line is the word for it.
  const listed = useListsFigures() && cls === 'W';
  const facts = listed
    ? ''
    : [
        from == null ? null : `from ${compassPoint(from)}`,
        gustText && `gusts ${gustText}${converted == null ? ` ${gustUnit}` : ''}`,
      ]
        .filter(Boolean)
        .join(', ');
  const line = facts ? facts.charAt(0).toUpperCase() + facts.slice(1) : (name ?? '');
  // A dial is square and the pane is not: its figures stand beside it while there
  // is a column for them. When there is not, the line that a short pane has under
  // its hero goes under the dial.
  const side = beside && (cls === 'M' || cls === 'T');
  const foot = !beside && line !== '';
  const size = useWindDialSize(foot ? 20 : 0);
  // The width of a line is worked out by letter, and a W is as wide as two of the
  // others: WSW alone was enough to be cut off.
  const roomBeside = useMicroFits(reading?.text ?? '', reading?.unit, line.replace(/W/g, 'WW'));

  if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;
  const entity = display.entity;
  const modal = open && (
    <EntityDetailModal
      entityId={speedEntityId}
      title={label}
      pill={reading ? joinUnitText(reading.text, reading.unit) : undefined}
      onClose={() => setOpen(false)}
    />
  );
  const frame = { entityId: speedEntityId, label, icon, onClick: () => setOpen(true) };
  if (!reading) {
    return (
      <>
        <BaseTile {...frame} primary={<StateWord text={stateText(entity).text} />} />
        {modal}
      </>
    );
  }

  const { unit } = reading;
  const [high, , average] = dayStats(day, reading, env.locale, false);
  const stats: Stat[] = [
    from == null ? null : { label: 'From', value: compassPoint(from), unit: `${Math.round(from)}\u00b0` },
    gustText == null ? null : { label: 'Gusts', value: gustText, unit: gustUnit },
    high ? { ...high, label: 'High, 24 h', unit } : null,
    average && (cls === 'L' || cls === 'XL') ? { ...average, label: 'Average', unit } : null,
  ].filter((s) => s != null);

  const dial = <WindDial size={size} from={from} text={reading.text} shorter={reading.shorter} unit={unit} />;
  const trend = hasTrend(points) && cls !== 'M' && (
    <TrendSlot
      points={points}
      buckets={BUCKETS}
      windowMs={DAY_MS}
      format={reading.format}
      minSpan={minSpanFor(unit, reading.value)}
    />
  );

  return (
    <>
      <BaseTile
        {...frame}
        // In a phone pane the word would cost the label half its room.
        word={name && w !== 'narrow' && line !== name ? name : undefined}
        visual={
          side && stats.length > 0 ? (
            <div className="wind-pane">
              {dial}
              <div className="wind-pane__stats">
                <Stats items={stats.slice(0, cells)} as="cells" />
              </div>
            </div>
          ) : foot ? (
            <div className="wind-foot">
              {dial}
              <ContextLine>{line}</ContextLine>
            </div>
          ) : (
            dial
          )
        }
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={unit} />}
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        micro={roomBeside ? <WindDial size={56} from={from} /> : undefined}
        flex={trend || undefined}
        attrs={
          beside && !side && stats.length > 0 ? (
            <Stats items={stats} as={cls === 'XL' ? 'rows' : 'cells'} />
          ) : undefined
        }
      />
      {modal}
    </>
  );
};
