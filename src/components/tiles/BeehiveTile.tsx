import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { PlotTile } from './PlotTile';
import { TileModal } from './TileModal';
import { ValueTile } from './ValueTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { formatDelta } from '../../format/value';
import { Pane } from '../../layout/PaneContext';
import {
  ContextLine,
  Hero,
  Stats,
  TagRow,
  TrendSlot,
  WELL_MIN,
  hasTrend,
  minSpanFor,
  readingOf,
  useListsFigures,
  useMicroFits,
  usePaneSize,
  useRoomFor,
  type Reading,
  type Stat,
  type Thresholds,
} from '../pane';
import { spanLabel } from '../pane/trend';

interface BeehiveTileProps {
  label?: string;
  icon?: ReactNode;
  weightEntityId: string;
  tempEntityId?: string;
  humidityEntityId?: string;
  // Where the brood nest should be, in the unit of the sensor. Left out it is 90
  // to 96 °F. {} checks nothing: in winter there is no brood, and a sensor
  // outside the cluster reads the weather.
  brood?: { idealMin?: number; idealMax?: number };
}

// A week. A day of a hive is its foragers going out and coming home; what the
// keeper wants to know is whether it gains.
const WINDOW_MS = 7 * DAY_MS;
const BUCKETS = 84;
// A gain over less than this is this morning's nectar.
const MIN_GAIN_MS = 2 * DAY_MS;
// The row of figures under the trend of a regular pane, and its gap.
const FIGURES_PX = 28;

// How far off the ideal it may be before somebody should go and look.
const CELSIUS = { min: 32, max: 36, slack: 3 };
const FAHRENHEIT = { min: 90, max: 96, slack: 5 };

interface Brood {
  // Neither off nor far is an emergency: a colony outlives a cold week.
  nest: 'unchecked' | 'fine' | 'off' | 'far';
  // What is wrong, for the line under the weight. Empty when nothing is.
  says: string;
  // The ideal range, for the chart.
  band?: Thresholds;
}

function broodOf(temp: Reading | null, ideal: BeehiveTileProps['brood']): Brood {
  const usual = temp?.unit === '\u00b0C' ? CELSIUS : FAHRENHEIT;
  const min = ideal ? ideal.idealMin : usual.min;
  const max = ideal ? ideal.idealMax : usual.max;
  if (!temp || (min == null && max == null)) return { nest: 'unchecked', says: '' };
  const band = { warn: { lt: min, gt: max } };
  const under = min == null ? 0 : min - temp.value;
  const over = max == null ? 0 : temp.value - max;
  const off = Math.max(under, over);
  if (off <= 0) return { nest: 'fine', says: '', band };
  const far = off > usual.slack;
  const word = under > 0 ? (far ? 'cold' : 'cool') : far ? 'hot' : 'warm';
  return { nest: far ? 'far' : 'off', says: `Brood ${word}, ${temp.text} ${temp.unit}`, band };
}

const STATUS: Record<Brood['nest'], TileStatus> = { unchecked: 'idle', fine: 'ok', off: 'idle', far: 'warn' };

