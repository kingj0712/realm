import { expect, it } from 'vitest';
import { bigHouse, demoHouse, sampleHouse } from '../../house/fixtures';
import { reportOf } from './report';

// What every device and every entity becomes, in three houses. When one of these fails, a
// change of the table made something else of a device somebody has: read the difference as
// that person, then run "npx vitest run looks.report -u" to keep it.
it.each([
  ['recorded', demoHouse],
  ['large', bigHouse],
  ['sample', sampleHouse],
])('the first look of everything in the %s house', async (name, house) => {
  await expect(reportOf(house())).toMatchFileSnapshot(`./fixtures/first-looks-${name}.txt`);
});
