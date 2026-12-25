import { useHass } from './HassProvider';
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
  return getEntityDisplayState(entityId, entity, store, locale);
}
