import { useEffect, useReducer } from 'react';
import type { HassEntity } from '../types';
import { useHass, useHidesSamples } from './HassProvider';
import { checkInLeft } from '../format/stateText';
import { getEntityDisplayState, type EntityDisplayState } from './entityDisplayState';
import { useEntity } from './useEntity';
import { useHassEnv } from './useHassEnv';

// One entity, classified: either something to show or the reason there is
// not. The first lines of a tile:
//   const display = useEntityDisplay(entityId);
//   if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;
//   const entity = display.entity; // not null from here on
// display.entity is also set while offline or waiting for data (the entity
// exists, so its friendly name is still good for the header).
//
// Notes to self: an optional entity slot passes its id straight in. An empty
// or missing id still subscribes (to ''), so the hook count never changes
// between renders, and it comes back as the no-entity kind.
export function useEntityDisplay(entityId: string | null | undefined): EntityDisplayState {
  const store = useHass();
  const entity = useEntity(entityId ?? '');
  const { locale } = useHassEnv();
  // A detector that has not reported yet becomes a warning by itself, some minutes
  // after a restart, and nothing else would draw the pane again.
  const [, look] = useReducer((n: number) => n + 1, 0);
  const wait = entity?.state === 'unknown' ? checkInLeft(entity) : 0;
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting || !entity) return undefined;
    const timer = setTimeout(look, checkInLeft(entity));
    return () => clearTimeout(timer);
  }, [waiting, entity]);
  return getEntityDisplayState(entityId, entity, store, locale, useHidesSamples());
}

// The same for a list: a function that classifies one row. The rows come from
// useEntities, which is what subscribes to them.
//   const classify = useClassifier();
//   const { missing } = classify(row.entityId, entities[i]);
export function useClassifier(): (id: string, entity: HassEntity | null) => EntityDisplayState {
  const store = useHass();
  const { locale } = useHassEnv();
  const hides = useHidesSamples();
  return (id, entity) => getEntityDisplayState(id, entity, store, locale, hides);
}
