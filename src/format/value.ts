// How numbers are written on a pane: how many decimals, which separators, and
// how the unit is attached. One resolver so the same sensor never shows "23.4"
// on one pane and "23" on the next.
//
// Notes to self:
// - Units are rendered exactly as HA sends them. kW is not KW, and the micro
//   sign must never become a Greek capital Mu. No function here changes case.
// - Order of precedence for decimals: the pane's own `precision` prop (the
//   caller checks that, it is not in here), then the device class and unit
//   table, then the magnitude rule. HA's display_precision is a limit on them
//   and not a wish: Home Assistant sends two for nearly everything by itself, and
//   nothing says whether somebody meant it.
// - The magnitude rule is decided ONCE per key and remembered. If it followed
//   the live value, a reading that wanders across 100 would flip between
//   "99.8" and "100" and the digits would jitter. The one exception is a
//   reading that would come out as a zero: it gets finer digits until it is as
//   large as it was before.
import type { HassEntity } from '../types';
import { intlLanguage, type FormatLocale } from './locale';

// Narrow no-break space. Escaped so no editor quietly turns it into a plain
// space. For plain-text strings only (aria labels, modal pills): in a pane the
// number and the unit are separate spans and the gap is CSS.
export const NNBSP = '\u202F';

// Units that sit tight against the number: 78% and 247°, but 54.3 °F and
// 2.4 kW.
const TIGHT = new Set(['%', '°']);

export function joinUnitText(num: string, unit?: string | null): string {
  if (!unit) return num;
  return TIGHT.has(unit) ? `${num}${unit}` : `${num}${NNBSP}${unit}`;
}

// The same rule for panes, where the number and the unit are separate elements
// (components/pane/Unit.tsx).
export const isTightUnit = (unit: string): boolean => TIGHT.has(unit);

// What a number looks like as text: plain decimal notation with an optional
// sign and exponent ("54.3", "-0.5", ".5", "1e-05", which Python does print).
// Number() on its own also reads '0x1A', '0b101' and '0o17' as 26, 5 and 15,
// so a tag id or a firmware code that happens to look like a literal came
// out as a formatted reading. Text has to match this before it is converted.
const DECIMAL_TEXT = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

// A number from an HA state or attribute, or null when it is not one.
// Stricter than parseFloat on purpose: parseFloat('2026-05-14') is 2026 and
// parseFloat('12 of 30') is 12, and both would be shown as readings.
// The history charts use this same function (parseNumericState), so what a
// pane shows as a number is exactly what gets charted.
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!DECIMAL_TEXT.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

// Device classes whose decimals are the same whatever the unit.
const DEVICE_CLASS_DECIMALS = new Map<string, number>([
  ['battery', 0],
  ['humidity', 0],
  ['temperature', 1],
]);

// Decimals by unit, for units where one answer is right at any magnitude.
// Keys are spelled exactly as HA sends them. A unit that is missing here is
// not an error: it falls through to the magnitude rule. Mbps, V, A and in are
// left out on purpose: 942 Mbps and 35.8 Mbps want different answers, and so
// do 120 V at the panel and 3.31 V on a battery cell.
const UNIT_DECIMALS = new Map<string, number>([
  ['%', 0],
  ['W', 0],
  ['VA', 0],
  ['Wh', 0],
  ['hPa', 0],
  ['mbar', 0],
  ['mi', 0],
  ['ms', 0],
  ['ppm', 0],
  ['lx', 0],
  ['kW', 1],
  ['kWh', 1],
  ['psi', 1],
  ['lb', 1],
  ['°F', 1],
  ['°C', 1],
  ['K', 1],
  ['inHg', 2],
]);

// More than this is noise on a dashboard, and toFixed and Intl both have
// limits of their own.
const MAX_DECIMALS = 6;

function clampDecimals(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_DECIMALS, Math.max(0, Math.round(n)));
}

