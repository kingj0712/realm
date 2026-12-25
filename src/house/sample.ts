import { createMockStore } from '../hass';
import type { House } from './types';
import { houseOf } from './useHouse';

let house: House | undefined;

// Nobody's house: no Home Assistant is connected. A real one never has a sample in it.
export function isSampled({ things }: House): boolean {
  for (const thing of things.values()) return !thing.live;
  return false;
}

// The house the templates and the samples are from, also when a real one is connected:
// that is where it says what a pane of a template was about.
export function sampleHouse(): House {
  house ??= houseOf(createMockStore());
  return house;
}