// A hive on a scale: what it weighs, what it gained in a week, and whether the
// brood is warm.
export const BeehiveTile: FC<BeehiveTileProps> = ({
  label = 'Hive',
  icon,
  weightEntityId,
  tempEntityId = '',
  humidityEntityId = '',
  brood: ideal,
}) => {
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const weight = useEntityDisplay(weightEntityId);
  const temp = useEntityDisplay(tempEntityId);
  const humidity = useEntityDisplay(humidityEntityId);
  const points = useHistoryPoints(weightEntityId, BUCKETS, WINDOW_MS);
  const week = useHistorySummary(weightEntityId, WINDOW_MS);
  const warmth = useHistoryPoints(cls === 'XL' ? tempEntityId : '', BUCKETS, WINDOW_MS);
  const roomForFigures = useRoomFor(WELL_MIN + FIGURES_PX);
  const listed = useListsFigures();

  const reading = weight.missing ? null : readingOf(weight.entity, env);
  const tempReading = temp.missing ? null : readingOf(temp.entity, env, 0);
  const damp = humidity.missing ? null : readingOf(humidity.entity, env, 0);
  const brood = broodOf(tempReading, ideal);

  // Said with its stretch, because a recorder that is three days old knows three.
  const known = week ? week.to - week.from : 0;
  const delta =
    reading && week && known >= MIN_GAIN_MS
      ? formatDelta(reading.value - week.first, reading.decimals, env.locale)
      : '';
  const gain = !delta
    ? ''
    : /[1-9]/.test(delta)
      ? `${delta} ${reading!.unit} in ${spanLabel(known)}`
      : `No change in ${spanLabel(known)}`;
  const line = brood.says || gain;
  const roomBeside = useMicroFits(reading?.text ?? '', reading?.unit, line);

  // No scale, or one that answers in words.
  if (weight.missing || !reading) return <ValueTile entityId={weightEntityId} label={label} icon={icon} />;

  // Checked against the brood's own limits, or only a temperature.
  const tempName = brood.nest === 'unchecked' ? 'Temp' : 'Brood';
  const figures: Stat[] = [];
  // When the line is about the brood, the gain takes its place down here.
  if (brood.says && delta)
    figures.push({ label: `Gain, ${spanLabel(known)}`, value: delta, unit: reading.unit });
  else if (tempReading) figures.push({ label: tempName, value: tempReading.text, unit: tempReading.unit });
  if (damp) figures.push({ label: 'Humidity', value: damp.text, unit: damp.unit });
  if (week && known >= MIN_GAIN_MS && listed && (figures.length === 0 || cls === 'XL' || cls === 'W')) {
    figures.push({ label: 'High', value: reading.format(week.hi), unit: reading.unit });
    figures.push({ label: 'Low', value: reading.format(week.lo), unit: reading.unit });
  }

  // The same in one line, for a phone half pane.
  const inWords = [
    brood.says ? gain : tempReading && `${tempName} ${tempReading.text} ${tempReading.unit}`,
    damp && `humidity ${damp.text}${damp.unit}`,
  ]
    .filter(Boolean)
    .join(', ');

  const trend = hasTrend(points) && {
    points,
    buckets: BUCKETS,
    windowMs: WINDOW_MS,
    format: reading.format,
    minSpan: minSpanFor(reading.unit, reading.value),
  };
  const split = cls === 'XL' && trend && tempReading && hasTrend(warmth);
  const inFlex = cls === 'M' && trend && roomForFigures && figures.length > 0;

  return (
    <>
      <BaseTile
        entityId={weightEntityId}
        label={label}
        icon={icon}
        status={STATUS[brood.nest]}
        advisory={brood.nest === 'off'}
        // A short pane has room for the scale. The nest is the other thing a
        // keeper looks for, so it goes in the header.
        meta={
          (cls === 'S' || (cls === 'W' && !listed)) && tempReading && !brood.says
            ? `${tempName} ${tempReading.text} ${tempReading.unit}`
            : undefined
        }
        onClick={() => setOpen(true)}
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        micro={trend && roomBeside ? <TrendSlot {...trend} micro /> : undefined}
        flex={
          split ? (
            <div className="pane-split">
              <Recorder name="Weight">
                <TrendSlot {...trend} />
              </Recorder>
              <Recorder name={tempName}>
                <TrendSlot
                  points={warmth}
                  buckets={BUCKETS}
                  windowMs={WINDOW_MS}
                  format={tempReading.format}
                  formatLimit={tempReading.formatLimit}
                  thresholds={brood.band}
                  minSpan={minSpanFor(tempReading.unit, tempReading.value)}
                />
              </Recorder>
            </div>
          ) : trend ? (
            <>
              <TrendSlot {...trend} />
              {inFlex &&
                (w === 'narrow' ? (
                  <div className="hive-line">
                    <ContextLine>{inWords}</ContextLine>
                  </div>
                ) : (
                  <div className="hive-figures">
                    {figures.map((s) => (
                      <TagRow key={s.label} {...s} />
                    ))}
                  </div>
                ))}
            </>
          ) : undefined
        }
        attrs={figures.length > 0 ? <Stats items={figures} /> : undefined}
      />
      {open && (
        <TileModal
          title={label}
          subtitle={weightEntityId}
          pill={gain || undefined}
          onClose={() => setOpen(false)}
          size="lg"
        >
          <div className="entity-detail">
            {[
              { id: weightEntityId, name: 'Weight', on: true },
              { id: tempEntityId, name: 'Temperature', on: tempReading != null },
              { id: humidityEntityId, name: 'Humidity', on: damp != null },
            ]
              .filter((s) => s.on)
              .map((s) => (
                <Pane key={s.id} className="entity-detail__chart" nominalHeight={240}>
                  <PlotTile entityId={s.id} label={s.name} points={96} timeRange="24h" />
                </Pane>
              ))}
          </div>
        </TileModal>
      )}
    </>
  );
};

// A trend with its name over it, for a pane that has two.
const Recorder: FC<{ name: string; children: ReactNode }> = ({ name, children }) => (
  <div>
    <span className="recorder__name">{name}</span>
    {children}
  </div>
);
