import type { FC } from 'react';
import { useHassEnv, type HourOfDay } from '../../hass';
import { formatClock } from '../../format/time';
import { joinUnitText } from '../../format/value';
import { hourText } from './plotAxis';
import type { DayFormats } from './dailyValues';

interface HourBarsProps {
  // From useHistoryHours. Nothing is drawn while it is empty.
  hours: readonly HourOfDay[];
  formats: DayFormats;
  unit: string;
}

// The name of every sixth hour. Eight of them ran into each other on a phone.
const NAMED = 6;

// Today by the hour: a bar for what was counted, and a line across its place for what is
// usual in that hour. An hour that is still to come has only the line.
export const HourBars: FC<HourBarsProps> = ({ hours, formats, unit }) => {
  const { locale } = useHassEnv();
  const values = hours.flatMap((h) => (h.value == null ? [] : [h.value]));
  if (values.length === 0) return null;
  const all = [...values, ...hours.flatMap((h) => (h.usual == null ? [] : [h.usual]))];
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all) || 1;
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  const best = Math.max(...values);
  const peak = best > 0 ? hours.findIndex((h) => h.value === best) : -1;
  // The one that is still filling.
  const last = hours.reduce((found, h, i) => (h.value == null ? found : i), -1);
  // The hours are those of the house, whoever looks from where.
  const house = locale && { ...locale, time_zone: 'server' as const };
  const hasUsual = hours.some((h) => h.usual != null);
  const say = (v: number) => joinUnitText(formats.exact(v), unit);
  return (
    <div className="hour-bars">
      <div className="hour-bars__title">
        <span>Today by the hour</span>
        {hasUsual && (
          <span className="hour-bars__key">
            <i className="hour-bars__usual" aria-hidden /> Usually
          </span>
        )}
      </div>
      <div className="day-bars day-bars--well">
        <div className="day-bars__plot">
          <div className="day-bars__cols">
            {hours.map(({ from, value, usual }, i) => {
              const said = [value != null && say(value), usual != null && `usually ${say(usual)}`];
              return (
                <div
                  key={`${from} ${i}`}
                  className="day-bars__col"
                  title={`${formatClock(from, { locale: house })}: ${said.filter(Boolean).join(', ') || 'no data'}`}
                >
                  {value != null && (
                    <span
                      className={`day-bars__bar${i === last ? ' is-today' : ''}${value < 0 ? ' is-under' : ''}`}
                      style={{
                        bottom: `${at(Math.min(0, value))}%`,
                        height: `${at(Math.abs(value)) - at(0)}%`,
                      }}
                    >
                      {i === peak && <b className="day-bars__num">{formats.figure(value)}</b>}
                    </span>
                  )}
                  {usual != null && <i className="hour-bars__usual" style={{ bottom: `${at(usual)}%` }} />}
                </div>
              );
            })}
          </div>
        </div>
        <div className="day-bars__axis" aria-hidden>
          {hours.map(({ from }, i) => (
            <span key={`${from} ${i}`}>
              {i % NAMED === 0 && <i className="is-hour">{hourText(from, house)}</i>}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
