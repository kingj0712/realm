import type { HassEntity } from '../types';
import type { FormatLocale } from '../format/locale';
import { describeMissing, type MissingDescriptor } from '../format/missing';
import { isSafetyEntity } from '../format/stateText';
import { formatSince } from '../format/time';
import type { HassStore } from './HassStore';

// Either there is something to show (`missing` is null and `entity` is the
// entity), or there is not (`missing` says why, in words ready for
// MissingState). Checking `missing` narrows `entity` for TypeScript:
//   const display = useEntityDisplay(entityId);
//   if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;
//   const entity = display.entity; // not null from here on
export type EntityDisplayState = { source: 'live' | 'demo' | 'none' } & (
  { missing: MissingDescriptor; entity: HassEntity | null } | { missing: null; entity: HassEntity }
);

// Centralized "missing entity" classifier. Every tile sends its entity
// through this BEFORE any on/off, threshold or label mapping, so an offline
// sensor can never be painted as a healthy Closed, Clear or Off.
//
// Tiles call the useEntityDisplay(entityId) hook, which wraps this. Call the
// function directly only outside React, or for a list of entities.
//
// What it decides, and what it leaves alone:
// - no-entity, not-found, offline and no-data come from here.
// - empty-collection and needs-setup are about a pane's own content (a list
//   with no rows, a missing URL), so the pane builds those with
//   describeMissing().
// - demo (sample data on an install with real devices) is NOT returned yet.
//   `source` already says 'demo', but turning that into a missing state also
//   blanks the Components catalog, which uses the samples on purpose. That
//   decision belongs with the change that labels demo data everywhere.
export function getEntityDisplayState(
  entityId: string | null | undefined,
  entity: HassEntity | null,
  store: HassStore,
  // For the time in "Offline since 14:02". Defaults to the store's current
  // locale; the hook passes it in so the pane re-renders when it changes.
  locale: FormatLocale | undefined = store.getEnv().locale,
): EntityDisplayState {
  if (!entityId) {
    return { source: 'none', missing: describeMissing('no-entity'), entity: null };
  }
  if (!entity) {
    // No entity at all in the store: either the user removed it from HA or
    // the demo placeholder doesn't exist. The owner fixes it by pointing the
    // pane at a real device in edit mode.
    return { source: 'none', missing: describeMissing('not-found', { entityId }), entity: null };
  }
  const source = store.getEntitySource(entityId);
  if (entity.state === 'unavailable') {
    return {
      source,
      missing: describeMissing('offline', {
        // last_changed is the moment the state became unavailable.
        since: formatSince(entity.last_changed, { locale }),
        safety: isSafetyEntity(entity),
      }),
      entity,
    };
  }
  if (entity.state === 'unknown') {
    // The entity exists and has never reported (a sensor waiting for its
    // first reading, a restored entity after a restart).
    return { source, missing: describeMissing('no-data'), entity };
  }
  return { source, missing: null, entity };
}
