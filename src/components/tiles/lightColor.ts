// The color of a light: what it reports, what to call it, and the commands that
// change it. Pure. Hue is 0 to 360, saturation 0 to 100, as in Home Assistant.
import { hsToRgb, kelvinToRgb, rgbToHs, type Hs, type Rgb } from '../../format/color';
import type { CommandSpec } from '../pane/command';
import { POWER } from '../pane/commands';

type Attributes = Record<string, unknown>;

const isNumbers = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// What the light is showing right now. hs_color is the direct answer; rgb_color is
// for integrations that only send that. A light that is off, or never had a color,
// reports neither: null, and nothing is made up.
// Notes to self: keep both numbers. Rebuilt from the hue alone at full saturation,
// a pastel bulb showed vivid and a white one red.
export function readColor(attrs: Attributes): { hs: Hs; rgb: Rgb } | null {
  const { hs_color: hs, rgb_color: rgb } = attrs;
  if (isNumbers(rgb, 3)) {
    const c: Rgb = [rgb[0], rgb[1], rgb[2]];
    return { hs: isNumbers(hs, 2) ? [hs[0], hs[1]] : rgbToHs(c[0], c[1], c[2]), rgb: c };
  }
  if (isNumbers(hs, 2)) return { hs: [hs[0], hs[1]], rgb: hsToRgb(hs[0], hs[1]) };
  return null;
}

// The temperature of its white, when white is what it is showing.
export function readKelvin(attrs: Attributes): number | null {
  if (attrs.color_mode != null && attrs.color_mode !== 'color_temp') return null;
  const kelvin = num(attrs.color_temp_kelvin);
  const mired = num(attrs.color_temp);
  return kelvin ?? (mired ? Math.round(1_000_000 / mired) : null);
}

export interface ColorSkills {
  color: boolean;
  white: { min: number; max: number } | null;
}

const COLOR_MODES = new Set(['hs', 'rgb', 'rgbw', 'rgbww', 'xy']);

// A light that does not say is taken for one with colors: why else is it on this
// pane.
export function skillsOf(attrs: Attributes): ColorSkills {
  const modes = attrs.supported_color_modes;
  if (!Array.isArray(modes)) return { color: true, white: null };
  return {
    color: modes.some((mode) => COLOR_MODES.has(String(mode))),
    white: modes.includes('color_temp')
      ? { min: num(attrs.min_color_temp_kelvin) ?? 2200, max: num(attrs.max_color_temp_kelvin) ?? 6500 }
      : null,
  };
}

const HUES: ReadonlyArray<[upTo: number, name: string]> = [
  [15, 'Red'],
  [42, 'Orange'],
  [68, 'Yellow'],
  [95, 'Lime'],
  [160, 'Green'],
  [190, 'Teal'],
  [250, 'Blue'],
  [290, 'Purple'],
  [340, 'Pink'],
  [361, 'Red'],
];

// The color in a word. "rgb(255, 85, 0)" is not something a person says.
export function colorName([hue, saturation]: Hs): string {
  if (saturation < 10) return 'White';
  const name = HUES.find(([upTo]) => ((hue % 360) + 360) % 360 < upTo)![1];
  return saturation < 45 ? `Pale ${name.toLowerCase()}` : name;
}

export const whiteName = (kelvin: number): string =>
  kelvin < 3200 ? 'Warm white' : kelvin < 4600 ? 'Neutral white' : 'Cool white';

// ---- commands ------------------------------------------------------------------

// A color and a white take each other's place, so they are one topic. The value
// says which of the two it is.
export const COLOR = 'color';
const about = { topic: COLOR, replaces: [POWER] };

export function colorCommand([hue, saturation]: Hs): CommandSpec {
  const hs: Hs = [Math.round(hue) % 360, Math.round(saturation)];
  return {
    domain: 'light',
    service: 'turn_on',
    data: { hs_color: hs },
    ...about,
    what: `Color ${colorName(hs).toLowerCase()}`,
    value: `color:${hs.join('/')}`,
    done: (e) => {
      const now = readColor(e.attributes);
      if (e.state !== 'on' || !now) return false;
      const turn = Math.abs(now.hs[0] - hs[0]) % 360;
      // Bulbs think in their own steps. Near white a hue means nothing.
      return Math.abs(now.hs[1] - hs[1]) <= 6 && (hs[1] < 10 || Math.min(turn, 360 - turn) <= 6);
    },
  };
}

export function whiteCommand(kelvin: number): CommandSpec {
  return {
    domain: 'light',
    service: 'turn_on',
    data: { color_temp_kelvin: kelvin },
    ...about,
    what: `White ${kelvin} K`,
    value: `white:${kelvin}`,
    done: (e) => {
      const now = readKelvin(e.attributes);
      return e.state === 'on' && now != null && Math.abs(now - kelvin) <= kelvin * 0.03;
    },
  };
}

