// The houses the tests of the editor run in.
import type { HassEntity, HassRegistries } from '../../types';
import { buildHouse } from '../build';
import type { House } from '../types';
import recorded from './demo-house.json';
import { largeHouse, madeOf, type FewDevices } from './largeHouse';

const STAMP = '2026-12-25T07:19:05.000000+00:00';

// The recording has the state and the attributes. The rest of an entity is the same for all.
export const recordedStates: Record<string, HassEntity> = Object.fromEntries(
  Object.entries(recorded.states as Record<string, Pick<HassEntity, 'state' | 'attributes'>>).map(
    ([entity_id, one]) => [
      entity_id,
      {
        entity_id,
        ...one,
        last_changed: STAMP,
        last_updated: STAMP,
        context: { id: entity_id, user_id: null, parent_id: null },
      },
    ],
  ),
);
export const recordedRegistries = recorded as unknown as HassRegistries;
export const recordedNames = recorded.names as Record<
  string,
  { entity?: string; device?: string; area?: string }
>;

const real = () => true;
export const demoHouse = (): House =>
  buildHouse({ states: recordedStates, registries: recordedRegistries, isLive: real });
export const bigHouse = (): House => buildHouse({ ...largeHouse(), isLive: real });
export const smallHouse = (rooms: FewDevices): House => buildHouse({ ...madeOf(rooms), isLive: real });
export { sampleHouse } from '../sample';
