import { useSyncExternalStore } from 'react';
import { useHass, type HassStore } from '../hass';
import { buildHouse } from './build';
import type { House } from './types';

const read = new WeakMap<HassStore, { version: number; house: House }>();

// The house of a store, read when somebody asks and kept until a registry or a device
// changes. Outside the editor nobody asks, so there it costs nothing.
export function houseOf(store: HassStore): House {
  const version = store.getHouseVersion();
  const known = read.get(store);
  if (known?.version === version) return known.house;
  const house = buildHouse({
    states: store.getAllEntities(),
    registries: store.getRegistries(),
    isLive: store.isLive() ? (id) => store.isLiveEntity(id) : null,
  });
  read.set(store, { version, house });
  return house;
}

// Changes when something is added, renamed, moved or taken away. Never with a state:
// what a thing says right now comes from useEntity.
export function useHouse(): House {
  const store = useHass();
  return useSyncExternalStore(store.subscribeHouse, () => houseOf(store));
}
