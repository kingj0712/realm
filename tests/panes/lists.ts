import type { PaneCase } from './cases';

// Panes made of rows: people, areas, zones, tasks, notifications.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const door = (name: string, label: string) => ({
  entityId: `binary_sensor.${name}`,
  label,
  activeStatus: 'warn',
});
const DOORS = [
  door('front_door', 'Front'),
  door('back_door', 'Back'),
  door('patio_door', 'Patio'),
  door('garage_door', 'Garage'),
];
const LIGHTS = [
  { entityId: 'light.kitchen_main', label: 'Kitchen' },
  { entityId: 'light.living_room_dimmer', label: 'Living room' },
  { entityId: 'light.living_room_accent', label: 'Accent light behind the sofa' },
  { entityId: 'light.master_bedroom', label: 'Bedroom' },
  { entityId: 'light.kids_bedroom', label: 'Kids' },
  { entityId: 'light.guest_bedroom', label: 'Guest' },
  { entityId: 'light.basement_workshop', label: 'Workshop' },
  { entityId: 'switch.porch_light', label: 'Porch' },
];

export const lists: PaneCase[] = [
  ['status-doors', 'StatusListTile', { label: 'Entry points', icon: 'mdiDoor', entries: DOORS }],
  // More rows than most sizes hold.
  ['status-long', 'StatusListTile', { label: 'Lights', icon: 'mdiLightbulbOn', entries: LIGHTS }],
  [
    'status-closed',
    'StatusListTile',
    { label: 'Back of the house', icon: 'mdiDoor', entries: [DOORS[1], DOORS[3]] },
  ],
  ['status-one', 'StatusListTile', { label: 'Doors', icon: 'mdiDoor', entries: [DOORS[0]] }],
  // The old way of writing one, a sensor that is gone, and a leak.
  [
    'status-mixed',
    'StatusListTile',
    {
      label: 'Basement',
      icon: 'mdiHome',
      entries: [
        {
          entityId: 'binary_sensor.water_leak_basement',
          label: 'LEAK',
          stateLabels: { on: 'WET', off: 'DRY' },
          activeStatus: 'alarm',
        },
        { entityId: 'binary_sensor.no_such_window', label: 'WINDOW', activeStatus: 'warn' },
        { entityId: 'binary_sensor.basement_motion', label: 'MOTION' },
      ],
    },
  ],
  ['status-empty', 'StatusListTile', { label: 'Doors', icon: 'mdiDoor', entries: [] }],
];
