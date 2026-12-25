import type { House } from '../../house';
import { buildHome, type HomePlan } from '../sections';

// The plan of a whole home, once per house. It takes a tenth of a second in a large one, on a
// tablet a whole one, and the picture on the card has it already when somebody presses Build.
const plans = new WeakMap<House, HomePlan>();
export const hasPlan = (house: House): boolean => plans.has(house);
export function planOfHome(house: House): HomePlan {
  let plan = plans.get(house);
  if (!plan) plans.set(house, (plan = buildHome(house)));
  return plan;
}
