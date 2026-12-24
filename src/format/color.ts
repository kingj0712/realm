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
