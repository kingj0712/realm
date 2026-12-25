// What the energy panes share: which kind of supply a source is, how a mix of
// them is said in words, and one way to write power. Pure.
import type { FormatLocale } from '../../format/locale';
import { formatNumber, joinUnitText, resolveDecimals } from '../../format/value';
import type { SankeyReading } from './sankeyInput';

// A role picks the color, and every energy pane uses the same ones: solar amber,
// grid sky, battery green (spec 6.5). 'other' is a source we know nothing about.
// 'none' is the Unmetered remainder, which is not a source at all.
export type PowerRole = 'solar' | 'grid' | 'battery' | 'other' | 'none';

const NAMES: ReadonlyArray<[role: PowerRole, pattern: RegExp]> = [
  ['solar', /solar|\bpv\b|photovolt|inverter/i],
  ['battery', /batter|powerwall|\bess\b/i],
  ['grid', /grid|mains|utility|\bmeter\b/i],
];

// By its label first, because the owner typed that one, then by its id.
export function roleOf(node: { label: string; entityId: string; role?: PowerRole }): PowerRole {
  if (node.role) return node.role;
  for (const text of [node.label, node.entityId.replace(/[._]/g, ' ')]) {
    const hit = NAMES.find(([, pattern]) => pattern.test(text));
    if (hit) return hit[0];
  }
  return 'other';
}

export interface MixPart {
  role: PowerRole;
  name: string;
  value: number;
  // Of everything that comes in, 0 to 1.
  share: number;
}

// Labels in saved panes are often typed in capitals. In a sentence they are not.
const spoken = (label: string) => (/^[A-Z\s]{4,}$/.test(label) ? label.toLowerCase() : label);

// Where the power comes from, the biggest part first. Under half a percent is
// meter noise and prints as 0%, so it is left out.
export function mixOf(sources: readonly SankeyReading[]): MixPart[] {
  const total = sources.reduce((sum, s) => sum + s.value, 0);
  if (!(total > 0)) return [];
  return sources
    .map((s) => {
      const role = roleOf(s);
      return {
        role,
        name: role === 'other' ? spoken(s.label) : role,
        value: s.value,
        share: s.value / total,
      };
    })
    .filter((p) => p.share >= 0.005)
    .sort((a, b) => b.share - a.share);
}

const ARTICLE: Partial<Record<PowerRole, string>> = { grid: 'the ', battery: 'the ' };

// "64% solar, 36% grid", or "all from the grid". `most` parts, the rest unsaid.
// Notes to self: the shares are of the supply. Nobody measures which electron went
// where, so a load has the same mix as the house, and the words claim no more.
export function mixText(parts: readonly MixPart[], most: number = parts.length): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return `all from ${ARTICLE[parts[0].role] ?? ''}${parts[0].name}`;
  return parts
    .slice(0, most)
    .map((p) => `${Math.round(p.share * 100)}% ${p.name}`)
    .join(', ');
}

// May a pane say where the power comes from? Not when the sources it can read fall well
// short of what is used: with the grid meter offline, 0.6 kW of sun is not "all from
// solar" for a house that takes 3.4. `silent` is a source that gives no reading. When
// the others cover the house without it (an inverter asleep at night), the answer
// stands.
export function knowsMix(parts: readonly MixPart[], used: number, silent: boolean): boolean {
  const known = parts.reduce((sum, p) => sum + p.value, 0);
  return known >= used * 0.9 || !(silent || parts.length === 1);
}

// "grid offline", or "2 meters offline". Empty when they all answer.
export function silentText(labels: readonly string[]): string {
  if (labels.length === 0) return '';
  return labels.length === 1 ? `${spoken(labels[0])} offline` : `${labels.length} meters offline`;
}

export interface PowerFormat {
  unit: string;
  num: (value: number) => string;
  // With its unit, for a label or a tooltip.
  text: (value: number, unit?: string) => string;
}

// One number of decimals for a whole pane, by its unit: 3.2 kW, 840 W.
export function powerFormat(
  key: string,
  unit: string,
  reference: number,
  locale: FormatLocale | undefined,
): PowerFormat {
  const decimals = resolveDecimals({ key: `${key}|power`, unit, reference });
  const num = (value: number) => formatNumber(value, decimals, locale);
  return { unit, num, text: (value, own = unit) => joinUnitText(num(value), own) };
}
