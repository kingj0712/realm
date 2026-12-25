// Home Assistant's long-term statistics: an hour of an entity in one row, kept for good,
// where the recorder throws readings away after ten days. The history cache asks for them
// here (HistoryCache.ts) and nobody else does. The contract is docs/design/live-data.md.
//
// Notes to self:
// - Always hours, also for the days of the bars and the calendar map. daysOf() in
//   historySeries.ts says why.
// - The rows come in the unit the entity shows, IF Home Assistant can convert. If it
//   cannot (gallons that became a percentage) they come in the old unit and nothing in
//   the answer says so. Only the metadata does.
import type { HassEntity } from '../../types';
import { DAY_MS, HOUR_MS, type HourRow } from '../historySeries';
import { batched } from './batched';
import type { LiveLink } from './link';

export interface StatisticsSource {
  // Does Home Assistant keep statistics of this one?
  covers(entityId: string): boolean;
  // The hours since then, oldest first. Empty when there are none, or none in the unit
  // the entity has now. Rejects when Home Assistant refuses.
  hours(entityId: string, fromMs: number): Promise<HourRow[]>;
}

type Kind = 'measured' | 'counted';

// measurement_angle is left out: a wind direction has an average hour and no highest one.
const KINDS: Record<string, Kind | undefined> = {
  measurement: 'measured',
  total: 'counted',
  total_increasing: 'counted',
};
const kindOf = (entity: HassEntity | null): Kind | undefined => KINDS[String(entity?.attributes.state_class)];

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

// The rows of one entity. One without its figures is left out: an entity that was a meter
// last year has rows of a meter, with nothing in them for a reading.
export function readHours(rows: unknown, kind: Kind): HourRow[] {
  const hours: HourRow[] = [];
  for (const row of Array.isArray(rows) ? (rows as Record<string, unknown>[]) : []) {
    const { start, end, mean, min, max, state, change } = row;
    if (!isNumber(start) || !isNumber(end) || end <= start) continue;
    if (kind === 'measured') {
      if (!isNumber(mean) || !isNumber(min) || !isNumber(max)) continue;
      hours.push({ from: start, to: end, mean, lo: min, hi: max, first: mean, last: mean, used: 0 });
      continue;
    }
    if (!isNumber(state) || !isNumber(change)) continue;
    // A row has what the meter showed at its end. The start is the end of the row before,
    // or what is left when what it counted is taken off, unless it was reset in between.
    const before = hours[hours.length - 1];
    const left = before?.to === start ? before.last : state - change;
    const first = left < 0 && state >= 0 ? state : left;
    hours.push({
      from: start,
      to: end,
      mean: (first + state) / 2,
      lo: Math.min(first, state),
      hi: Math.max(first, state),
      first,
      last: state,
      used: change,
    });
  }
  return hours;
}

// The spellings Home Assistant takes for one and the same (EQUIVALENT_UNITS in
// sensor/recorder.py). NFKC makes one of the two micro signs and of m³ and m3. No
// lower case for all of it: a mW is not a MW.
const SPELLINGS: Record<string, string> = { dBa: 'dBA', RPM: 'rpm', 'ft3/m': 'ft3/min' };
const plainUnit = (unit: unknown): string => {
  const plain = typeof unit === 'string' ? unit.normalize('NFKC') : '';
  return SPELLINGS[plain] ?? plain;
};
export const sameUnit = (a: unknown, b: unknown): boolean => plainUnit(a) === plainUnit(b);

// Up to here entities are asked for together, each from the earliest moment any of them
// needs. The rows too many cost less than a second question would. A plot of a year is on
// its own, or it would drag everybody along.
const TOGETHER_MS = 31 * DAY_MS;

export function createStatisticsSource(
  link: Pick<LiveLink, 'callWS'>,
  getEntity: (entityId: string) => HassEntity | null,
): StatisticsSource {
  const hours = batched<{ entityId: string; fromMs: number }, HourRow[]>(
    ({ fromMs }) => (Date.now() - fromMs <= TOGETHER_MS ? '' : String(Math.floor(fromMs / HOUR_MS))),
    async (questions) => {
      const statistic_ids = [...new Set(questions.map((q) => q.entityId))];
      const start = Math.floor(Math.min(...questions.map((q) => q.fromMs)) / HOUR_MS) * HOUR_MS;
      const [metadata, rows] = await Promise.all([
        link.callWS<unknown>({ type: 'recorder/get_statistics_metadata', statistic_ids }),
        link.callWS<Record<string, unknown>>({
          type: 'recorder/statistics_during_period',
          start_time: new Date(start).toISOString(),
          statistic_ids,
          period: 'hour',
          types: ['mean', 'min', 'max', 'state', 'change'],
        }),
      ]);
      const units = new Map<unknown, unknown>(
        (Array.isArray(metadata) ? metadata : []).map((m) => [m.statistic_id, m.display_unit_of_measurement]),
      );
      return questions.map(({ entityId }) => {
        // As it is now: this is what the answer has to go with.
        const entity = getEntity(entityId);
        const kind = kindOf(entity);
        const known = sameUnit(units.get(entityId), entity?.attributes.unit_of_measurement);
        return kind && known ? readHours(rows?.[entityId], kind) : [];
      });
    },
  );
  return {
    covers: (entityId) => kindOf(getEntity(entityId)) !== undefined,
    hours: (entityId, fromMs) => hours({ entityId, fromMs }),
  };
}
