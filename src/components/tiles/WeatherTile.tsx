import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  MINUTE_MS,
  useEntity,
  useEntityDisplay,
  useForecast,
  useHassEnv,
  useHourlyForecast,
  type ForecastDay,
} from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { stateText } from '../../format/stateText';
import { notAvailable } from '../../format/missing';
import { capital } from '../../format/text';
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
import { ROW_PX, capsWidth, heroRoom, lineWidth, numeralWidth } from '../pane/fit';
import { compassPoint } from './windMath';
import { FORECAST_MIN, Forecast, Rain } from './Forecast';
import { FEW_DAYS, hoursAhead, isAhead } from './forecastDays';
import { HourlyChart } from './HourlyChart';
import { fitLine } from '../pane/fitLine';
import { HeroNote, useNoteFits } from './HeroNote';
import { MARK_GAP, NOTE_ICON } from './heroNoteFit';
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
  const { cls, h, w } = usePaneSize();
  // Only to know whether a partly cloudy sky has the sun or the moon in it.
  const sun = useEntity('sun.sun');
  const night = sun?.state === 'below_horizon';
  const [open, setOpen] = useState(false);
  const now = useMinute() - MINUTE_MS;
  const listed = useListsFigures();
  const roomForDays = useRoomFor(FORECAST_MIN);
  const roomForRows = useRoomFor(2 * ROW_PX);

  const entity = display.missing ? null : display.entity;
  const temp = parseNumber(entity?.attributes.temperature);
  const tempUnit = (entity && attrText(entity, 'temperature_unit')) ?? '\u00b0';
  const text = temp == null ? '--' : formatNumber(temp, 0, locale);
  const condition = entity ? stateText('weather', entity.state) : '';
  const forecast = useForecast(entityId, now);
  const days = forecast.data ?? NO_DAYS;
  // Today's own high and low are the line under the number, so the columns start
  // with tomorrow.
  const today = days.find((d) => d.daysAhead === 0);
  const whole = days.filter(isAhead);
  // A service that only has hours knows a day or two. Then the columns have the hours.
  const few = forecast.phase === 'ready' && whole.length < FEW_DAYS;
  const hourly = useHourlyForecast(few ? entityId : '', now);
  const byHour = few && hourly.data ? hoursAhead(hourly.data, now, sunTimes(sun), locale) : [];
  const ahead = byHour.length > whole.length ? byHour : whole;
  // Home Assistant has the forecast a moment after the rest. Its place is kept, and the
  // one for today's line, or everything on the pane moves when it comes.
  const coming =
    forecast.phase === 'waiting' || forecast.phase === 'error' || (few && hourly.phase === 'waiting');
  const split = ahead.length > 0 || coming;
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
  const range =
    today &&
    [
      today.hi == null ? null : `H ${Math.round(today.hi)}`,
      today.lo == null ? null : `L ${Math.round(today.lo)}`,
    ]
      .filter(Boolean)
      .join(' ');
  // Whether to take a coat is what most people look for, and today is not in the columns.
  // The word for the sky goes first when there is no room, the picture has it.
  const rain = today && rainText(today);
  const sky = named ? null : condition;
  const pieces = (rain ? [rain, range, sky] : [sky, range]).filter((p): p is string => Boolean(p));
  const name = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  const extra = [inWords('Wind'), inWords('Humidity')].filter((p): p is string => Boolean(p));
  // Behind the icon and the name of the pane. Half a phone shows none (pane.css).
  const inHeader = usePaneValue((box) => {
    const room = box.w - 24 - 22 - capsWidth(name) - 12;
    const said = fitLine(extra, room);
    return w !== 'narrow' && lineWidth(said) <= room ? said : '';
  });
  // One row of them under the number is a leftover, when the header has room for two.
  const figures = listed || (cls === 'M' && !(split && roomForDays) && (roomForRows || inHeader === ''));
  const more = cls === 'S' || figures ? '' : inHeader;
  const line = usePaneValue((box) => fitLine(pieces, heroRoom(box, { graphic: false, micro: false, split })));

  if (display.missing || !entity) return <MissingTile label={name} icon={icon} state={display.missing!} />;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={name}
        icon={icon}
        meta={more ? capital(more) : undefined}
        onClick={() => setOpen(true)}
        primary={
          temp == null ? (
            <StateWord text={condition} active />
          ) : (
            <>
              {/* A step smaller for -24 on a phone, where the sky beside it cut the 4 in half. */}
              <Hero value={text} unit={tempUnit} lead={MARK_GAP + NOTE_ICON[h]} />
              <HeroNote
                icon={(size) => <WeatherGlyph condition={entity.state} night={night} size={size} />}
                text={named ? condition : undefined}
              />
            </>
          )
        }
        context={line || coming ? <ContextLine>{line ? capital(line) : '\u00a0'}</ContextLine> : undefined}
        flex={
          !split || !roomForDays ? undefined : ahead.length > 0 && !(few && hourly.phase === 'waiting') ? (
            <Forecast days={ahead} />
          ) : (
            <div className="forecast">
              {forecast.phase === 'error' && <span className="slot-note">{notAvailable('Forecast')}</span>}
            </div>
          )
        }
        // Three at T: a second row of figures would cost two days of forecast.
        attrs={
          stats.length > 0 && (figures || cls !== 'M') ? (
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
            failed={forecast.phase === 'error'}
            now={now}
          />
        </EntityDetailModal>
      )}
    </>
  );
};

