import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { stateText } from '../../format/stateText';
import { formatDate, formatWeekday } from '../../format/time';
import { NNBSP, formatNumber, joinUnitText, parseNumber, resolveDecimals } from '../../format/value';
import type { HassEntity } from '../../types';
import {
  ContextLine,
  Hero,
  StateWord,
  Stats,
  attrText,
  useListsFigures,
  useMinute,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  type Stat,
} from '../pane';
import { capsWidth, heroRoom, lineWidth, numeralWidth } from '../pane/fit';
import { compassPoint } from './windMath';
import { FORECAST_MIN, Forecast } from './Forecast';
import { readForecast, type ForecastDay } from './forecastDays';
import { fitLine } from '../pane/fitLine';
import { HeroNote, useNoteFits } from './HeroNote';
import { WeatherGlyph } from './WeatherGlyph';

interface WeatherTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

// The secondary figures, the most asked for first. The units always come from
// the entity: guessing mph for a metric install, or calling an inHg reading psi,
// is worse than showing no unit.
function weatherStats(entity: HassEntity, format: (id: string, v: number, unit?: string) => string): Stat[] {
  const { attributes } = entity;
  const stats: Stat[] = [];
  const add = (label: string, name: string, unit: string | undefined) => {
    const value = parseNumber(attributes[name]);
    if (value != null) stats.push({ label, value: format(name, value, unit), unit });
  };
  const windUnit = attrText(entity, 'wind_speed_unit');
  const bearing = parseNumber(attributes.wind_bearing);
  add('Humidity', 'humidity', '%');
  add(
    'Wind',
    'wind_speed',
    [windUnit, bearing == null ? null : compassPoint(bearing)].filter(Boolean).join(' '),
  );
  add('Pressure', 'pressure', attrText(entity, 'pressure_unit'));
  add('Dew point', 'dew_point', attrText(entity, 'temperature_unit') ?? '\u00b0');
  add('UV index', 'uv_index', undefined);
  add('Visibility', 'visibility', attrText(entity, 'visibility_unit'));
  return stats;
}

export const WeatherTile: FC<WeatherTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  // Only to know whether a partly cloudy sky has the sun or the moon in it.
  const night = useEntity('sun.sun')?.state === 'below_horizon';
  const [open, setOpen] = useState(false);
  const now = useMinute() - MINUTE_MS;
  const listed = useListsFigures();
  const roomForDays = useRoomFor(FORECAST_MIN);

  const entity = display.missing ? null : display.entity;
  const temp = parseNumber(entity?.attributes.temperature);
  const tempUnit = (entity && attrText(entity, 'temperature_unit')) ?? '\u00b0F';
  const text = temp == null ? '--' : formatNumber(temp, 0, locale);
  const condition = entity ? stateText('weather', entity.state) : '';
  const days = readForecast(entity?.attributes.forecast, now, locale);
  // Today's own high and low are the line under the number, so the columns start
  // with tomorrow.
  const today = days.find((d) => d.daysAhead === 0);
  const ahead = days.filter((d) => d.daysAhead > 0);
  const split = ahead.length > 0;
  const named = useNoteFits((h) => numeralWidth(text.length, tempUnit, h, h), condition, split);

  const decimals = (name: string, value: number, unit?: string) =>
    formatNumber(
      value,
      name === 'wind_speed' || name === 'uv_index' || name === 'dew_point'
        ? 0
        : resolveDecimals({ key: `${entityId}|${name}`, unit, reference: value }),
      locale,
    );
  const stats = entity ? weatherStats(entity, decimals) : [];
  const figures = listed || (cls === 'M' && !(split && roomForDays));
  const inWords = (what: string) => {
    const stat = stats.find((s) => s.label === what);
    // A whole space before the unit, as in the line under a number.
    return (
      stat && `${what.toLowerCase()} ${joinUnitText(String(stat.value), stat.unit).replace(NNBSP, '\u00a0')}`
    );
  };
  // Under the number is what belongs to the number. Four readings in one 12px line were
  // a paragraph, so the wind and the humidity went up into the header, where a climate
  // pane has them too, and a short pane leaves them to its details.
  const pieces = [
    named ? null : condition,
    today && `H ${Math.round(today.hi)}${today.lo == null ? '' : ` L ${Math.round(today.lo)}`}`,
  ].filter((p): p is string => Boolean(p));
  const name = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  const extra = [inWords('Wind'), inWords('Humidity')].filter((p): p is string => Boolean(p));
  // Behind the icon and the name of the pane.
  const more = usePaneValue((box) => {
    const room = box.w - 24 - 22 - capsWidth(name) - 12;
    const said = cls === 'S' || figures ? '' : fitLine(extra, room);
    return lineWidth(said) <= room ? said : '';
  });
  const line = usePaneValue((box) => fitLine(pieces, heroRoom(box, { graphic: false, micro: false, split })));

  if (display.missing || !entity) return <MissingTile label={name} icon={icon} state={display.missing!} />;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={name}
        icon={icon}
        meta={more ? upper(more) : undefined}
        onClick={() => setOpen(true)}
        primary={
          temp == null ? (
            <StateWord text={condition} active />
          ) : (
            <>
              <Hero value={text} unit={tempUnit} />
              <HeroNote
                icon={(size) => <WeatherGlyph condition={entity.state} night={night} size={size} />}
                text={named ? condition : undefined}
              />
            </>
          )
        }
        context={line ? <ContextLine>{upper(line)}</ContextLine> : undefined}
        flex={split && roomForDays ? <Forecast days={ahead} /> : undefined}
        // Three at T: a second row of figures would cost two days of forecast.
        attrs={
          stats.length > 0 ? (
            <Stats
              items={cls === 'T' && split ? stats.slice(0, 3) : stats}
              as={cls === 'XL' && split ? 'rows' : undefined}
            />
          ) : undefined
        }
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={name} pill={condition} onClose={() => setOpen(false)}>
          <WeatherDetail
            entity={entity}
            text={text}
            unit={tempUnit}
            night={night}
            stats={stats}
            days={days}
          />
        </EntityDetailModal>
      )}
    </>
  );
};

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

interface WeatherDetailProps {
  entity: HassEntity;
  text: string;
  unit: string;
  night: boolean;
  stats: readonly Stat[];
  days: readonly ForecastDay[];
}

const WeatherDetail: FC<WeatherDetailProps> = ({ entity, text, unit, night, stats, days }) => {
  const { locale } = useHassEnv();
  return (
    <div className="weather-detail">
      <div className="weather-detail__now">
        <span className="hero hero--tall">
          <span className="hero__num">{text}</span>
          <span className="unit unit--deg">{unit}</span>
        </span>
        <WeatherGlyph condition={entity.state} night={night} size={56} />
        <span className="weather-detail__cond">{stateText('weather', entity.state)}</span>
      </div>
      <Stats items={stats} as="cells" />
      {days.length > 0 && (
        <div className="weather-detail__days">
          {days.map((d) => (
            <div key={d.key} className="weather-detail__day">
              <span className="weather-detail__dow">{formatWeekday(d.key, { locale })}</span>
              <span className="weather-detail__date">{formatDate(d.key, { locale })}</span>
              <WeatherGlyph condition={d.condition} size={28} />
              <span className="weather-detail__sky">{stateText('weather', d.condition)}</span>
              <span className="weather-detail__temps">
                <b>
                  {Math.round(d.hi)}
                  {'\u00b0'}
                </b>{' '}
                {d.lo == null ? '' : `${Math.round(d.lo)}\u00b0`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
