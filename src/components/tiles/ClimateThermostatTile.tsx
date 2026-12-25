import type { FC, ReactNode } from 'react';
import { ClimatePane } from './climatePane';

interface ClimateThermostatTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // What the pane itself shows. The details always have every control.
  showModeButtons?: boolean;
  showFanButtons?: boolean;
  showPresetButtons?: boolean;
  showHumidity?: boolean;
  showAction?: boolean;
  // The sensor that measures the room, for the trend on the pane and in the
  // details. A climate entity has no history of its own to draw: its state is the
  // mode, and its temperature is an attribute.
  temperatureHistoryEntityId?: string;
}

// The full thermostat. What it draws is in climatePane.tsx.
export const ClimateThermostatTile: FC<ClimateThermostatTileProps> = ({
  showModeButtons,
  showFanButtons,
  showPresetButtons,
  temperatureHistoryEntityId,
  ...pane
}) => (
  <ClimatePane
    {...pane}
    showMode={showModeButtons}
    showFan={showFanButtons}
    showPreset={showPresetButtons}
    historyId={temperatureHistoryEntityId}
  />
);
