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

const PEOPLE = ['person.user_1', 'person.user_2', 'person.guest'];
const ZONES = ['Lawn', 'Garden', 'Beds', 'Orchard'].map((label, i) => ({
  entityId: `switch.irrigation_zone_${i + 1}`,
  label,
}));

const value = (name: string) => ({ type: 'value', entityId: `sensor.${name}`, precision: 0 });
const ROOMS = [
  { label: 'Master', name: 'master' },
  { label: 'Kids', name: 'kids' },
  { label: 'Guest', name: 'guest' },
].map(({ label, name }) => ({
  label,
  cells: [
    value(`${name}_bedroom_temp`),
    value(`${name}_bedroom_humidity`),
    {
      type: 'binary',
      entityId: `binary_sensor.${name}_bedroom_occupancy`,
      icon: 'mdiMotionSensor',
      activeStatus: 'info',
    },
    { type: 'toggle', entityId: `light.${name}_bedroom`, icon: 'mdiLightbulbOn' },
  ],
}));

const BOILER = [
  { entityId: 'sensor.boiler_supply_temp', label: 'Supply', precision: 1 },
  { entityId: 'sensor.boiler_return_temp', label: 'Return', precision: 1 },
  { entityId: 'sensor.boiler_delta_t', label: 'Delta-T', precision: 1 },
  { entityId: 'sensor.boiler_pressure', label: 'Pressure', precision: 1 },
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
  // Neither locked nor unlocked, and an alarm whatever the row is set to.
  [
    'status-jammed',
    'StatusListTile',
    {
      label: 'Locks',
      icon: 'mdiLockOutline',
      entries: [
        { entityId: 'lock.barn', label: 'Barn' },
        { entityId: 'lock.tesla_model3_lock', label: 'Car' },
      ],
    },
  ],
  // The longest word there is with a number in front of it: "2 UNLOCK..." on a phone.
  [
    'status-unlocked',
    'StatusListTile',
    {
      label: 'Locks',
      icon: 'mdiLockOutline',
      entries: DOORS.map((door) => ({ ...door, stateLabels: { on: 'Unlocked', off: 'Locked' } })),
    },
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

  // ---- people ----
  ['person-home', 'PersonTile', { entityId: 'person.user_1', icon: 'mdiAccount' }],
  ['person-work', 'PersonTile', { entityId: 'person.user_2', icon: 'mdiAccount' }],
  ['person-away', 'PersonTile', { entityId: 'person.guest', icon: 'mdiAccount' }],
  ['person-gone', 'PersonTile', { entityId: 'person.nobody', icon: 'mdiAccount' }],
  ['people-two', 'PresenceListTile', { icon: 'mdiAccountGroup', personIds: PEOPLE.slice(0, 2) }],
  ['people-three', 'PresenceListTile', { icon: 'mdiAccountGroup', personIds: PEOPLE }],
  // More faces than a phone holds, and one that is not there.
  [
    'people-five',
    'PresenceListTile',
    { label: 'Household', icon: 'mdiAccountGroup', personIds: [...PEOPLE, 'person.nobody', PEOPLE[0]] },
  ],
  ['people-none', 'PresenceListTile', { icon: 'mdiAccountGroup', personIds: [] }],

  // ---- irrigation ----
  ['zones-four', 'IrrigationTile', { icon: 'mdiSprinkler', zones: ZONES, timerEntityId: 'timer.irrigation' }],
  [
    'zones-two',
    'IrrigationTile',
    { icon: 'mdiSprinkler', zones: ZONES.slice(0, 2), timerEntityId: 'timer.irrigation' },
  ],
  // Nothing runs, and one of them is gone. No timer.
  [
    'zones-off',
    'IrrigationTile',
    {
      label: 'Back garden',
      icon: 'mdiSprinkler',
      zones: [ZONES[2], ZONES[3], { entityId: 'switch.no_such_zone', label: 'Greenhouse' }],
    },
  ],
  ['zones-one', 'IrrigationTile', { icon: 'mdiSprinkler', zones: [ZONES[1]] }],
  [
    'zones-long',
    'IrrigationTile',
    {
      icon: 'mdiSprinkler',
      timerEntityId: 'timer.irrigation',
      zones: [
        { entityId: 'switch.irrigation_zone_2', label: 'Raspberries along the north fence' },
        ...ZONES,
        { entityId: 'switch.irrigation_zone_3', label: 'Herbs' },
      ],
    },
  ],
  ['zones-none', 'IrrigationTile', { icon: 'mdiSprinkler', zones: [] }],

  // ---- to do ----
  ['todo-chores', 'TodoListTile', { entityId: 'todo.house_chores', icon: 'mdiCheckboxMultipleMarked' }],
  [
    'todo-open',
    'TodoListTile',
    { entityId: 'todo.house_chores', icon: 'mdiCheckboxMultipleMarked', showCompleted: false, label: 'Open' },
  ],
  ['todo-gone', 'TodoListTile', { entityId: 'todo.nothing', icon: 'mdiCheckboxMultipleMarked' }],

  // ---- notifications ----
  ['feed-house', 'NotificationFeedTile', { icon: 'mdiBell' }],
  ['feed-sensor', 'NotificationFeedTile', { entityId: 'sensor.notifications', icon: 'mdiBell' }],
  ['feed-chosen', 'NotificationFeedTile', { entityIds: ['cover.garage_door'], icon: 'mdiBell' }],
  ['feed-two', 'NotificationFeedTile', { icon: 'mdiBell', max: 2 }],
  ['feed-gone-long', 'NotificationFeedTile', { entityId: 'sensor.no_such_log', icon: 'mdiBell' }],

  // ---- rooms ----
  ['rooms-three', 'AreaListTile', { label: 'Bedrooms', icon: 'mdiBed', rows: ROOMS }],
  ['rooms-one', 'AreaListTile', { label: 'Bedroom', icon: 'mdiBed', rows: ROOMS.slice(0, 1) }],
  // Readings only, one past its limit, one gone, and a room with fewer of them.
  [
    'rooms-readings',
    'AreaListTile',
    {
      label: 'Climate',
      icon: 'mdiThermometer',
      rows: [
        { label: 'Outside', cells: [value('outdoor_temperature'), value('outdoor_humidity')] },
        {
          label: 'Basement',
          cells: [{ ...value('basement_humidity'), thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } } }],
        },
        { label: 'Guest', cells: [value('guest_bedroom_temp'), value('guest_bedroom_humidity')] },
        { label: 'Attic', cells: [value('attic_temp')] },
      ],
    },
  ],
  [
    'rooms-long',
    'AreaListTile',
    {
      label: 'Whole house',
      icon: 'mdiBed',
      rows: [{ ...ROOMS[0], label: 'The room over the garage' }, ...ROOMS, ...ROOMS, ...ROOMS],
    },
  ],
  ['rooms-none', 'AreaListTile', { label: 'Rooms', icon: 'mdiBed', rows: [] }],

  // ---- metrics ----
  ['metrics-boiler', 'MultiMetricTile', { label: 'Boiler', icon: 'mdiFire', columns: 4, metrics: BOILER }],
  ['metrics-two', 'MultiMetricTile', { label: 'Water', icon: 'mdiFire', metrics: BOILER.slice(0, 2) }],
  // Past a limit, one that is gone, and a state in a word.
  [
    'metrics-three',
    'MultiMetricTile',
    {
      label: 'Cellar',
      icon: 'mdiHome',
      metrics: [
        {
          entityId: 'sensor.basement_humidity',
          label: 'Humidity',
          thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } },
        },
        { entityId: 'sensor.no_such_probe', label: 'Pipe' },
        { entityId: 'sensor.washing_machine', label: 'Washer' },
      ],
    },
  ],
  [
    'metrics-seven',
    'MultiMetricTile',
    {
      label: 'Machine room',
      icon: 'mdiFire',
      metrics: [
        ...BOILER,
        { entityId: 'sensor.ups_battery', label: 'UPS' },
        { entityId: 'sensor.fuel_oil_level', label: 'Oil' },
        { entityId: 'sensor.sump_pit_level', label: 'Sump' },
      ],
    },
  ],
  ['metrics-none', 'MultiMetricTile', { label: 'Metrics', icon: 'mdiFire', metrics: [] }],
];