// 100 and up reads fine as a whole number. Under 1 a single decimal throws
// most of the reading away (0.04 in of rain would show as 0.0). Zero says
// nothing about the scale, so it gets the middle answer (and resolveDecimals
// does not remember that answer, see there).
function magnitudeDecimals(reference: number): number {
  if (reference >= 100) return 0;
  if (reference > 0 && reference < 1) return 2;
  return 1;
}

// Magnitude decisions, remembered for the life of the page. Key: caller's key
// plus the unit, so a sensor that changes unit gets a fresh decision.
//
// Note to self on `fine`: a meter that was at 132 when the page opened begins at 0.42 the next
// day, and that is no zero. In the evening it is at 140 again and has to read as it did the day
// before, and not as 140.00 on a tablet nobody ever reloads.
interface Decided {
  usual: number;
  fine?: { reference: number; decimals: number };
}
const decided = new Map<string, Decided>();

// Ten times another one, which no jitter ever is. Zero says nothing about the size.
const isOtherSize = (size: number, known: number): boolean =>
  size > 0 && (size * 10 < known || size > known * 10);

export interface DecimalsInput {
  // What the decision is remembered under. An entity id for a state; an
  // entity id plus a name for a group of attributes that must match (the
  // speed test's download and upload share one key).
  key: string;
  unit?: string | null;
  deviceClass?: string | null;
  // hass.entities[id].display_precision. Never more than this.
  displayPrecision?: number | null;
  // What the magnitude rule measures. Leave it out and the first reading the
  // caller passes is used. For values shown side by side, pass the same
  // reference for all of them so they get the same decimals.
  reference?: number | null;
}

export function resolveDecimals(input: DecimalsInput): number {
  const { displayPrecision, unit, deviceClass, reference } = input;
  // Not remembered: the registry can change while the page is open, and the
  // new setting should show at once.
  if (displayPrecision != null && Number.isFinite(displayPrecision))
    return Math.min(clampDecimals(displayPrecision), mostDecimals(input));

  const byClass = deviceClass ? DEVICE_CLASS_DECIMALS.get(deviceClass) : undefined;
  if (byClass != null) return byClass;
  const byUnit = unit ? UNIT_DECIMALS.get(unit) : undefined;
  if (byUnit != null) return byUnit;

  const cacheKey = `${input.key}|${unit ?? ''}`;
  const hit = decided.get(cacheKey);
  const size = reference != null && Number.isFinite(reference) ? Math.abs(reference) : 0;
  if (hit) {
    const decimals = magnitudeDecimals(size);
    const isLost = size > 0 && size < 0.5 * 10 ** -hit.usual;
    if (size > 0 && decimals <= hit.usual) hit.fine = undefined;
    else if (hit.fine ? isOtherSize(size, hit.fine.reference) : isLost)
      hit.fine = { reference: size, decimals };
    return hit.fine?.decimals ?? hit.usual;
  }
  // Nothing to measure yet (no reading, text that is not a number, or a
  // plain 0): give the middle answer but do not remember it, so the first
  // real reading still gets to decide. Zero counts as "nothing" because it
  // has no magnitude: a rain gauge starts the day at 0, and remembering one
  // decimal from that printed 0.04 in as "0.0" for the rest of the session.
  if (size === 0) return 1;
  const usual = magnitudeDecimals(size);
  decided.set(cacheKey, { usual });
  return usual;
}

// What a reading has to say, for "34.00 min" and "46.20 psi": no decimal that was never
// measured, and three figures at most. Both are remembered, or the digits would jitter: the
// first reading says how large it is, and the longest one so far how fine.
//
// Notes to self, where three are not enough:
// - Three decimals or more in Home Assistant are seldom a default. Somebody wants to see them:
//   a specific gravity of 1.012, a price of 0.1234 for a kWh. A voltage and a frequency are
//   about their last digit: 12.06 V is another battery than 12.1. So those have four.
// - Under 1 the figures count from the first one that is not a zero. 0.0004 is not 0.000.
// - The size is asked again when it is ten times another one: the meter after midnight.
const measured = new Map<string, { reference: number; digits: number }>();
const digitsOf = (n: number): number => (String(n).split('.')[1] ?? '').length;
const FINE = new Set(['voltage', 'frequency']);

