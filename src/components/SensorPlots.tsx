import type { FC } from 'react';
import { Pane } from '../layout/PaneContext';
import { PlotTile } from './tiles/PlotTile';

export interface SensorPlot {
  entityId: string;
  // Left out, the sensor's own name.
  label?: string;
}

interface SensorPlotsProps {
  sensors: readonly SensorPlot[];
  hours?: number;
}

// The sensors behind a pane that shows several, for its detail window: a plot each,
// under each other, with its reading and figures beside it.
export const SensorPlots: FC<SensorPlotsProps> = ({ sensors, hours = 24 }) => (
  <>
    {sensors.map((s) => (
      // A height of its own: it is a tile in slots, and those fill a pane.
      <Pane key={s.entityId} height={240}>
        <PlotTile entityId={s.entityId} label={s.label} precision={null} points={96} hours={hours} />
      </Pane>
    ))}
  </>
);