const NO_DAYS: readonly ForecastDay[] = [];

function sunTimes(sun: HassEntity | null): { rises: number; sets: number } | null {
  const at = (name: string) => Date.parse(String(sun?.attributes[name] ?? ''));
  const [rises, sets] = [at('next_rising'), at('next_setting')];
  return Number.isFinite(rises) && Number.isFinite(sets) ? { rises, sets } : null;
}

// "Rain 80%", or nothing for a day on which nobody would take an umbrella.
const RAIN_FROM = 30;
const FALLS: Record<string, string> = { snowy: 'Snow', 'snowy-rainy': 'Sleet', hail: 'Hail' };
const rainText = ({ rain, condition }: ForecastDay): string =>
  rain != null && rain >= RAIN_FROM ? `${FALLS[condition] ?? 'Rain'} ${Math.round(rain)}%` : '';

interface WeatherDetailProps {
  entity: HassEntity;
  text: string;
  unit: string;
  night: boolean;
  stats: readonly Stat[];
  days: readonly ForecastDay[];
  // There is a forecast and it is not to be had.
  failed: boolean;
  now: number;
}

const WeatherDetail: FC<WeatherDetailProps> = ({ entity, text, unit, night, stats, days, failed, now }) => {
  const { locale } = useHassEnv();
  // Asked for when somebody looks, not by every pane of the page.
  const hours = useHourlyForecast(entity.entity_id, now);
  const anyRain = days.some((d) => d.rain != null);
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
      {hours.data && <HourlyChart hours={hours.data} unit={unit} now={now} />}
      {hours.phase === 'waiting' && <div className="hourly hourly--waiting" />}
      {/* Said once, also when neither of the two is to be had. */}
      {(failed || hours.phase === 'error') && (
        <span className="slot-note">{notAvailable(failed ? 'Forecast' : 'Hourly forecast')}</span>
      )}
      {days.length > 0 && (
        <div className="weather-detail__days">
          {days.map((d) => (
            <div key={d.key} className="weather-detail__day">
              <span className="weather-detail__dow">{formatWeekday(d.key, { locale })}</span>
              <span className="weather-detail__date">{formatDate(d.key, { locale, year: false })}</span>
              <WeatherGlyph condition={d.condition} size={28} />
              <span className="weather-detail__sky">{stateText('weather', d.condition)}</span>
              <span className="weather-detail__temps">
                {d.hi != null && <b>{`${Math.round(d.hi)}\u00b0`}</b>}{' '}
                {d.lo != null && `${Math.round(d.lo)}\u00b0`}
              </span>
              {anyRain && <Rain chance={d.rain} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
