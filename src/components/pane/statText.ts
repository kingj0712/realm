import type { ReactNode } from 'react';

export interface Stat {
  label: string;
  // A formatted number or time. Leave the whole stat out when there is no
  // value; do not pass a dash for something that was never there.
  value: ReactNode;
  unit?: string;
  // Words, whatever is in them: "Main Street 12" is no more of a figure than "Town hall".
  isWord?: boolean;
}

// "12 min" as a number and its unit, so the words around a figure stay out of
// the readout face. Text with no leading number comes back whole.
export function amountStat(label: string, text: string): Stat {
  const m = /^([~+\u2212-]?[\d.,]+)\s+(.+)$/.exec(text);
  return m ? { label, value: m[1], unit: m[2] } : { label, value: text };
}
