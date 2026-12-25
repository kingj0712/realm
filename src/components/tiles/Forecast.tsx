import type { FC } from 'react';
import { mdiWaterOutline } from '@mdi/js';
import { formatWeekday } from '../../format/time';
import { useHassEnv } from '../../hass';
import { usePaneSize } from '../../layout/PaneContext';
import { stateText } from '../../format/stateText';
import { Icon } from '../Icon';
import { FEW_DAYS, forecastScale, type DayAhead } from './forecastDays';
import { useSlotSize } from './useSlotSize';
import { WeatherGlyph } from './WeatherGlyph';

const temp = (v: number) => `${Math.round(v)}\u00b0`;

// Px of one day. Mirrored by the sizes in panes/environment.css.
const COLUMN_W = 48;
const COLUMN_W_SIDE = 68; // "58° 42°" and air
const ROW_H = 28;
// Name 16, sky 30, and the two temperatures beside each other or stacked.
export const FORECAST_MIN = 62;
const STACKED_H = 86;
// With the chance of rain and a bar between the two numbers. Under 24px of bar it
// is not worth drawing.
const FULL_H = 104;
const BAR_MIN = 24;
// Bars compare days. A service that only has hours knows one day ahead, and that was a
// single column from the top of the pane to the bottom.
const DAYS_FOR_BARS = FEW_DAYS;

export const Rain: FC<{ chance: number | null }> = ({ chance }) => (
  <span className="forecast__rain">
    {chance != null && (
      <>
        <Icon path={mdiWaterOutline} size={12} />
        {chance}%
      </>
    )}
  </span>
);

// The days ahead, as many as fit. Three shapes of the same data:
//   low slot      a column per day: name, sky, high and low
//   high slot     the same column with the day's span as a bar on one scale, so
//                 the warm spell and the cold night show without reading
//   tall column   a row per day, the span lying down (T)
export const Forecast: FC<{ days: readonly DayAhead[] }> = ({ days }) => {
  const { cls, w } = usePaneSize();
  const { locale } = useHassEnv();
  const [ref, size] = useSlotSize();
  const asRows = cls === 'T';
  // An hour has one temperature, and no bar from the one to the other.
  const spans = days.some((d) => d.lo != null);
  const bars = !asRows && spans && size != null && size.h >= FULL_H + BAR_MIN && days.length >= DAYS_FOR_BARS;
  const stacked = !asRows && !bars && (size == null || size.h >= STACKED_H);
  const perDay = bars || stacked ? COLUMN_W : COLUMN_W_SIDE;
  const room = !size ? days.length : Math.floor(asRows ? size.h / ROW_H : size.w / perDay);
  const shown = days.slice(0, Math.max(1, room));
  const { lo, hi } = forecastScale(shown);
  const span = Math.max(1, hi - lo);
  const barRoom = bars ? size.h - FULL_H : 0;
  const share = (v: number) => (v - lo) / span;
  const anyRain = shown.some((d) => d.rain != null);
  const day = (d: DayAhead) => (
    <span className="forecast__day">
      {d.name ?? (d.daysAhead === 0 ? 'Today' : formatWeekday(d.key, { locale }))}
    </span>
  );

  return (
    <div
      ref={ref}
      className={`forecast forecast--${asRows ? 'rows' : bars ? 'bars' : 'plain'}${stacked ? ' is-stacked' : ''}`}
    >
      {shown.map((d) => (
        <div key={d.key} className="forecast__item" title={stateText('weather', d.condition)}>
          {day(d)}
          <WeatherGlyph condition={d.condition} night={d.night} size={asRows ? 20 : bars ? 28 : 24} />
          {(bars || (asRows && w !== 'narrow' && anyRain)) && <Rain chance={d.rain} />}
          {bars ? (
            <span className="forecast__span" style={{ paddingTop: (1 - share(d.hi)) * barRoom }}>
              <span className="forecast__hi">{temp(d.hi)}</span>
              <span
                className="forecast__bar"
                style={{ height: Math.max(3, (share(d.hi) - share(d.lo ?? d.hi)) * barRoom) }}
              />
              {d.lo != null && <span className="forecast__lo">{temp(d.lo)}</span>}
            </span>
          ) : asRows ? (
            <>
              <span className="forecast__lo">{d.lo == null ? '' : temp(d.lo)}</span>
              {w !== 'narrow' && (
                // An hour keeps the place of it, or its number would not stand at the edge.
                <span className={`forecast__track${spans ? '' : ' is-empty'}`}>
                  {spans && (
                    <span
                      className="forecast__bar"
                      style={{
                        left: `${share(d.lo ?? d.hi) * 100}%`,
                        right: `${(1 - share(d.hi)) * 100}%`,
                      }}
                    />
                  )}
                </span>
              )}
              <span className="forecast__hi">{temp(d.hi)}</span>
            </>
          ) : (
            <span className="forecast__temps">
              <span className="forecast__hi">{temp(d.hi)}</span>
              {d.lo != null && <span className="forecast__lo">{temp(d.lo)}</span>}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};
