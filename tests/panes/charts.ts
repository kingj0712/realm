import type { PaneCase } from './cases';

// Panes that are a chart or a ring: plot, sparkline, bars, heatmap, donut, schedule, energy.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
export const charts: PaneCase[] = [];
