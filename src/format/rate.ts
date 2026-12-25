// Data rates. A router, a speed test and Home Assistant itself all report them
// in different units, and 117.5 MB/s shown as "118 Mbps" is wrong by eight.
//
// Notes to self: case matters (Mb is bits, MB is bytes), so nothing in here
// folds it. The unit is printed the way the sensor sends it; this table is only
// for bringing two sensors to one unit.
const BITS = new Map<string, number>([
  ['bit/s', 1],
  ['bps', 1],
  ['kbit/s', 1e3],
  ['kbps', 1e3],
  ['Kbps', 1e3],
  ['Mbit/s', 1e6],
  ['Mbps', 1e6],
  ['mbps', 1e6],
  ['Gbit/s', 1e9],
  ['Gbps', 1e9],
  ['B/s', 8],
  ['kB/s', 8e3],
  ['MB/s', 8e6],
  ['GB/s', 8e9],
  ['KiB/s', 8 * 1024],
  ['MiB/s', 8 * 1024 ** 2],
  ['GiB/s', 8 * 1024 ** 3],
]);

// What to multiply a reading in `from` by to get `to`. Null when that is not
// known, and then the two may not be printed with one unit.
export function rateFactor(from: string, to: string): number | null {
  if (from === to) return 1;
  const a = BITS.get(from);
  const b = BITS.get(to);
  return a != null && b != null ? a / b : null;
}
