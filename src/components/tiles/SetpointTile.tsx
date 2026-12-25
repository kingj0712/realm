import type { FC, ReactNode } from 'react';
import { ClimatePane } from './climatePane';

interface SetpointTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  step?: number;
}

// The thermostat for a short pane: the room and its target, and the mode where
// there is height for it. Fan and presets are in the details.
export const SetpointTile: FC<SetpointTileProps> = (props) => (
  <ClimatePane {...props} showFan={false} showPreset={false} />
);
