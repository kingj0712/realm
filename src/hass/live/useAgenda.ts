import { useMemo } from 'react';
import { dayStart } from '../../format/zone';
import { MINUTE_MS } from '../historySeries';
import { useHassEnv } from '../useHassEnv';
import {
  ownEntries,
  readEventList,
  readEvents,
  toAgenda,
  type AgendaEvent,
  type CalendarEntry,
} from './calendar';
import { every, type EntitySource, type LiveQuery, type LiveView } from './shared';
import { useLive } from './useLive';

export const AGENDA_DAYS = 28;

// Every sample, and an entity that is no calendar but has a list of events in it.
const fromEntity: EntitySource<CalendarEntry[]> = {
  kind: 'entity',
  read: ([entity]) => ({ data: ownEntries(entity?.attributes ?? {}) }),
};

function agendaQuery(entityId: string, from: number, to: number): LiveQuery<CalendarEntry[]> {
  const start = new Date(from).toISOString();
  const end = new Date(to).toISOString();
  return {
    key: `agenda:${entityId}|${start}|${end}`,
    // After midnight the window is another one. Until that has its answer, the one of
    // yesterday has 27 of its days.
    family: `agenda:${entityId}`,
    entityId,
    live: entityId.startsWith('calendar.')
      ? {
          kind: 'subscription',
          message: () => ({ type: 'calendar/event/subscribe', entity_id: entityId, start, end }),
          read: readEvents,
          older: {
            kind: 'request',
            ask: (link) =>
              link.get(
                `calendars/${entityId}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
              ),
            read: readEventList,
            next: every(15 * MINUTE_MS),
            withEntity: true,
          },
        }
      : fromEntity,
    sample: fromEntity,
  };
}

// What is on a calendar now and in the next four weeks, soonest first.
// Notes to self: the window begins with today on the clock the panes print in, which is
// what the days in the list are counted on. Home Assistant sends what touches the window,
// so an event that began last week and is still on is in it.
export function useAgenda(entityId: string, now: number): LiveView<AgendaEvent[]> {
  const { locale } = useHassEnv();
  const from = dayStart(now, 0, locale);
  const to = dayStart(now, AGENDA_DAYS, locale);
  const query = useMemo(() => agendaQuery(entityId, from, to), [entityId, from, to]);
  const view = useLive(query);
  return view.phase === 'ready' ? { phase: 'ready', data: toAgenda(view.data, now, locale) } : view;
}
