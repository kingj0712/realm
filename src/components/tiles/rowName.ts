import type { HassEntity } from '../../types';

// What to call a row of a list: the name somebody gave it, else that of Home Assistant.
//
// Notes to self: an empty name in the settings shows the one from Home Assistant, so that is
// what an empty name has to be. A list took the name for granted once, and clearing one
// replaced the whole pane with an error on every screen.
export function rowName(
  own: unknown,
  entity: Pick<HassEntity, 'attributes'> | null | undefined,
  entityId: string,
): string {
  if (typeof own === 'string' && own.trim()) return own;
  const { friendly_name: name } = entity?.attributes ?? {};
  return typeof name === 'string' && name ? name : entityId;
}
