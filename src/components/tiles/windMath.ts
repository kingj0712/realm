// Words for a wind: where it comes from and what it feels like. No React.

const POINTS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
]; // prettier-ignore

// Sixteen points: with eight, 247 degrees read SW and it is WSW.
export function compassPoint(deg: number): string {
  return POINTS[((Math.round(deg / 22.5) % 16) + 16) % 16];
}

// What one of the unit is in m/s. HA's wind speed units.
const TO_MS: Record<string, number> = {
  'm/s': 1,
  'km/h': 1 / 3.6,
  mph: 0.44704,
  kn: 0.514444,
  'ft/s': 0.3048,
};

// A speed in another unit, null when one of the two is not a wind speed.
export function convertSpeed(speed: number, from: string, to: string): number | null {
  if (from === to) return speed;
  const [a, b] = [TO_MS[from], TO_MS[to]];
  return a == null || b == null ? null : (speed * a) / b;
}

// The Beaufort scale, by the lowest speed of each step in m/s. Nobody has a
// feeling for 8.4 mph; everybody knows a gentle breeze.
const BEAUFORT: ReadonlyArray<[from: number, name: string]> = [
  [0, 'Calm'],
  [0.3, 'Light air'],
  [1.6, 'Light breeze'],
  [3.4, 'Gentle breeze'],
  [5.5, 'Moderate breeze'],
  [8, 'Fresh breeze'],
  [10.8, 'Strong breeze'],
  [13.9, 'Near gale'],
  [17.2, 'Gale'],
  [20.8, 'Strong gale'],
  [24.5, 'Storm'],
  [28.5, 'Violent storm'],
  [32.7, 'Hurricane force'],
];

// Null for a unit we cannot convert: then the pane shows only the number.
export function windName(speed: number, unit: string): string | null {
  const factor = TO_MS[unit];
  if (factor == null || !(speed >= 0)) return null;
  const ms = speed * factor;
  return BEAUFORT.reduce((name, [from, next]) => (ms >= from ? next : name), BEAUFORT[0][1]);
}