function mostDecimals({ key, unit, deviceClass, reference, displayPrecision }: DecimalsInput): number {
  // Prices have cents, also 12.50.
  if (deviceClass === 'monetary' || isCurrency(unit)) return MAX_DECIMALS;
  if (reference == null || !Number.isFinite(reference)) return MAX_DECIMALS;
  const cacheKey = `${key}|${unit ?? ''}`;
  const known = measured.get(cacheKey);
  const size = Math.abs(reference);
  const isOther = !known?.reference || isOtherSize(size, known.reference);
  const now = {
    reference: isOther ? size : known.reference,
    digits: Math.max(known?.digits ?? 0, digitsOf(reference)),
  };
  measured.set(cacheKey, now);
  const figures = (displayPrecision ?? 0) > 2 || FINE.has(deviceClass ?? '') ? 4 : 3;
  // Where the first figure stands: 2 for 132, 0 for 1.5, -4 for 0.0004.
  const first = now.reference > 0 ? Math.floor(Math.log10(now.reference)) : -1;
  // What everything of a kind has, it has as well: 46.0 psi beside 46.2.
  const usual =
    (deviceClass ? DEVICE_CLASS_DECIMALS.get(deviceClass) : undefined) ??
    (unit ? UNIT_DECIMALS.get(unit) : undefined) ??
    0;
  return Math.max(usual, Math.min(Math.max(0, figures - 1 - first), now.digits));
}

// "USD", "EUR", "$": not every price has the class that says it is one.
let currencies: ReadonlySet<string> | null = null;
function isCurrency(unit: string | null | undefined): boolean {
  if (!unit) return false;
  if (/^\p{Sc}$/u.test(unit)) return true;
  if (!/^[A-Z]{3}$/.test(unit)) return false;
  // RPM and AQI are three letters as well.
  currencies ??= new Set(Intl.supportedValuesOf?.('currency') ?? ['USD', 'EUR', 'GBP', 'CAD', 'AUD']);
  return currencies.has(unit);
}

export interface EntityDecimalsOptions {
  displayPrecision?: number | null;
  reference?: number | null;
}

// A number that somebody sets moves in steps, and the step says how fine it is. Home
// Assistant writes "42.0" for one that goes up by one, and shows 42.
function stepDecimals({ entity_id: id, attributes, state }: HassEntity): number | null {
  // And these count: people in a zone, turns of a counter.
  if (/^(zone|counter)\./.test(id)) return 0;
  const { step } = attributes;
  if (!/^(input_)?number\./.test(id) || typeof step !== 'number' || !(step > 0)) return null;
  const digits = (n: number) => (String(n).split('.')[1] ?? '').length;
  // It can stand between two steps, when it was set by something else.
  return clampDecimals(Math.max(digits(step), digits(parseNumber(state) ?? 0)));
}

// Decimals for an entity's state. The usual call from a tile:
//   precision ?? decimalsFor(entity, { displayPrecision: env.entities?.[id]?.display_precision })
export function decimalsFor(entity: HassEntity, opts: EntityDecimalsOptions = {}): number {
  const unit = entity.attributes.unit_of_measurement;
  const deviceClass = entity.attributes.device_class;
  const byStep = opts.displayPrecision == null ? stepDecimals(entity) : null;
  if (byStep != null) return byStep;
  return resolveDecimals({
    key: entity.entity_id,
    unit: typeof unit === 'string' ? unit : undefined,
    deviceClass: typeof deviceClass === 'string' ? deviceClass : undefined,
    displayPrecision: opts.displayPrecision,
    reference: opts.reference ?? parseNumber(entity.state),
  });
}

// For tests only: forget every magnitude decision.
export function resetDecimalsCache(): void {
  decided.clear();
  measured.clear();
}

