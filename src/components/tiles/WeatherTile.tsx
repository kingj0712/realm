import { useState, type FC, type ReactNode } from 'react';
import {
  mdiAlertCircleOutline,
  mdiWeatherCloudy,
  mdiWeatherFog,
  mdiWeatherHail,
  mdiWeatherLightning,
  mdiWeatherNight,
  mdiWeatherPartlyCloudy,
  mdiWeatherPouring,
  mdiWeatherSnowy,
  mdiWeatherSunny,
  mdiWeatherWindy,
} from '@mdi/js';
import { BaseTile } from './BaseTile';
import { useEntity } from '../../hass';
import { Icon } from '../Icon';
import { EntityDetailModal } from '../EntityDetailModal';
import { stateText } from '../../format/stateText';

interface ForecastEntry {
  datetime: string;
  condition: string;
  temperature: number;
  templow: number;
}

interface WeatherTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const CONDITION_ICON: Record<string, string> = {
  sunny: mdiWeatherSunny,
  clear: mdiWeatherSunny,
  // A clear night is a moon, not a sun.
  'clear-night': mdiWeatherNight,
  partlycloudy: mdiWeatherPartlyCloudy,
  cloudy: mdiWeatherCloudy,
  hail: mdiWeatherHail,
  // HA's catch-all for severe or unusual weather. A plain cloud undersold it.
  exceptional: mdiAlertCircleOutline,
  rainy: mdiWeatherPouring,
  pouring: mdiWeatherPouring,
  snowy: mdiWeatherSnowy,
  'snowy-rainy': mdiWeatherSnowy,
  windy: mdiWeatherWindy,
  'windy-variant': mdiWeatherWindy,
  fog: mdiWeatherFog,
  lightning: mdiWeatherLightning,
  'lightning-rainy': mdiWeatherLightning,
};

function dayLabel(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  } catch {
    return '---';
  }
}

function dateLabel(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  } catch {
    return '';
  }
}

// Natural-case words ("Partly cloudy"). Where the design wants capitals the
// CSS class does it (the pill, .weather-detail__current-cond and so on).
function conditionLabel(condition: string): string {
  return stateText('weather', condition);
}

// "8 mph", or just "8" when the entity does not say what it measures in.
// The unit always comes from the entity: guessing mph for a metric install,
// or calling an inHg reading PSI, is worse than showing no unit.
function withUnit(value: string | number, unit: string | undefined): string {
  return unit ? `${value} ${unit}` : String(value);
}

