import { useMemo } from 'react';
import type { HassEntity } from '../../types';
import type { FormatLocale } from '../../format/locale';
import { useEntity } from '../useEntity';
import { useHassEnv } from '../useHassEnv';
import {
  hasForecast,
  readEntries,
  readForecast,
  toDays,
  toHours,
  typeForDays,
  typeOf,
  type ForecastDay,
  type ForecastEntry,
  type ForecastHour,
  type ForecastType,
} from './forecast';
import type { EntitySource, LiveQuery, LiveView } from './shared';
import { useLive } from './useLive';

// Where a sample has its hours. A real entity has neither of the two in its attributes,
// except for the `forecast` of an old template weather.
const ATTRIBUTE: Record<ForecastType, string> = {
  daily: 'forecast',
  twice_daily: 'forecast',
  hourly: 'forecast_hourly',
};

const fromAttribute = (name: string): EntitySource<ForecastEntry[]> => ({
  kind: 'entity',
  read: ([entity]) => readEntries(entity?.attributes[name]),
});

// Notes to self:
// - The unit is part of the question. Somebody who sets a weather entity from °C to °F
//   sees it at once in its state, but Home Assistant sends the forecast again only when
//   there is a new one, and until then the pane had 71 degrees now and 15 tomorrow.
//   A new unit is a new subscription, and that has an answer straight away.
// - Without `type` nothing is asked: the entity has no forecast of its own, or is offline.
function forecastQuery(
  entityId: string,
  type: ForecastType | null,
  unit: unknown,
): LiveQuery<ForecastEntry[]> {
  const attribute = fromAttribute(ATTRIBUTE[type ?? 'daily']);
  return {
    key: `forecast:${entityId}|${type}|${String(unit)}`,
    entityId,
    live: type
      ? {
          kind: 'subscription',
          message: () => ({ type: 'weather/subscribe_forecast', entity_id: entityId, forecast_type: type }),
          read: readForecast,
        }
      : attribute,
    sample: attribute,
  };
}

function useEntries<T>(
  entityId: string,
  entity: HassEntity | null,
  type: ForecastType | null,
  make: (entries: ForecastEntry[], locale: FormatLocale | undefined) => T[],
): LiveView<T[]> {
  const { locale } = useHassEnv();
  const asks = entity && entity.state !== 'unavailable' ? type : null;
  const unit = entity?.attributes.temperature_unit;
  const query = useMemo(() => forecastQuery(entityId, asks, unit), [entityId, asks, unit]);
  const view = useLive(query);
  return view.phase === 'ready' ? { phase: 'ready', data: make(view.data, locale) } : view;
}

// The days of the forecast, today first when it is in there. From the daily forecast,
// else out of the twice daily one, else out of the hours.
export function useForecast(entityId: string, now: number): LiveView<ForecastDay[]> {
  const entity = useEntity(entityId);
  const type = entity && typeForDays(entity);
  return useEntries(entityId, entity, type, (entries, locale) =>
    toDays(entries, type ?? typeOf(entries), now, locale),
  );
}

// The next 24 hours. 'none' for an entity without an hourly forecast.
export function useHourlyForecast(entityId: string, now: number): LiveView<ForecastHour[]> {
  const entity = useEntity(entityId);
  const hourly = entity != null && hasForecast(entity, 'hourly');
  const view = useEntries(entityId, entity, hourly ? 'hourly' : null, (entries, locale) =>
    toHours(entries, now, locale),
  );
  // Two hours are no forecast (toHours leaves them out).
  return hourly && view.data?.length !== 0 ? view : NONE;
}

const NONE: LiveView<never> = { phase: 'none', data: null };
