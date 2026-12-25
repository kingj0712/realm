// Color conversions for light tiles, in Home Assistant's units:
// hs_color is [hue 0..360, saturation 0..100] and rgb_color is the color at
// full brightness (brightness is its own attribute, so value is always 1 here).
//
// Notes to self: ColorPickerTile used to keep only the hue and redraw at full
// saturation. A pastel bulb showed as a vivid swatch, white showed as red, and
// touching the hue slider overwrote the bulb's saturation. Keep both numbers.

export type Rgb = [number, number, number];
export type Hs = [number, number];

// Hue and saturation to RGB at full brightness.
export function hsToRgb(hue: number, saturation: number): Rgb {
  const h = (((hue % 360) + 360) % 360) / 60;
  const c = Math.max(0, Math.min(100, saturation)) / 100;
  const x = c * (1 - Math.abs((h % 2) - 1));
  // The six 60 degree sectors of the color wheel.
  const sectors: Rgb[] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = sectors[Math.min(5, Math.floor(h))];
  // m lifts every channel so the brightest one lands on 255 (value = 1).
  const m = 1 - c;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// RGB to hue and saturation. Brightness (value) is dropped on purpose.
// Grays have no hue, so they report hue 0 with saturation 0.
export function rgbToHs(r: number, g: number, b: number): Hs {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0 || max === 0) return [0, 0];
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, (d / max) * 100];
}

// The color of a white light by its temperature, close enough for a swatch and for
// the track of a slider (the usual fit to the black body curve, 1000 to 10000 K).
export function kelvinToRgb(kelvin: number): Rgb {
  const t = Math.min(10_000, Math.max(1000, kelvin)) / 100;
  const byte = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  return [
    t <= 66 ? 255 : byte(329.7 * (t - 60) ** -0.1332),
    byte(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755),
    t >= 66 ? 255 : t <= 19 ? 0 : byte(138.52 * Math.log(t - 10) - 305.04),
  ];
}

// ---- a color to light a lamp with -------------------------------------------

// Relative luminance and contrast, as WCAG 2 defines them.
function luminance([r, g, b]: Rgb): number {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The pane surface, --surface-container-low in tokens.css.
const PANE: Rgb = [20, 23, 27];
const MIN_CONTRAST = 3;

// Mixed with white until it stands out from the pane. A light set to deep blue is
// 1.3:1 there, and a lit lamp that is darker than an unlit one says the opposite.
export function visibleOnPane(color: Rgb): Rgb {
  for (let mix = 0; mix < 1; mix += 0.05) {
    const lifted = color.map((v) => Math.round(v + (255 - v) * mix)) as Rgb;
    if (contrast(lifted, PANE) >= MIN_CONTRAST) return lifted;
  }
  return [255, 255, 255];
}

// The color a light reports, for its lamp. Undefined for one that reports none:
// the lamp then has its own.
export function lampColor(entity: { attributes: Record<string, unknown> }): string | undefined {
  const { rgb_color: rgb, hs_color: hs } = entity.attributes;
  const triple = (v: unknown, n: number): v is number[] =>
    Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  const color = triple(rgb, 3) ? (rgb as Rgb) : triple(hs, 2) ? hsToRgb(hs[0], hs[1]) : null;
  return color ? `rgb(${visibleOnPane(color).join(', ')})` : undefined;
}