// Which separators to use, following the Number format setting in the HA
// profile. Same mapping as HA's own frontend so numbers match Lovelace.
function numberLanguages(locale?: FormatLocale): string | string[] | undefined {
  switch (locale?.number_format) {
    case 'comma_decimal': // 1,234,567.89
      return ['en-US', 'en'];
    case 'decimal_comma': // 1.234.567,89
      return ['de', 'es', 'it'];
    case 'space_comma': // 1 234 567,89
      return ['fr', 'sv', 'cs'];
    case 'quote_decimal': // 1'234'567.89
      return ['de-CH'];
    case 'none': // 1234567.89
      return 'en-US';
    case 'system':
      return undefined;
    default: // 'language', or no setting at all
      return intlLanguage(locale);
  }
}

const numberFormatters = new Map<string, Intl.NumberFormat>();

function numberFormatter(decimals: number, locale?: FormatLocale): Intl.NumberFormat {
  const languages = numberLanguages(locale);
  const grouping = locale?.number_format !== 'none';
  const key = `${String(languages)}|${grouping}|${decimals}`;
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    const options: Intl.NumberFormatOptions = {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: grouping,
    };
    try {
      formatter = new Intl.NumberFormat(languages, options);
    } catch {
      // A language tag this browser rejects. The browser's own is better
      // than no number.
      formatter = new Intl.NumberFormat(undefined, options);
    }
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

// The sign between a number and its decimals: "." or ",".
export function decimalSign(locale?: FormatLocale): string {
  const parts = numberFormatter(1, locale).formatToParts(1.5);
  return parts.find((part) => part.type === 'decimal')?.value ?? '.';
}

// A number with exactly `decimals` decimals, in the user's number format.
// Returns an empty string for NaN and infinities so a caller can write
// `formatNumber(x, d) || fallback`.
export function formatNumber(value: number, decimals: number, locale?: FormatLocale): string {
  if (!Number.isFinite(value)) return '';
  const d = clampDecimals(decimals);
  // Round first, then add 0: -0.04 at one decimal rounds to -0, and adding 0
  // makes it a plain 0, so the pane never shows "-0.0".
  const rounded = Number(value.toFixed(d)) + 0;
  return numberFormatter(d, locale).format(rounded);
}

const compactFormatters = new Map<string, Intl.NumberFormat>();

// The short form of a big number, three digits at most: "1.23M", "12.3K". Only
// for a pane the whole number does not fit in; the caller keeps the full one
// within reach (a title).
export function formatCompact(value: number, locale?: FormatLocale, digits: number = 3): string {
  if (!Number.isFinite(value)) return '';
  const languages = numberLanguages(locale);
  const key = `${String(languages)}|${digits}`;
  let formatter = compactFormatters.get(key);
  if (!formatter) {
    const options: Intl.NumberFormatOptions = { notation: 'compact', maximumSignificantDigits: digits };
    try {
      formatter = new Intl.NumberFormat(languages, options);
    } catch {
      formatter = new Intl.NumberFormat(undefined, options);
    }
    compactFormatters.set(key, formatter);
  }
  return formatter.format(value);
}

// The minus sign and the plus of a change. U+2212 is as wide as the plus and
// sits on the same line; a hyphen does neither.
const MINUS = '\u2212';
export const withMinus = (text: string): string => text.replace(/^-/, MINUS);

// A change with its sign: "+0.3", "\u22122.1", and a plain "0.0" for none.
export function formatDelta(value: number, decimals: number, locale?: FormatLocale): string {
  if (!Number.isFinite(value)) return '';
  const size = formatNumber(Math.abs(value), decimals, locale);
  // Judge the sign on the rounded number, or -0.04 comes out as "-0.0".
  const rounded = Number(value.toFixed(clampDecimals(decimals)));
  if (rounded === 0) return size;
  return `${rounded < 0 ? MINUS : '+'}${size}`;
}
