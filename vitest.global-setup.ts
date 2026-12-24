// Runs once in the main process, before any unit test worker starts.
//
// Notes to self: the zone is pinned so the date tests are able to fail.
// parseHaDate exists because new Date('2026-05-16') is UTC midnight, which is
// the evening of the 15th anywhere west of UTC. In UTC itself the buggy parse
// and the fixed one give the same answer, and CI (ubuntu-latest) runs in UTC,
// so a regression passed there. Any zone west of UTC would do. This is the one
// the dashboard is developed in. src/format/time.test.ts checks the pin took.
export default function setup(): void {
  process.env.TZ = 'America/Detroit';
}
