import { createMockStore } from '../hass';
import type { House } from './types';
import { houseOf } from './useHouse';

let house: House | undefined;

// The house the templates and the samples are from, also when a real one is connected:
// that is where it says what a pane of a template was about.
export function sampleHouse(): House {
  house ??= houseOf(createMockStore());
  return house;
}
