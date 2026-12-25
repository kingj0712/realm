import { useMemo, useSyncExternalStore } from 'react';
import type { HassEntity } from '../../types';
import { useHass, useHidesSamples } from '../HassProvider';
import { DAY_MS } from '../historySeries';
import { useEntities } from '../useEntity';
import { useHassEnv } from '../useHassEnv';
import {
  newestFirst,
  notificationEvent,
  readItems,
  readNotifications,
  readStates,
  stateEvents,
  watchedIds,
  type FeedEvent,
  type HouseNotification,
  type StateLog,
} from './events';
import type { LivePhase, LiveQuery } from './shared';
import { useLive, useLiveSource, type LiveSource } from './useLive';

// The demo has its events in one sensor, in words already.
const SAMPLE = 'sensor.notifications';

const NOTIFICATIONS: LiveQuery<HouseNotification[]> = {
  key: 'notifications',
  live: {
    kind: 'subscription',
    message: () => ({ type: 'persistent_notification/subscribe' }),
    read: readNotifications,
  },
  sample: {
    kind: 'entity',
    follows: [SAMPLE],
    read: ([entity]) => ({
      data: readItems(entity).flatMap(({ at, notification }) =>
        notification ? [{ ...notification, at }] : [],
      ),
    }),
  },
};

interface Happened {
  states: StateLog;
  // What comes in words already.
  told: FeedEvent[];
}

const happenedQuery = (ids: readonly string[], chosen: readonly string[]): LiveQuery<Happened> => ({
  key: `happened:${ids.join()}|${chosen.join()}`,
  // A door that is new in the house keeps what the others did on the pane. Another choice
  // of doors is another question: the log of this one knows nothing about those, and
  // "Nothing has happened" was what that looked like.
  family: `happened:${chosen.join()}`,
  live: {
    kind: 'subscription',
    message: (now) => ({
      type: 'history/stream',
      start_time: new Date(now - DAY_MS).toISOString(),
      entity_ids: ids,
      no_attributes: true,
    }),
    read: (message, soFar) => {
      const reading = readStates(message, soFar?.states);
      return typeof reading === 'string' ? reading : { data: { states: reading.data, told: [] } };
    },
  },
  sample: {
    kind: 'entity',
    follows: [SAMPLE],
    read: ([entity]) => {
      const isWanted = (id: unknown) => chosen.length === 0 || chosen.includes(String(id));
      return {
        data: { states: {}, told: readItems(entity, isWanted).filter((event) => !event.notification) },
      };
    },
  },
});

// Nobody's data: never asked for, and there is none.
const nothing = <T>(query: LiveQuery<T>): LiveQuery<T> => ({
  ...query,
  key: `no ${query.key}`,
  entityId: '',
});
const NO_NOTIFICATIONS = nothing(NOTIFICATIONS);
const NOTHING_HAPPENED = nothing(happenedQuery([], []));

// The ones to watch, and as a string, so a new door in the house is a new answer and
// another temperature is not.
function useWatched(chosen: readonly string[]): string {
  const store = useHass();
  const hides = useHidesSamples();
  const read = () => {
    if (!hides) return '';
    const isThere = (id: string) => store.isLiveEntity(id);
    if (chosen.length > 0) return chosen.filter(isThere).join();
    const real = Object.values(store.getAllEntities()).filter((entity) => isThere(entity.entity_id));
    return watchedIds(real, store.getEnv().entities).join();
  };
  return useSyncExternalStore(store.subscribeEnv, read);
}

export interface HouseEvents {
  // As for any live data. There can be something to show and still something missing:
  phase: LivePhase;
  data: FeedEvent[] | null;
  // What Home Assistant refuses, for one quiet line.
  refused: 'Events' | 'Notifications' | null;
  // Is anything watched at all? If not, "Nothing has happened" is not for us to say.
  watches: boolean;
}

// What happened in the last day, and the notifications that nobody has dismissed yet,
// newest first. `entityIds` are the ones to watch, by themselves the doors, locks and
// detectors of the house. `now` is the end of the day, as the pane prints it. Turned off
// for a pane that has a sensor of its own for this.
export function useHouseEvents(
  entityIds: readonly string[] | undefined,
  now: number,
  isOn: boolean,
): HouseEvents {
  const { locale, formatEntityState } = useHassEnv();
  const hides = useHidesSamples();
  const picked = [...new Set((entityIds ?? []).filter(Boolean))].join();
  const chosen = useMemo(() => (picked ? picked.split(',') : []), [picked]);
  const watched = useWatched(chosen);
  const ids = useMemo(() => (isOn && watched ? watched.split(',') : []), [isOn, watched]);
  // Without a list the history of nobody would be asked for, which is refused.
  const watches = isOn && (!hides || ids.length > 0);
  const happened = useLive(
    useMemo(() => (watches ? happenedQuery(ids, chosen) : NOTHING_HAPPENED), [watches, ids, chosen]),
  );
  const notifications = useLive(isOn ? NOTIFICATIONS : NO_NOTIFICATIONS);
  const entities: readonly (HassEntity | null)[] = useEntities(ids);
  const language = locale?.language;

  const events = useMemo(() => {
    if (!happened.data) return [];
    const { states, told } = happened.data;
    return [...told, ...stateEvents(states, entities, { formatEntityState, language })];
  }, [happened.data, entities, formatEntityState, language]);
  const data = useMemo(
    () =>
      [
        ...events.filter((event) => event.at == null || event.at > now - DAY_MS || !hides),
        ...(notifications.data ?? []).map(notificationEvent),
      ].sort(newestFirst),
    [events, notifications.data, now, hides],
  );

  const phases = [happened.phase, notifications.phase];
  // Not the one and then the other: the headline is the most serious of them all.
  const phase = (['waiting', 'ready', 'error'] as const).find((p) => phases.includes(p)) ?? 'none';
  return {
    phase,
    data: phase === 'ready' ? data : null,
    refused: happened.phase === 'error' ? 'Events' : notifications.phase === 'error' ? 'Notifications' : null,
    watches: happened.phase === 'ready',
  };
}

export interface NotificationSource extends LiveSource<HouseNotification[]> {
  // Whom to ask to dismiss one, for useCommand: the house, or the sample.
  entityId: string;
}

export function useNotificationSource(): NotificationSource {
  const source = useLiveSource(NOTIFICATIONS);
  const hides = useHidesSamples();
  return useMemo(() => ({ ...source, entityId: hides ? '' : SAMPLE }), [source, hides]);
}