// The part of a command's value after "color:" or "white:", as numbers.
export function askedNumbers(value: string | undefined, kind: 'color' | 'white'): number[] | null {
  if (!value?.startsWith(`${kind}:`)) return null;
  return value
    .slice(kind.length + 1)
    .split('/')
    .map(Number);
}

// ---- the chart -------------------------------------------------------------------

// One color of the chart. A white is a temperature where the light can do that, and
// a tint where it cannot.
export interface Swatch {
  name: string;
  hs?: Hs;
  kelvin?: number;
  spec: CommandSpec;
  // A little softer than the light will be: at full strength eight of these are the
  // loudest thing on the dashboard.
  paint: string;
}

const soften = ([r, g, b]: Rgb) => `rgb(${[r, g, b].map((v) => Math.round(22 + v * 0.84)).join(', ')})`;

const tint = (name: string, hs: Hs): Swatch => ({
  name,
  hs,
  spec: colorCommand(hs),
  paint: soften(hsToRgb(hs[0], hs[1])),
});
const white = (kelvin: number): Swatch => ({
  name: `${whiteName(kelvin)}, ${kelvin} K`,
  kelvin,
  spec: whiteCommand(kelvin),
  paint: soften(kelvinToRgb(kelvin)),
});

// Across the chart. The rank says which ones stay when there is room for fewer.
const COLUMNS: ReadonlyArray<[rank: number, hue: number]> = [
  [0, 0],
  [3, 28],
  [6, 52],
  [2, 125],
  [5, 180],
  [1, 226],
  [4, 275],
  [7, 325],
];
const huesFor = (count: number) => COLUMNS.filter(([rank]) => rank < count).map(([, hue]) => hue);

// Whites for a light without a color temperature, warm to cool. Each its own name: "click
// Warm white" has to find one.
const TINTED_WHITES: ReadonlyArray<[name: string, hs: Hs]> = [
  ['Amber white', [28, 62]],
  ['Candle white', [29, 48]],
  ['Warm white', [30, 35]],
  ['Soft white', [32, 20]],
  ['White', [0, 0]],
  ['Daylight white', [215, 8]],
  ['Cool white', [215, 16]],
  ['Ice white', [215, 26]],
];

const evenly = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i) => (count === 1 ? from : from + ((to - from) * i) / (count - 1)));

function whitesFor({ white: range }: ColorSkills, count: number): Swatch[] {
  if (range) return evenly(range.min, range.max, count).map((k) => white(Math.round(k / 100) * 100));
  return evenly(0, TINTED_WHITES.length - 1, count)
    .map((i) => TINTED_WHITES[Math.round(i)])
    .map(([name, hs]) => tint(name, hs));
}

// The chart a light gets: whites on top, then the same colors stronger row by row.
// With one row there is a warm and a cool white in front of the colors.
export function chartFor(skills: ColorSkills, columns: number, rows: number): Swatch[] {
  if (!skills.color) return whitesFor(skills, columns);
  // Three strengths of red are "Pale red", "Red, 65%" and "Red".
  const row = (count: number, saturation: number) =>
    huesFor(count).map((hue) => {
      const name = colorName([hue, saturation]);
      const plain = saturation === 100 || (saturation === 30 && name.startsWith('Pale'));
      return tint(plain ? name : `${name}, ${saturation}%`, [hue, saturation]);
    });
  if (rows < 2) {
    const warm = skills.white ? white(Math.max(2700, skills.white.min)) : tint('Warm white', [30, 50]);
    const cool = skills.white ? white(Math.min(5000, skills.white.max)) : tint('White', [0, 0]);
    return [warm, cool, ...row(columns - 2, 100)];
  }
  const strengths = rows === 2 ? [100] : evenly(30, 100, rows - 1);
  return [...whitesFor(skills, columns), ...strengths.flatMap((s) => row(columns, Math.round(s)))];
}

// Further off than this, a swatch is another color.
const FAR = 45;
const FAR_KELVIN = 500;

// Which one of them is what the light shows, or as good as. -1 for none.
export function closestTo(chart: readonly Swatch[], hs: Hs | null, kelvin: number | null): number {
  let best = -1;
  let least = Infinity;
  chart.forEach((s, i) => {
    let off = Infinity;
    if (kelvin != null) {
      off = s.kelvin == null ? Infinity : (Math.abs(s.kelvin - kelvin) * FAR) / FAR_KELVIN;
    } else if (hs && s.hs) {
      const turn = Math.abs(hs[0] - s.hs[0]) % 360;
      // The paler the color, the less its hue says.
      off = Math.abs(hs[1] - s.hs[1]) + (Math.min(turn, 360 - turn) * Math.min(hs[1], s.hs[1])) / 60;
    }
    // An orange lamp is not nearly a warm white one.
    if (hs && hs[1] > 55 && s.name.endsWith('white')) off += 20;
    if (off < least && off <= FAR) {
      least = off;
      best = i;
    }
  });
  return best;
}
