// When a computer is worth a look. Shared by the panes that show one.
//
// Notes to self: both limits are warn, never alarm. Nobody has to run for a
// busy server, and red is for water, smoke and a warm freezer. And they are high
// on purpose: memory at 80% is a Linux box using its memory, and at the old 75%
// half of the healthy hosts were amber.
import type { Thresholds } from '../pane';

const atMost = (percent: number): Thresholds => ({ warn: { gt: percent }, inclusive: true });

export type HostMetric = 'cpu' | 'memory' | 'disk';

export const HOST_LIMITS: Record<HostMetric, Thresholds> = {
  cpu: atMost(90),
  memory: atMost(90),
  disk: atMost(85),
};
