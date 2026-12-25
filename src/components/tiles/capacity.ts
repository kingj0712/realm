import { parseNumber } from '../../format/value';

// "275 GAL" as a number and a unit, so a pane can say "129 of 275 gal". The
// setting is free text (it used to be printed as typed), so anything that does
// not start with a number is null and the pane shows the percentage alone.
// `fallback` is the capacity_gal attribute some tank sensors report.
export function parseCapacity(
  text: string | undefined,
  fallback?: unknown,
): { amount: number; unit: string } | null {
  const m = /^\s*([\d.,]+)\s*([^\d\s].*)?$/.exec(text ?? '');
  const amount = m ? parseNumber(m[1].replace(/,/g, '')) : null;
  if (m && amount != null && amount > 0) {
    const unit = (m[2] ?? '').trim();
    // The old default was typed in capitals to match the old label style.
    return { amount, unit: /^gal(lons?)?\.?$/i.test(unit) ? 'gal' : unit };
  }
  const gallons = parseNumber(fallback);
  return gallons != null && gallons > 0 ? { amount: gallons, unit: 'gal' } : null;
}

const unitName = (unit: string) => (/^gal(lons?)?\.?$/i.test(unit) ? 'gal' : unit.toLowerCase());

// What to multiply a tank sensor's reading by to get percent. Most report
// percent already; one that reports gallons needs the size of the tank, in the
// same unit. Null when that cannot be worked out: the pane then shows the reading
// as it is, and no tank.
export function percentFactor(unit: string, full: { amount: number; unit: string } | null): number | null {
  if (unit === '%' || unit === '') return 1;
  if (!full || (full.unit !== '' && unitName(full.unit) !== unitName(unit))) return null;
  return 100 / full.amount;
}
