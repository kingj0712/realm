import { expect, it } from 'vitest';
import { smallHouse } from '../../house/fixtures';
import { hasPlan, planOfHome } from './homePlan';

it('works the plan of a home out once, also for the window behind the card', () => {
  const house = smallHouse({ Den: { Lamp: ['light | | on'] } });
  expect(hasPlan(house)).toBe(false);
  const plan = planOfHome(house);
  expect(hasPlan(house)).toBe(true);
  expect(planOfHome(house)).toBe(plan);
  // Another house, or the same one after a device came, is another plan.
  expect(planOfHome(smallHouse({ Den: { Lamp: ['light | | on'] } }))).not.toBe(plan);
});
