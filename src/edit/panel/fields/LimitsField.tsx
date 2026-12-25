import { useRef, type FC } from 'react';
import { mdiAlert, mdiAlertBox } from '@mdi/js';
import { Icon } from '../../../components/Icon';
import { Unit } from '../../../components/pane';
import { readingOf } from '../../../components/pane/reading';
import { parseCapacity, percentFactor } from '../../../components/tiles/capacity';
import { useEntity, useHassEnv } from '../../../hass';
import type { House, Thing } from '../../../house';
import { scaleOf, type Props } from '../../looks';
import {
  marksOf,
  normalBand,
  oddity,
  placeOn,
  rulerFor,
  verdict,
  withMark,
  withRoom,
  type Mark,
  type Moved,
} from '../limits';
import { NumberField } from './NumberField';

interface LimitsFieldProps {
  props: Props;
  kind: 'both' | 'low';
  // It has a lowest and a highest of its own.
  hasScale?: boolean;
  // Of a tank: how much a full one holds, in words, and '' when nobody has said it.
  capacity?: string;
  thing?: Thing;
  house: House;
  onChange: (props: Props) => void;
}

const num = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined);

// Warn and alarm, below and above, under a ruler with the number of now on it: 18 says
// nothing by itself, and next to 14.2 it does.
//
// Notes to self: no amber and no red in here. Those are for a house in which something is
// wrong; the two marks are told apart by their shape, as everywhere.
export const LimitsField: FC<LimitsFieldProps> = ({
  props,
  kind,
  hasScale = false,
  capacity,
  thing,
  house,
  onChange,
}) => {
  const entity = useEntity(thing?.id ?? '');
  const env = useHassEnv();
  const reading = entity ? readingOf(entity, env, num(props.precision)) : null;
  // The pane of a tank turns gallons into percent, and the limits are about that.
  const full = capacity === undefined ? null : parseCapacity(capacity, entity?.attributes.capacity_gal);
  const factor = capacity === undefined || !reading ? 1 : percentFactor(reading.unit, full);
  const isPercent = kind === 'low' && factor !== null;
  const now = !reading
    ? null
    : factor === null || factor === 1
      ? { value: reading.value, text: reading.text, unit: reading.unit }
      : { value: reading.value * factor, text: String(Math.round(reading.value * factor)), unit: '%' };
  const marks = marksOf(props, kind, isPercent);
  const usual = thing ? scaleOf(thing, house) : { min: 0, max: 100 };
  const own = { min: num(props.min) ?? usual.min, max: num(props.max) ?? usual.max };
  const ruler = rulerFor(
    isPercent ? { min: 0, max: 100 } : own,
    marks,
    now?.value ?? null,
    hasScale || isPercent,
  );
  const band = normalBand(ruler, marks);
  const isInclusive =
    kind === 'low' || (props.thresholds as { inclusive?: boolean } | undefined)?.inclusive === true;
  const odd = oddity(marks);
  // The end of the scale that a limit typed in here has pushed out.
  const moved = useRef<Moved | null>(null);
  const unit = now?.unit || (isPercent ? '%' : thing?.unit);
  const at = now ? placeOn(ruler, now.value) : null;

  const field = (mark: Mark, label: string) => (
    <NumberField
      key={mark}
      label={label}
      value={marks[mark]}
      empty="None"
      onChange={(value) => {
        const next = withMark(props, kind, mark, value);
        if (!hasScale || kind === 'low') return onChange(next);
        const room = withRoom(props, next, usual, { unit, moved: moved.current });
        moved.current = room.moved;
        onChange(room.props);
      }}
    />
  );
  const row = (name: 'warn' | 'alarm', words: string) => (
    <div className="limits__row" role="group" aria-label={words}>
      <span className="limits__what">
        <Icon path={name === 'warn' ? mdiAlert : mdiAlertBox} size={16} />
        {words}
      </span>
      {field(`${name}Below`, `${words} below`)}
      {kind === 'both' && field(`${name}Above`, `${words} above`)}
    </div>
  );
  return (
    <div className={`limits limits--${kind}`}>
      <div className="ruler">
        {now && at !== null && (
          <span className={`ruler__now${at > 70 ? ' ruler__now--left' : ''}`} style={{ left: `${at}%` }}>
            <span className="ruler__value">
              {now.text}
              <Unit>{unit}</Unit>
            </span>
            <span className="ruler__says">{verdict(now.value, marks, isInclusive)}</span>
          </span>
        )}
        <div className="ruler__track">
          {band && (
            <span
              className="ruler__band"
              style={{ left: `${band.from}%`, width: `${band.to - band.from}%` }}
            />
          )}
          {Object.entries(marks).map(([mark, value]) => (
            <span
              key={mark}
              className={`ruler__mark${mark.startsWith('alarm') ? ' ruler__mark--alarm' : ''}`}
              style={{ left: `${placeOn(ruler, value)}%` }}
            />
          ))}
          {at !== null && <span className="ruler__pointer" style={{ left: `${at}%` }} />}
        </div>
        <div className="ruler__ends">
          {hasScale ? (
            <>
              <NumberField
                label="Lowest on the scale"
                value={num(props.min)}
                empty={String(usual.min)}
                onChange={(min) => onChange({ ...props, min })}
              />
              <NumberField
                label="Highest on the scale"
                value={num(props.max)}
                empty={String(usual.max)}
                onChange={(max) => onChange({ ...props, max })}
              />
            </>
          ) : (
            <>
              <span>{format(ruler.min)}</span>
              <span>{format(ruler.max)}</span>
            </>
          )}
        </div>
      </div>
      <div className="limits__fields">
        <div className="limits__heads" aria-hidden>
          <span />
          <span>Below</span>
          {kind === 'both' && <span>Above</span>}
        </div>
        {row('warn', 'Warn')}
        {row('alarm', 'Alarm')}
      </div>
      {odd && <p className="field__note">{odd}</p>}
      {factor === null && (
        <p className="field__note">
          {`These are ${unit}. Once you say under More how much a full one holds, they are percent.`}
        </p>
      )}
    </div>
  );
};

const format = (value: number): string => String(Math.round(value * 10) / 10);