export const WeatherTile: FC<WeatherTileProps> = ({ entityId, label, icon }) => {
  const entity = useEntity(entityId);
  const [open, setOpen] = useState(false);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;

  if (!entity) {
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div className="weather-tile">n/a</div>
      </BaseTile>
    );
  }

  const condition = entity.state;
  const temp = entity.attributes.temperature as number | undefined;
  const tempUnit = (entity.attributes.temperature_unit as string | undefined) ?? '°F';
  const humidity = entity.attributes.humidity as number | undefined;
  const wind = entity.attributes.wind_speed as number | undefined;
  const windUnit = entity.attributes.wind_speed_unit as string | undefined;
  const windBearing = entity.attributes.wind_bearing as number | undefined;
  const pressure = entity.attributes.pressure as number | undefined;
  const pressureUnit = entity.attributes.pressure_unit as string | undefined;
  const visibility = entity.attributes.visibility as number | undefined;
  const visibilityUnit = entity.attributes.visibility_unit as string | undefined;
  const dewPoint = entity.attributes.dew_point as number | undefined;
  const uv = entity.attributes.uv_index as number | undefined;
  const forecast = (entity.attributes.forecast as ForecastEntry[] | undefined) ?? [];

  const condIcon = CONDITION_ICON[condition] ?? mdiWeatherCloudy;
  const condText = conditionLabel(condition);

  return (
    <>
      <BaseTile label={friendly} icon={icon} pill={condText} onClick={() => setOpen(true)}>
        <div className="weather-tile">
          <div className="weather-tile__hero">
            <span className="weather-tile__hero-icon">
              <Icon path={condIcon} size={56} />
            </span>
            <div className="weather-tile__hero-temp">
              <span className="weather-tile__hero-num">{temp != null ? Math.round(temp) : 'n/a'}</span>
              <span className="weather-tile__hero-unit">{tempUnit}</span>
            </div>
          </div>
          <div className="weather-tile__stats">
            {humidity != null && (
              <span className="weather-tile__stat">
                <span className="weather-tile__stat-label">HUM</span>
                <span className="weather-tile__stat-value">{humidity}%</span>
              </span>
            )}
            {wind != null && (
              <span className="weather-tile__stat">
                <span className="weather-tile__stat-label">Wind</span>
                <span className="weather-tile__stat-value">{withUnit(wind, windUnit)}</span>
              </span>
            )}
            {pressure != null && (
              <span className="weather-tile__stat">
                <span className="weather-tile__stat-label">Pressure</span>
                <span className="weather-tile__stat-value">
                  {withUnit(pressure.toFixed(1), pressureUnit)}
                </span>
              </span>
            )}
          </div>
          {forecast.length > 0 && (
            <div className="weather-tile__forecast">
              {forecast.slice(0, 3).map((f) => {
                const fIcon = CONDITION_ICON[f.condition] ?? mdiWeatherCloudy;
                return (
                  <div key={f.datetime} className="weather-tile__forecast-day">
                    <span className="weather-tile__forecast-label">{dayLabel(f.datetime)}</span>
                    <span className="weather-tile__forecast-icon">
                      <Icon path={fIcon} size={22} />
                    </span>
                    <span className="weather-tile__forecast-temps">
                      <span className="weather-tile__forecast-hi">{Math.round(f.temperature)}°</span>
                      <span className="weather-tile__forecast-lo">{Math.round(f.templow)}°</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          // The modal pill has no CSS uppercase (other tiles put values with
          // units in it), so this one spot still capitalizes in code.
          pill={condText.toUpperCase()}
          onClose={() => setOpen(false)}
        >
          <div className="weather-detail">
            <div className="weather-detail__current">
              <span className="weather-detail__current-icon">
                <Icon path={condIcon} size={120} />
              </span>
              <div className="weather-detail__current-block">
                <div className="weather-detail__current-temp">
                  {temp != null ? Math.round(temp) : 'n/a'}
                  <span className="weather-detail__current-unit">{tempUnit}</span>
                </div>
                <div className="weather-detail__current-cond">{condText}</div>
              </div>
            </div>
            <div className="weather-detail__metrics">
              {humidity != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">HUMIDITY</div>
                  <div className="weather-detail__metric-value">{humidity}%</div>
                </div>
              )}
              {wind != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">WIND</div>
                  <div className="weather-detail__metric-value">
                    {withUnit(wind, windUnit)}
                    {windBearing != null ? ` @ ${Math.round(windBearing)}°` : ''}
                  </div>
                </div>
              )}
              {pressure != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">PRESSURE</div>
                  <div className="weather-detail__metric-value">
                    {withUnit(pressure.toFixed(2), pressureUnit)}
                  </div>
                </div>
              )}
              {visibility != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">VISIBILITY</div>
                  <div className="weather-detail__metric-value">{withUnit(visibility, visibilityUnit)}</div>
                </div>
              )}
              {dewPoint != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">DEW POINT</div>
                  <div className="weather-detail__metric-value">{Math.round(dewPoint)}°</div>
                </div>
              )}
              {uv != null && (
                <div className="weather-detail__metric">
                  <div className="weather-detail__metric-label">UV INDEX</div>
                  <div className="weather-detail__metric-value">{uv}</div>
                </div>
              )}
            </div>
            {forecast.length > 0 && (
              <div className="weather-detail__forecast">
                <div className="weather-detail__forecast-title">EXTENDED FORECAST</div>
                <div className="weather-detail__forecast-grid">
                  {forecast.map((f) => {
                    const fIcon = CONDITION_ICON[f.condition] ?? mdiWeatherCloudy;
                    return (
                      <div key={f.datetime} className="weather-detail__forecast-day">
                        <div className="weather-detail__forecast-dow">{dayLabel(f.datetime)}</div>
                        <div className="weather-detail__forecast-date">{dateLabel(f.datetime)}</div>
                        <div className="weather-detail__forecast-icon">
                          <Icon path={fIcon} size={32} />
                        </div>
                        <div className="weather-detail__forecast-cond">{conditionLabel(f.condition)}</div>
                        <div className="weather-detail__forecast-temps">
                          <span className="weather-detail__forecast-hi">{Math.round(f.temperature)}°</span>
                          <span className="weather-detail__forecast-lo">{Math.round(f.templow)}°</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </EntityDetailModal>
      )}
    </>
  );
};
