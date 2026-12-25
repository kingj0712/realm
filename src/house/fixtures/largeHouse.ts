// A made-up large house of about 2,500 entities, with the devices people really have:
// what each integration of Home Assistant 2026.12 makes of a Hue lamp, a Shelly, a Tesla
// or a Miele, with its own names, classes, units and categories. For tests only.
//
// Notes to self: written from the integrations, not from somebody's house. When a look
// guesses wrong for a device, add that device here first and read the list again
// (looks.report.test.ts writes it).
import type { HassEntity, HassRegistries } from '../../types';

type Attributes = Record<string, unknown>;
// "sensor.temperature | Temperature | 21.4 | temperature °C measurement | diagnostic"
// The key before the first bar is the domain and the integration's word for it. No name
// means that the entity is the device. In the fourth column: device class, unit, state
// class, with a dash for none.
export type Line = string | readonly [line: string, more: Attributes];

const MEASURE = 'measurement';
const slug = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const STATE_CLASS: Record<string, string> = { m: MEASURE, t: 'total', i: 'total_increasing' };

interface Made {
  states: Record<string, HassEntity>;
  registries: Required<HassRegistries>;
}

class Builder {
  readonly out: Made = { states: {}, registries: { floors: {}, areas: {}, devices: {}, entities: {} } };
  private stamp = new Date(Date.UTC(2026, 11, 24, 12)).toISOString();

  floor(name: string, level: number): string {
    const floor_id = slug(name);
    this.out.registries.floors[floor_id] = { floor_id, name, level };
    return floor_id;
  }

  area(name: string, floor_id: string | null, more: Attributes = {}): string {
    const area_id = slug(name);
    this.out.registries.areas[area_id] = { area_id, name, floor_id, ...more };
    return area_id;
  }

  state(id: string, state: string, attributes: Attributes): string {
    let free = id;
    for (let n = 2; this.out.states[free]; n++) free = `${id}_${n}`;
    this.out.states[free] = {
      entity_id: free,
      state,
      attributes,
      last_changed: this.stamp,
      last_updated: this.stamp,
      context: { id: free, user_id: null, parent_id: null },
    };
    return free;
  }

  // An entity of its own, without a device: a helper, a template, an automation.
  loose(line: Line, { area_id = null as string | null, registered = true, platform = '' } = {}): string {
    const { domain, name, state, attributes } = parse(line);
    const id = this.state(`${domain}.${slug(name)}`, state, { ...attributes, friendly_name: name });
    if (registered) {
      this.out.registries.entities[id] = { entity_id: id, name, area_id, platform: platform || domain };
    }
    return id;
  }

  device(
    name: string,
    area_id: string | null,
    [platform, manufacturer, model]: readonly string[],
    lines: readonly Line[],
    more: Attributes = {},
  ): string {
    const id = slug(`${platform} ${area_id ?? ''} ${name}`);
    this.out.registries.devices[id] = { id, name, area_id, manufacturer, model, entry_type: null, ...more };
    for (const line of lines) {
      const { domain, key, name: own, state, attributes, category, hidden } = parse(line);
      const entity = this.state(`${domain}.${slug(`${name} ${own}`)}`, state, {
        ...attributes,
        friendly_name: own ? `${name} ${own}` : name,
      });
      this.out.registries.entities[entity] = {
        entity_id: entity,
        device_id: id,
        platform,
        ...(own && { name: own }),
        ...(key && { translation_key: key }),
        ...(category && { entity_category: category }),
        ...(hidden && { hidden: true }),
      };
    }
    return id;
  }

  service(name: string, about: readonly string[], lines: readonly Line[]): string {
    return this.device(name, null, about, lines, { entry_type: 'service' });
  }
}

function parse(line: Line) {
  const [text, more] = typeof line === 'string' ? [line, {}] : line;
  const [what, name = '', state = 'unknown', about = '', tail = ''] = text.split('|').map((s) => s.trim());
  const [domain, key] = what.split('.');
  const [deviceClass, unit, stateClass] = about.split(' ');
  const attributes: Attributes = { ...more };
  if (deviceClass && deviceClass !== '-') attributes.device_class = deviceClass;
  if (unit && unit !== '-') attributes.unit_of_measurement = unit;
  if (stateClass) attributes.state_class = STATE_CLASS[stateClass];
  return {
    domain,
    key,
    name,
    state,
    attributes,
    category: tail.includes('diagnostic') ? 'diagnostic' : tail.includes('config') ? 'config' : undefined,
    hidden: tail.includes('hidden'),
  };
}

// A few devices in their rooms, for a test about exactly those. '' is no room.
export type FewDevices = Record<
  string,
  Record<string, readonly Line[] | { by: string; has: readonly Line[] }>
>;
export function madeOf(rooms: FewDevices): Made {
  const b = new Builder();
  for (const [room, devices] of Object.entries(rooms)) {
    const area = room ? b.area(room, null) : null;
    for (const [name, what] of Object.entries(devices)) {
      const { by, has } = 'by' in what ? what : { by: 'mqtt', has: what };
      b.device(name, area, [by, '', ''], has);
    }
  }
  return b.out;
}

// ---- what a device of each kind has ------------------------------------------------

const COLOR = {
  supported_color_modes: ['color_temp', 'xy'],
  color_mode: 'color_temp',
  supported_features: 40,
};
const WHITE = { supported_color_modes: ['color_temp'], color_mode: 'color_temp', supported_features: 40 };
const DIM = { supported_color_modes: ['brightness'], color_mode: 'brightness', supported_features: 32 };
const ONOFF = { supported_color_modes: ['onoff'], color_mode: 'onoff' };

const HUE = ['hue', 'Signify Netherlands B.V.', 'Hue color lamp'] as const;
const Z2M = ['mqtt', 'Aqara', ''] as const;
const ESP = ['esphome', 'Espressif', ''] as const;
const SHELLY = ['shelly', 'Shelly', 'Shelly Plus 1PM'] as const;

const zigbee = (battery: number | null): Line[] => [
  'sensor.linkquality | Linkquality | 112 | - lqi m | diagnostic',
  'update.firmware | Firmware | off | firmware | config',
  ...(battery == null
    ? []
    : [
        `sensor.battery | Battery | ${battery} | battery % m | diagnostic`,
        'sensor.voltage | Voltage | 2985 | voltage mV m | diagnostic',
      ]),
];

const contact = (kind: string, state = 'off', battery = 87): Line[] => [
  `binary_sensor.contact | ${kind === 'window' ? 'Window' : 'Door'} | ${state} | ${kind}`,
  ...zigbee(battery),
];
const climateSensor = (t: number, h: number): Line[] => [
  `sensor.temperature | Temperature | ${t} | temperature °C m`,
  `sensor.humidity | Humidity | ${h} | humidity % m`,
  'sensor.pressure | Pressure | 1013 | atmospheric_pressure hPa m',
  ...zigbee(74),
];
const motion = (): Line[] => [
  'binary_sensor.occupancy | Occupancy | off | occupancy',
  'sensor.illuminance | Illuminance | 42 | illuminance lx m',
  'number.occupancy_timeout | Occupancy timeout | 90 | - s | config',
  'select.motion_sensitivity | Motion sensitivity | medium | | config',
  ...zigbee(91),
];
const plug = (watt: number): Line[] => [
  'switch.plug | | on | outlet',
  `sensor.power | Power | ${watt} | power W m`,
  'sensor.energy | Energy | 214.7 | energy kWh i',
  'sensor.current | Current | 0.31 | current A m',
  'sensor.voltage | Voltage | 231 | voltage V m',
  'select.power_outage_memory | Power outage memory | restore | | config',
  ...zigbee(null),
];
const radiator = (t: number): Line[] => [
  [
    'climate.trv | | heat',
    {
      hvac_modes: ['off', 'heat', 'auto'],
      current_temperature: t,
      temperature: 21,
      min_temp: 5,
      max_temp: 30,
      target_temp_step: 0.5,
      supported_features: 385,
    },
  ],
  'sensor.pi_heating_demand | PI heating demand | 34 | - % m',
  'binary_sensor.window_open | Window open | off | window',
  'switch.window_detection | Window detection | on | | config',
  'lock.child_lock | Child lock | unlocked | | config',
  'number.local_temperature_calibration | Local temperature calibration | 0 | temperature °C | config',
  ...zigbee(61),
];
const shutter = (position: number): Line[] => [
  ['cover.shutter | | open | shutter', { current_position: position, supported_features: 15 }],
  'sensor.power | Power | 0 | power W m',
  'sensor.energy | Energy | 3.1 | energy kWh i',
  'sensor.temperature | Temperature | 41.2 | temperature °C m | diagnostic',
  'button.reboot | Restart | unknown | restart | config',
  'sensor.rssi | RSSI | -61 | signal_strength dBm m | diagnostic',
];
const relay = (state: string): Line[] => [
  `switch.relay | | ${state}`,
  'sensor.power | Power | 11.2 | power W m',
  'sensor.energy | Energy | 48.2 | energy kWh i',
  'sensor.voltage | Voltage | 230.1 | voltage V m | diagnostic',
  'sensor.current | Current | 0.05 | current A m | diagnostic',
  'sensor.temperature | Temperature | 52.3 | temperature °C m | diagnostic',
  'binary_sensor.overheating | Overheating | off | problem | diagnostic',
  'button.reboot | Restart | unknown | restart | config',
  'update.firmware | Firmware | off | firmware | config',
];
const multisensor = (co2: number): Line[] => [
  'sensor.temperature | Temperature | 21.8 | temperature °C m',
  'sensor.humidity | Humidity | 46 | humidity % m',
  `sensor.co2 | CO2 | ${co2} | carbon_dioxide ppm m`,
  'sensor.pm_1_0 | PM1 | 3 | pm1 µg/m³ m',
  'sensor.pm_2_5 | PM2.5 | 5 | pm25 µg/m³ m',
  'sensor.pm_10_0 | PM10 | 7 | pm10 µg/m³ m',
  'sensor.voc | VOC index | 101 | aqi - m',
  'binary_sensor.presence | Presence | on | occupancy',
  'sensor.wifi_signal | WiFi signal | -58 | signal_strength dBm m | diagnostic',
  'sensor.uptime | Uptime | 912331 | duration s i | diagnostic',
  'sensor.ip | IP address | 10.0.0.41 | | diagnostic hidden',
  'binary_sensor.status | Status | on | connectivity | diagnostic',
  'button.restart | Restart | unknown | restart | config',
];

const SONOS = 4127295;
const speaker = (state: string): Line[] => [
  ['media_player.sonos | | ' + state + ' | speaker', { supported_features: SONOS, volume_level: 0.21 }],
  'switch.cross_fade | Crossfade | off | | config',
  'switch.loudness | Loudness | on | | config',
  'number.bass | Bass | 0 | | config',
  'number.treble | Treble | 0 | | config',
  'number.balance | Balance | 0 | | config',
  'binary_sensor.microphone | Microphone | off | | diagnostic',
  'sensor.audio_input_format | Audio input format | No audio | | diagnostic',
];

const MIELE_STATES = {
  options: ['off', 'on', 'programmed', 'waiting_to_start', 'in_use', 'pause', 'program_ended', 'failure'],
};
const miele = (status: string, more: readonly Line[] = []): Line[] => [
  [`sensor.status | | ${status} | enum`, MIELE_STATES],
  'sensor.program_id | Program | cottons',
  'sensor.program_type | Program type | normal_operation_mode | enum | diagnostic',
  'sensor.program_phase | Program phase | main_wash | enum | diagnostic',
  'sensor.remaining_time | Remaining time | 47 | duration min',
  'sensor.elapsed_time | Elapsed time | 38 | duration min | diagnostic',
  'sensor.start_time | Start in | unknown | duration min',
  'sensor.finish | Finish | 2026-12-24T13:12:00+00:00 | timestamp',
  'sensor.energy_consumption | Energy consumption | 0.6 | energy kWh i',
  'sensor.water_consumption | Water consumption | 38 | water L i',
  'binary_sensor.door | Door | off | door',
  'binary_sensor.failure | Failure | off | problem | diagnostic',
  'binary_sensor.notification | Info | off | problem | diagnostic',
  'binary_sensor.remote_control | Remote control | on | | diagnostic',
  'button.start | Start | unknown',
  'button.stop | Stop | unknown',
  'switch.power | Power | on | switch',
  ...more,
];

const frigateCamera = (): Line[] => [
  ['camera.frigate | | recording', { entity_picture: '/api/camera_proxy/camera.x', supported_features: 2 }],
  'binary_sensor.motion | Motion | off | motion',
  'binary_sensor.person | Person occupancy | off | occupancy',
  'binary_sensor.car | Car occupancy | off | occupancy',
  'sensor.person | Person count | 0 | - objects m',
  'sensor.car | Car count | 1 | - objects m',
  'sensor.all | All count | 1 | - objects m',
  'image.person | Person | 2026-12-24T09:12:00+00:00',
  'switch.detect | Detect | on | | config',
  'switch.motion | Motion detection | on | | config',
  'switch.recordings | Recordings | on | | config',
  'switch.snapshots | Snapshots | on | | config',
  'switch.improve_contrast | Improve contrast | on | | config',
  'number.contour_area | Contour area | 10 | | config',
  'number.threshold | Threshold | 30 | | config',
  'sensor.camera_fps | Camera FPS | 5 | - fps m | diagnostic',
  'sensor.detect_fps | Detection FPS | 1 | - fps m | diagnostic',
  'sensor.skipped_fps | Skipped FPS | 0 | - fps m | diagnostic',
];

const phone = (battery: number): Line[] => [
  'device_tracker.gps | | home',
  `sensor.battery_level | Battery level | ${battery} | battery % m`,
  'sensor.battery_state | Battery state | Not Charging | enum',
  'sensor.ssid | SSID | house',
  'sensor.connection_type | Connection type | Wi-Fi',
  'sensor.steps | Steps | 4210 | - steps t',
  'sensor.distance | Distance | 3120 | distance m t',
  'sensor.floors_ascended | Floors ascended | 6 | - floors t',
  'sensor.activity | Activity | Stationary',
  'sensor.geocoded_location | Geocoded location | Main Street 1',
  'sensor.storage | Storage | 41.20 | - %',
  'sensor.app_version | App version | 2026.12.1 | | diagnostic',
  'sensor.last_update_trigger | Last update trigger | Background fetch | | diagnostic',
  'binary_sensor.focus | Focus | off',
];

const accessPoint = (clients: number): Line[] => [
  [
    'sensor.device_state | State | connected | enum | diagnostic',
    { options: ['disconnected', 'connected', 'pending'] },
  ],
  'sensor.device_uptime | Uptime | 2026-11-02T05:12:00+00:00 | timestamp | diagnostic',
  `sensor.client_count | Clients | ${clients} | - - m | diagnostic`,
  'sensor.cpu_utilization | CPU utilization | 7.2 | - % m | diagnostic',
  'sensor.memory_utilization | Memory utilization | 41.3 | - % m | diagnostic',
  'button.restart | Restart | unknown | restart | config',
  'light.led | LED | on | | config',
  'update.firmware | | off | firmware | config',
];

const circuit = (watt: number): Line[] => [
  `sensor.power | Power | ${watt} | power W m`,
  'sensor.energy_today | Energy today | 1.8 | energy kWh i',
  'sensor.energy_month | Energy this month | 41.2 | energy kWh i',
];

// ---- the house -----------------------------------------------------------------------

export function largeHouse(): Made {
  const b = new Builder();
  const cellar = b.floor('Cellar', -1);
  const ground = b.floor('Ground floor', 0);
  const first = b.floor('First floor', 1);
  const attic = b.floor('Attic floor', 2);

  const living = b.area('Living room', ground, { icon: 'mdi:sofa' });
  const dining = b.area('Dining room', ground, { icon: 'mdi:table-chair' });
  const kitchen = b.area('Kitchen', ground, { icon: 'mdi:silverware-fork-knife' });
  const hall = b.area('Entrance hall', ground, { icon: 'mdi:door' });
  const toilet = b.area('Guest toilet', ground);
  const study = b.area('Study', ground, { icon: 'mdi:desk' });
  const garage = b.area('Garage', ground, { icon: 'mdi:garage' });
  const landing = b.area('Landing', first);
  const bedroom = b.area('Bedroom', first, { icon: 'mdi:bed' });
  const dressing = b.area('Dressing room', first);
  const bath = b.area('Bathroom', first, { icon: 'mdi:shower' });
  const emma = b.area("Emma's room", first, { icon: 'mdi:teddy-bear' });
  const noah = b.area("Noah's room", first);
  const guest = b.area('Guest room', first);
  const loft = b.area('Loft', attic);
  const storage = b.area('Storage', attic);
  const laundry = b.area('Laundry room', cellar, { icon: 'mdi:washing-machine' });
  const boilerRoom = b.area('Boiler room', cellar, { icon: 'mdi:water-boiler' });
  const workshop = b.area('Workshop', cellar);
  const network = b.area('Network closet', cellar, { icon: 'mdi:server' });
  const gym = b.area('Gym', cellar);
  const terrace = b.area('Terrace', null, { icon: 'mdi:umbrella-beach' });
  const garden = b.area('Garden', null, { icon: 'mdi:flower' });
  const drive = b.area('Driveway', null);
  const apiary = b.area('Apiary', null);
  const pool = b.area('Pool', null, { icon: 'mdi:pool' });
  const shed = b.area('Shed', null);
  const well = b.area('Wine cellar', cellar, {
    temperature_entity_id: 'sensor.wine_climate_temperature',
    humidity_entity_id: 'sensor.wine_climate_humidity',
  });

  // ---- lights: Hue, one device per lamp, and a room of the bridge that is a service ----
  const lamps: Array<[string, string[]]> = [
    [living, ['Floor lamp', 'Sofa lamp', 'Bookcase', 'TV backlight', 'Ceiling 1', 'Ceiling 2', 'Ceiling 3']],
    [dining, ['Dining pendant', 'Sideboard']],
    [kitchen, ['Kitchen counter', 'Kitchen ceiling', 'Kitchen island']],
    [hall, ['Hall ceiling', 'Coat rack']],
    [study, ['Desk lamp', 'Study ceiling']],
    [landing, ['Landing']],
    [bedroom, ['Bedside left', 'Bedside right', 'Bedroom ceiling']],
    [dressing, ['Wardrobe']],
    [bath, ['Mirror', 'Bathroom ceiling']],
    [emma, ['Emma ceiling', 'Emma night light']],
    [noah, ['Noah ceiling', 'Noah desk']],
    [guest, ['Guest lamp']],
    [loft, ['Loft beam 1', 'Loft beam 2']],
    [terrace, ['Terrace wall left', 'Terrace wall right']],
    [garden, ['Path light 1', 'Path light 2', 'Path light 3', 'Tree spot']],
  ];
  lamps.forEach(([area, names], i) =>
    names.forEach((name, k) => {
      const look = (i + k) % 3 === 0 ? COLOR : (i + k) % 3 === 1 ? WHITE : DIM;
      b.device(name, area, HUE, [
        [`light.hue | | ${(i + k) % 2 ? 'on' : 'off'}`, { ...look, brightness: (i + k) % 2 ? 180 : null }],
        'sensor.zigbee_connectivity | Zigbee connectivity | connected | enum | diagnostic',
        'update.firmware | Firmware | off | firmware | config',
      ]);
    }),
  );
  for (const room of ['Living room', 'Kitchen', 'Bedroom', 'Garden'])
    b.service(
      room,
      ['hue', 'Signify Netherlands B.V.', 'Room'],
      [
        ['light.hue_grouped_light | | on', { ...COLOR, is_hue_group: true }],
        'scene.relax | Relax | unknown',
        'scene.energize | Energize | unknown',
        'scene.nightlight | Nightlight | unknown',
      ],
    );
  for (const [area, name] of [
    [hall, 'Hall motion'],
    [landing, 'Landing motion'],
    [garden, 'Garden motion'],
  ])
    b.device(
      name,
      area,
      ['hue', 'Signify Netherlands B.V.', 'Hue motion sensor'],
      [
        'binary_sensor.motion | Motion | off | motion',
        'sensor.temperature | Temperature | 18.4 | temperature °C m',
        'sensor.light_level | Illuminance | 12 | illuminance lx m',
        'sensor.battery | Battery | 100 | battery % m | diagnostic',
        'switch.motion_enabled | Motion sensor enabled | on | | config',
        'switch.light_enabled | Light sensor enabled | on | | config',
      ],
    );
  for (const [area, name] of [
    [living, 'Living room dimmer'],
    [bedroom, 'Bedroom dimmer'],
    [emma, 'Emma dimmer'],
  ])
    b.device(
      name,
      area,
      ['hue', 'Signify Netherlands B.V.', 'Hue dimmer switch'],
      [
        ...[1, 2, 3, 4].map((n) => `event.button_${n} | Button ${n} | 2026-12-23T20:01:00+00:00 | button`),
        'sensor.battery | Battery | 64 | battery % m | diagnostic',
      ],
    );

  // ---- Zigbee2MQTT --------------------------------------------------------------------
  const windows: Array<[string, string]> = [
    [living, 'Living room window left'],
    [living, 'Living room window right'],
    [dining, 'Dining window'],
    [kitchen, 'Kitchen window'],
    [toilet, 'Toilet window'],
    [study, 'Study window'],
    [bedroom, 'Bedroom window'],
    [bath, 'Bathroom window'],
    [emma, 'Emma window'],
    [noah, 'Noah window'],
    [guest, 'Guest window'],
    [loft, 'Loft skylight'],
    [laundry, 'Laundry window'],
  ];
  windows.forEach(([area, name], i) =>
    b.device(name, area, Z2M, contact('window', i === 7 ? 'on' : 'off', 40 + i * 4)),
  );
  for (const [area, name] of [
    [hall, 'Front door'],
    [living, 'Terrace door'],
    [kitchen, 'Kitchen door'],
    [garage, 'Garage side door'],
    [shed, 'Shed door'],
    [well, 'Wine cellar door'],
  ])
    b.device(name, area, Z2M, contact('door'));
  [living, dining, kitchen, hall, study, bedroom, bath, emma, noah, guest, loft, gym, storage].forEach(
    (area, i) => {
      const name = b.out.registries.areas[area].name;
      b.device(`${name} climate`, area, Z2M, climateSensor(19.5 + (i % 5) * 0.6, 41 + (i % 6) * 3));
    },
  );
  b.device('Wine climate', well, Z2M, climateSensor(12.4, 68));
  [toilet, dressing, bath, laundry, garage, storage, study].forEach((area) =>
    b.device(`${b.out.registries.areas[area].name} motion`, area, Z2M, motion()),
  );
  for (const [area, name, watt] of [
    [living, 'TV plug', 96],
    [living, 'Christmas tree', 22],
    [kitchen, 'Coffee machine', 0],
    [study, 'PC plug', 142],
    [workshop, 'Compressor', 0],
    [workshop, 'Table saw', 0],
    [gym, 'Treadmill', 1],
    [storage, 'Chest freezer plug', 74],
    [guest, 'Guest heater', 0],
  ] as Array<[string, string, number]>)
    b.device(name, area, ['mqtt', 'IKEA', 'TRETAKT smart plug'], plug(watt));
  [living, dining, study, bedroom, dressing, bath, emma, noah, guest, loft, gym].forEach((area, i) =>
    b.device(
      `${b.out.registries.areas[area].name} radiator`,
      area,
      ['mqtt', 'Bosch', 'Radiator thermostat II'],
      radiator(19 + (i % 4) * 0.5),
    ),
  );
  for (const [area, name] of [
    [laundry, 'Washer leak'],
    [kitchen, 'Sink leak'],
    [bath, 'Bath leak'],
    [boilerRoom, 'Boiler leak'],
  ])
    b.device(
      name,
      area,
      ['mqtt', 'Aqara', 'Water leak sensor T1'],
      [
        'binary_sensor.water_leak | Water leak | off | moisture',
        'binary_sensor.battery_low | Battery low | off | battery | diagnostic',
        ...zigbee(100),
      ],
    );
  for (const [area, name] of [
    [hall, 'Hall smoke detector'],
    [landing, 'Landing smoke detector'],
    [loft, 'Loft smoke detector'],
    [boilerRoom, 'Boiler room smoke detector'],
    [bedroom, 'Bedroom smoke detector'],
  ])
    b.device(
      name,
      area,
      ['zwave_js', 'First Alert', 'ZCOMBO'],
      [
        'binary_sensor.smoke | Smoke detected | off | smoke',
        'binary_sensor.co | Carbon monoxide detected | off | carbon_monoxide',
        'sensor.battery | Battery level | 100 | battery % m | diagnostic',
        'binary_sensor.low_battery | Low battery level | off | battery | diagnostic',
        'button.ping | Ping | unknown | | config',
        'sensor.node_status | Node status | asleep | | diagnostic',
      ],
    );
  b.device('Gas detector', boilerRoom, Z2M, ['binary_sensor.gas | Gas | off | gas', ...zigbee(null)]);
  b.device('Emma cube', emma, Z2M, [
    'sensor.action | Action | rotate_right',
    'event.action | Action | unknown',
    ...zigbee(55),
  ]);
  b.device(
    'Terrace awning',
    terrace,
    ['mqtt', 'Somfy', 'io'],
    [
      ['cover.awning | | closed | awning', { current_position: 0, supported_features: 15 }],
      'binary_sensor.wind | Wind alarm | off | problem',
    ],
  );

  // ---- Shelly: shutters, relays, and a three phase meter with a part per phase ----------
  [living, dining, kitchen, study, bedroom, emma, noah, guest].forEach((area, i) =>
    b.device(
      `${b.out.registries.areas[area].name} shutter`,
      area,
      ['shelly', 'Shelly', 'Shelly Plus 2PM'],
      shutter(i % 3 === 0 ? 100 : 40),
    ),
  );
  b.device(
    'Bedroom curtains',
    bedroom,
    ['switchbot', 'SwitchBot', 'Curtain 3'],
    [
      ['cover.curtain | | open | curtain', { current_position: 100, supported_features: 15 }],
      'sensor.battery | Battery | 82 | battery % m | diagnostic',
      'sensor.light_level | Light level | 4 | - Level m',
      'binary_sensor.calibration | Calibration | on | | diagnostic',
    ],
  );
  for (const [area, name, state] of [
    [toilet, 'Toilet fan', 'off'],
    [bath, 'Towel warmer', 'on'],
    [garage, 'Garage light', 'off'],
    [workshop, 'Workshop light', 'off'],
    [shed, 'Shed light', 'off'],
    [pool, 'Pool pump', 'on'],
    [pool, 'Pool light', 'off'],
    [garden, 'Fountain', 'off'],
    [drive, 'Driveway heating', 'off'],
  ])
    b.device(name, area, SHELLY, relay(state));
  const meter = b.device(
    'House meter',
    boilerRoom,
    ['shelly', 'Shelly', 'Shelly Pro 3EM'],
    [
      'sensor.total_power | Power | 2140 | power W m',
      'sensor.total_energy | Energy | 18211.4 | energy kWh i',
      'sensor.total_returned | Energy returned | 9120.7 | energy kWh i',
      'sensor.rssi | RSSI | -51 | signal_strength dBm m | diagnostic',
      'update.firmware | Firmware | on | firmware | config',
    ],
  );
  for (const phase of ['Phase A', 'Phase B', 'Phase C'])
    b.device(
      phase,
      null,
      ['shelly', 'Shelly', ''],
      [
        'sensor.power | Power | 713 | power W m',
        'sensor.voltage | Voltage | 231.4 | voltage V m',
        'sensor.current | Current | 3.2 | current A m',
        'sensor.power_factor | Power factor | 0.96 | power_factor - m',
        'sensor.energy | Energy | 6070.4 | energy kWh i',
      ],
      { parent_device_id: meter },
    );

  // ---- energy: solar, battery, grid, circuits, wallbox -----------------------------------
  b.device(
    'Solar inverter',
    storage,
    ['enphase_envoy', 'Enphase', 'Envoy'],
    [
      'sensor.current_power_production | Current power production | 3.42 | power kW m',
      'sensor.current_power_consumption | Current power consumption | 2.14 | power kW m',
      'sensor.daily_production | Energy production today | 11.8 | energy kWh i',
      'sensor.seven_days_production | Energy production last seven days | 88.1 | energy kWh',
      'sensor.lifetime_production | Lifetime energy production | 31.2 | energy MWh i',
      'sensor.lifetime_consumption | Lifetime energy consumption | 42.8 | energy MWh i',
    ],
  );
  for (let n = 1; n <= 18; n++)
    b.device(
      `Inverter ${120 + n}`,
      null,
      ['enphase_envoy', 'Enphase', 'IQ7'],
      [
        `sensor.inverter | | ${180 + n} | power W m`,
        'sensor.last_reported | Last reported | 2026-12-24T11:55:00+00:00 | timestamp | diagnostic',
      ],
    );
  b.device(
    'Home battery',
    boilerRoom,
    ['tesla_fleet', 'Tesla', 'Powerwall 3'],
    [
      'sensor.solar_power | Solar power | 3.42 | power kW m',
      'sensor.battery_power | Battery power | -0.9 | power kW m',
      'sensor.load_power | Load power | 2.14 | power kW m',
      'sensor.grid_power | Grid power | -0.38 | power kW m',
      'sensor.percentage_charged | Percentage charged | 78 | battery % m',
      'sensor.energy_left | Energy left | 10.5 | energy_storage kWh m',
      'sensor.grid_status | Grid status | on_grid | enum',
      'number.backup_reserve | Backup reserve | 20 | battery %',
      'select.operation_mode | Operation mode | autonomous',
      'switch.storm_watch | Storm watch | on',
      'sensor.version | Version | 24.44.0 | | diagnostic',
    ],
  );
  [
    'Oven circuit',
    'Hob circuit',
    'Dishwasher circuit',
    'Laundry circuit',
    'Heat pump circuit',
    'Workshop circuit',
    'Pool circuit',
    'Lights circuit',
    'Office circuit',
    'Server circuit',
    'Fridge circuit',
    'Sockets first floor',
  ].forEach((name, i) => b.device(name, boilerRoom, ['emporia_vue', 'Emporia', 'Vue 3'], circuit(i * 37)));
  b.device(
    'Smart meter',
    boilerRoom,
    ['dsmr', 'Landis+Gyr', ''],
    [
      'sensor.current_electricity_usage | Power consumption | 0.41 | power kW m',
      'sensor.current_electricity_delivery | Power production | 0 | power kW m',
      'sensor.electricity_used_tariff_1 | Energy consumption (tarif 1) | 8123.1 | energy kWh i',
      'sensor.electricity_used_tariff_2 | Energy consumption (tarif 2) | 9912.8 | energy kWh i',
      'sensor.electricity_delivered_tariff_1 | Energy production (tarif 1) | 2110.4 | energy kWh i',
      'sensor.gas_meter_reading | Gas consumption | 4812.7 | gas m³ i',
      'sensor.electricity_active_tariff | Active tariff | low',
      'sensor.short_power_failure_count | Short power failure count | 4 | | diagnostic',
      'sensor.long_power_failure_count | Long power failure count | 1 | | diagnostic',
    ],
  );
  b.device(
    'Water meter',
    boilerRoom,
    ['homewizard', 'HomeWizard', 'Watermeter'],
    [
      'sensor.active_liter_lpm | Water usage | 0 | volume_flow_rate L/min m',
      'sensor.total_liter_m3 | Total water usage | 812.33 | water m³ i',
      'sensor.wifi_strength | Wi-Fi strength | 82 | - % m | diagnostic',
    ],
  );
  b.device(
    'Wallbox',
    garage,
    ['easee', 'Easee', 'Charge'],
    [
      [
        'sensor.status | Status | charging | enum',
        { options: ['disconnected', 'awaiting_start', 'charging', 'completed', 'error'] },
      ],
      'sensor.power | Power | 7.3 | power kW m',
      'sensor.session_energy | Session energy | 12.4 | energy kWh i',
      'sensor.lifetime_energy | Lifetime energy | 4120.7 | energy kWh i',
      'binary_sensor.cable_locked | Cable locked | on | lock',
      'number.dynamic_limit | Dynamic charger limit | 16 | current A | config',
      'switch.is_enabled | Charger enabled | on | | config',
      'switch.smart_charging | Smart charging | off | | config',
      'binary_sensor.online | Online | on | connectivity | diagnostic',
    ],
  );

  // ---- ESPHome: what people build themselves ----------------------------------------------
  [living, bedroom, study, emma].forEach((area, i) =>
    b.device(`${b.out.registries.areas[area].name} air`, area, ESP, multisensor(620 + i * 210)),
  );
  b.device('Boiler', boilerRoom, ESP, [
    'sensor.flow_temperature | Flow temperature | 54.2 | temperature °C m',
    'sensor.return_temperature | Return temperature | 43.9 | temperature °C m',
    'sensor.dhw_temperature | Hot water temperature | 51.0 | temperature °C m',
    'sensor.outdoor_temperature | Outdoor temperature | 4.1 | temperature °C m',
    'sensor.pressure | System pressure | 1.6 | pressure bar m',
    'sensor.modulation | Burner modulation | 32 | - % m',
    'binary_sensor.flame | Burner | on | heat',
    'binary_sensor.fault | Fault | off | problem',
    'binary_sensor.pump | Circulation pump | on | running',
    'switch.dhw_boost | Hot water boost | off',
    'number.flow_setpoint | Flow setpoint | 55 | temperature °C | config',
    'sensor.wifi_signal | WiFi signal | -63 | signal_strength dBm m | diagnostic',
  ]);
  b.device('Oil tank', boilerRoom, ESP, [
    'sensor.level | Level | 47 | - % m',
    'sensor.volume | Volume | 1410 | volume_storage L m',
    'sensor.distance | Distance | 81 | distance cm m | diagnostic',
    'sensor.wifi_signal | WiFi signal | -70 | signal_strength dBm m | diagnostic',
  ]);
  b.device('Rainwater cistern', garden, ESP, [
    'sensor.fill | Fill level | 71 | - % m',
    'sensor.volume | Volume | 3560 | volume_storage L m',
    'binary_sensor.pump | Pump | off | running',
  ]);
  b.device(
    'Propane tank',
    garden,
    ['mopeka', 'Mopeka', 'Pro Check'],
    [
      'sensor.tank_level | Tank level | 38 | - % m',
      'sensor.temperature | Temperature | 5.2 | temperature °C m',
      'sensor.battery | Battery | 91 | battery % m | diagnostic',
      'sensor.reading_quality | Reading quality | 100 | - % m | diagnostic',
    ],
  );
  b.device('Sump pump', laundry, ESP, [
    'sensor.water_level | Water level | 11.8 | distance cm m',
    'sensor.backup_battery | Backup battery | 100 | battery % m',
    'binary_sensor.pump_running | Pump | off | running',
    'binary_sensor.high_water | High water | off | moisture',
    'sensor.cycles_today | Cycles today | 14 | - cycles i',
    'sensor.power | Power | 0.6 | power W m',
    'sensor.wifi_signal | WiFi signal | -66 | signal_strength dBm m | diagnostic',
  ]);
  b.device('Water softener', boilerRoom, ESP, [
    'sensor.salt_level | Salt level | 62 | - % m',
    'sensor.days_left | Days left | 41 | duration d m',
  ]);
  b.device(
    'Generator',
    shed,
    ['genmon', 'Generac', 'Guardian 22kW'],
    [
      'sensor.engine_state | Status | Standby',
      'sensor.switch_state | Switch state | Auto',
      'sensor.battery_voltage | Battery voltage | 13.4 | voltage V m',
      'sensor.run_hours | Run hours | 142.7 | duration h i',
      'sensor.fuel_level | Fuel level | 84 | - % m',
      'sensor.output_voltage | Output voltage | 0 | voltage V m',
      'sensor.next_exercise | Next exercise | 2026-12-30T14:00:00+00:00 | timestamp',
      'sensor.last_run | Last run | 2026-12-23T14:00:00+00:00 | timestamp',
      'binary_sensor.alarm | Alarm | off | problem',
      'button.start | Start | unknown',
      'button.stop | Stop | unknown',
    ],
  );
  for (const n of [1, 2, 3])
    b.device(`Hive ${n}`, apiary, ESP, [
      `sensor.weight | Weight | ${38 + n * 3.1} | weight kg m`,
      'sensor.brood_temperature | Brood temperature | 34.6 | temperature °C m',
      'sensor.humidity | Humidity | 61 | humidity % m',
      'sensor.battery | Battery | 77 | battery % m | diagnostic',
    ]);

  // ---- climate, water, air ---------------------------------------------------------------
  b.device(
    'Hall thermostat',
    hall,
    ['ecobee', 'ecobee', 'Smart Thermostat Premium'],
    [
      [
        'climate.thermostat | | heat_cool',
        {
          hvac_modes: ['heat_cool', 'heat', 'cool', 'off'],
          fan_modes: ['auto', 'on'],
          preset_modes: ['Home', 'Away', 'Sleep'],
          current_temperature: 20.9,
          target_temp_low: 20,
          target_temp_high: 25,
          min_temp: 7,
          max_temp: 35,
          supported_features: 411,
        },
      ],
      'sensor.temperature | Temperature | 20.9 | temperature °C m',
      'sensor.humidity | Humidity | 44 | humidity % m',
      'binary_sensor.occupancy | Occupancy | on | occupancy',
      'number.fan_min_on_time | Fan minimum on time | 5 | duration min | config',
      'switch.aux_heat | Auxiliary heat only | off | | config',
    ],
  );
  b.device(
    'Bedroom AC',
    bedroom,
    ['daikin', 'Daikin', 'Emura'],
    [
      [
        'climate.ac | | off',
        {
          hvac_modes: ['off', 'heat', 'cool', 'dry', 'fan_only', 'heat_cool'],
          fan_modes: ['auto', 'silence', '1', '2', '3'],
          swing_modes: ['off', 'vertical'],
          current_temperature: 20.5,
          temperature: 21,
          min_temp: 10,
          max_temp: 32,
          supported_features: 425,
        },
      ],
      'sensor.inside_temperature | Inside temperature | 20.5 | temperature °C m',
      'sensor.outside_temperature | Outside temperature | 4 | temperature °C m',
      'sensor.energy_consumption | Energy consumption | 211.2 | energy kWh i',
      'switch.streamer | Streamer | off',
    ],
  );
  b.device(
    'Heat pump boiler',
    boilerRoom,
    ['ariston', 'Ariston', 'Nuos'],
    [
      [
        'water_heater.boiler | | heat_pump',
        {
          current_temperature: 51,
          temperature: 55,
          min_temp: 40,
          max_temp: 62,
          supported_features: 11,
          operation_list: ['off', 'eco', 'heat_pump', 'electric'],
        },
      ],
      'sensor.average_showers | Average showers | 4 | - - m',
      'sensor.energy | Energy | 912 | energy kWh i',
    ],
  );
  b.device(
    'Living room purifier',
    living,
    ['vesync', 'Levoit', 'Core 400S'],
    [
      ['fan.purifier | | on', { percentage: 25, preset_modes: ['auto', 'sleep'], supported_features: 57 }],
      'sensor.pm25 | PM2.5 | 6 | pm25 µg/m³ m',
      'sensor.air_quality | Air quality | excellent',
      'sensor.filter_life | Filter lifetime | 71 | - % m | diagnostic',
      'switch.display | Display | on | | config',
      'lock.child_lock | Child lock | unlocked | | config',
    ],
  );
  b.device(
    'Bedroom purifier',
    bedroom,
    ['mqtt', 'IKEA', 'STARKVIND'],
    [
      ['fan.purifier | | on', { percentage: 30, preset_modes: ['auto'], supported_features: 57 }],
      'sensor.pm25 | PM25 | 4 | pm25 µg/m³ m',
      'sensor.filter_age | Filter age | 61200 | duration min m',
      'binary_sensor.replace_filter | Replace filter | off | problem',
      'switch.led_enable | LED enable | on | | config',
      ...zigbee(null),
    ],
  );
  b.device(
    'Bedroom fan',
    bedroom,
    ['bond', 'Hunter', 'Dempsey'],
    [
      ['fan.ceiling | | off', { percentage: 0, supported_features: 53 }],
      ['light.ceiling | Light | off', DIM],
    ],
  );
  b.device(
    'Loft fan',
    loft,
    ['bond', 'Hunter', 'Dempsey'],
    [
      ['fan.ceiling | | off', { percentage: 0, supported_features: 53 }],
      ['light.ceiling | Light | off', ONOFF],
    ],
  );
  b.device(
    'Cellar dehumidifier',
    laundry,
    ['tuya', 'Tuya', ''],
    [
      [
        'humidifier.dehumidifier | | on | dehumidifier',
        { min_humidity: 35, max_humidity: 70, humidity: 50, current_humidity: 58, supported_features: 0 },
      ],
      'sensor.humidity | Humidity | 58 | humidity % m',
      'binary_sensor.tank_full | Tank full | off | problem',
      'select.countdown | Countdown | cancel | | config',
    ],
  );

  // ---- machines ----------------------------------------------------------------------------
  b.device(
    'Washing machine',
    laundry,
    ['miele', 'Miele', 'WCI870'],
    miele('in_use', ['sensor.spin_speed | Spin speed | 1400 | - rpm']),
  );
  b.device('Tumble dryer', laundry, ['miele', 'Miele', 'TCJ690'], miele('off'));
  b.device(
    'Dishwasher',
    kitchen,
    ['home_connect', 'Bosch', 'SMV6'],
    [
      [
        'sensor.operation_state | Operation state | run | enum',
        {
          options: [
            'inactive',
            'ready',
            'delayedstart',
            'run',
            'pause',
            'actionrequired',
            'finished',
            'error',
            'aborting',
          ],
        },
      ],
      'binary_sensor.door | Door | off | door',
      'sensor.program_progress | Program progress | 61 | - % m',
      'sensor.program_finish_time | Program finish time | 2026-12-24T12:52:00+00:00 | timestamp',
      'select.active_program | Active program | dishcare_dishwasher_program_eco_50',
      'switch.power | Power | on | switch',
      'switch.child_lock | Child lock | off | | config',
      'binary_sensor.connectivity | Connectivity | on | connectivity | diagnostic',
      'button.stop_program | Stop program | unknown',
    ],
  );
  b.device(
    'Oven',
    kitchen,
    ['miele', 'Miele', 'H7860'],
    miele('off', [
      'sensor.temperature | Temperature | 22 | temperature °C m',
      'sensor.target_temperature | Target temperature | 180 | temperature °C',
    ]),
  );
  b.device(
    'Refrigerator',
    kitchen,
    ['smartthings', 'Samsung', 'RF9000'],
    [
      'sensor.fridge_temperature | Fridge temperature | 4 | temperature °C m',
      'sensor.freezer_temperature | Freezer temperature | -18 | temperature °C m',
      'binary_sensor.fridge_door | Fridge door | off | door',
      'binary_sensor.freezer_door | Freezer door | off | door',
      'sensor.power | Power | 41 | power W m',
      'sensor.energy | Energy | 812.1 | energy kWh i',
      'switch.ice_maker | Ice maker | on',
      'switch.power_cool | Power cool | off',
      'number.fridge_setpoint | Fridge temperature | 4 | temperature °C',
    ],
  );
  b.device(
    'Robot',
    living,
    ['roborock', 'Roborock', 'S8 Pro Ultra'],
    [
      [
        'vacuum.robot | | docked',
        {
          fan_speed: 'balanced',
          fan_speed_list: ['quiet', 'balanced', 'turbo', 'max'],
          supported_features: 30524,
        },
      ],
      'sensor.status | Status | charging | enum | diagnostic',
      'sensor.battery | Battery | 100 | battery % m | diagnostic',
      'sensor.cleaning_time | Cleaning time | 42 | duration min | diagnostic',
      'sensor.cleaning_area | Cleaning area | 61.2 | area m² | diagnostic',
      'sensor.total_cleaning_time | Total cleaning time | 211 | duration h i | diagnostic',
      'sensor.main_brush_time_left | Main brush time left | 189 | duration h | diagnostic',
      'sensor.side_brush_time_left | Side brush time left | 89 | duration h | diagnostic',
      'sensor.filter_time_left | Filter time left | 61 | duration h | diagnostic',
      'sensor.sensor_time_left | Sensor time left | 12 | duration h | diagnostic',
      'sensor.last_clean_begin | Last clean begin | 2026-12-23T10:00:00+00:00 | timestamp | diagnostic',
      'sensor.last_clean_end | Last clean end | 2026-12-23T10:42:00+00:00 | timestamp | diagnostic',
      'sensor.vacuum_error | Vacuum error | none | enum | diagnostic',
      'binary_sensor.mop_attached | Mop attached | on | connectivity | diagnostic',
      'binary_sensor.water_shortage | Water shortage | off | problem | diagnostic',
      'binary_sensor.charging | Charging | on | battery_charging | diagnostic',
      'select.mop_mode | Mop mode | standard | | config',
      'select.mop_intensity | Mop intensity | medium | | config',
      'number.volume | Volume | 60 | - % | config',
      'switch.child_lock | Child lock | off | | config',
      'switch.dnd | Do not disturb | on | | config',
      'time.dnd_begin | Do not disturb begin | 22:00:00 | | config',
      'image.map | Ground floor | 2026-12-23T10:42:00+00:00',
      'button.reset_main_brush | Reset main brush consumable | unknown | | config',
    ],
  );
  b.device(
    'Mower',
    garden,
    ['husqvarna_automower', 'Husqvarna', 'Automower 430X'],
    [
      ['lawn_mower.mower | | docked', { supported_features: 7 }],
      'sensor.battery | Battery | 98 | battery % m',
      'sensor.mode | Mode | main_area | enum',
      'sensor.next_start | Next start | 2027-03-24T09:00:00+00:00 | timestamp',
      'sensor.error | Error | no_error | enum',
      'sensor.total_cutting_time | Total cutting time | 1204 | duration h i | diagnostic',
      'binary_sensor.charging | Charging | off | battery_charging',
      'number.cutting_height | Cutting height | 4 | | config',
      'device_tracker.position | Position | home',
      'switch.schedule | Enable schedule | on',
    ],
  );
  b.device(
    '3D printer',
    workshop,
    ['bambu_lab', 'Bambu Lab', 'X1C'],
    [
      'sensor.print_status | Print status | running | enum',
      'sensor.print_progress | Print progress | 41 | - %',
      'sensor.remaining_time | Remaining time | 73 | duration min',
      'sensor.end_time | End time | 2026-12-24T13:13:00+00:00 | timestamp',
      'sensor.nozzle_temperature | Nozzle temperature | 218 | temperature °C m',
      'sensor.bed_temperature | Bed temperature | 55 | temperature °C m',
      'sensor.current_layer | Current layer | 114',
      'camera.chamber | Camera | idle',
      ['light.chamber | Chamber light | on', ONOFF],
      'button.pause | Pause printing | unknown',
      'button.stop | Stop printing | unknown',
      'fan.aux | Aux fan | off',
    ],
  );
  b.device(
    'Printer',
    study,
    ['brother', 'Brother', 'MFC-L3770CDW'],
    [
      'sensor.status | Status | idle | enum | diagnostic',
      'sensor.black_toner_remaining | Black toner remaining | 61 | - % m | diagnostic',
      'sensor.cyan_toner_remaining | Cyan toner remaining | 43 | - % m | diagnostic',
      'sensor.magenta_toner_remaining | Magenta toner remaining | 45 | - % m | diagnostic',
      'sensor.yellow_toner_remaining | Yellow toner remaining | 38 | - % m | diagnostic',
      'sensor.page_counter | Page counter | 4210 | - pages t | diagnostic',
      'sensor.last_restart | Last restart | 2026-12-01T06:00:00+00:00 | timestamp | diagnostic',
    ],
  );

  // ---- cars ----------------------------------------------------------------------------------
  b.device(
    'Model Y',
    drive,
    ['tesla_fleet', 'Tesla', 'Model Y'],
    [
      'sensor.charge_state_battery_level | Battery level | 64 | battery % m',
      'sensor.charge_state_battery_range | Battery range | 311 | distance km m',
      [
        'sensor.charge_state_charging_state | Charging | disconnected | enum',
        { options: ['starting', 'charging', 'stopped', 'complete', 'disconnected', 'no_power'] },
      ],
      'sensor.charge_state_charger_power | Charger power | 0 | power kW m',
      'sensor.charge_state_charge_rate | Charge rate | 0 | speed km/h m',
      'sensor.charge_state_minutes_to_full_charge | Time to full charge | unknown | timestamp',
      'sensor.charge_state_usable_battery_level | Usable battery level | 63 | battery % m',
      'sensor.vehicle_state_odometer | Odometer | 31244 | distance km i',
      'sensor.vehicle_state_tpms_pressure_fl | Tire pressure front left | 2.9 | pressure bar m',
      'sensor.vehicle_state_tpms_pressure_fr | Tire pressure front right | 2.9 | pressure bar m',
      'sensor.vehicle_state_tpms_pressure_rl | Tire pressure rear left | 2.8 | pressure bar m',
      'sensor.vehicle_state_tpms_pressure_rr | Tire pressure rear right | 2.9 | pressure bar m',
      'sensor.climate_state_inside_temp | Inside temperature | 9.2 | temperature °C m',
      'sensor.climate_state_outside_temp | Outside temperature | 4 | temperature °C m',
      'sensor.drive_state_speed | Speed | 0 | speed km/h m',
      'sensor.drive_state_shift_state | Shift state | p | enum',
      'sensor.drive_state_active_route_destination | Destination | unknown',
      'binary_sensor.state | Status | on | connectivity',
      'binary_sensor.charge_state_conn_charge_cable | Charge cable | off | connectivity',
      'binary_sensor.vehicle_state_df | Front driver door | off | door',
      'binary_sensor.vehicle_state_pf | Front passenger door | off | door',
      'binary_sensor.vehicle_state_dr | Rear driver door | off | door',
      'binary_sensor.vehicle_state_pr | Rear passenger door | off | door',
      'binary_sensor.vehicle_state_fd_window | Front driver window | off | window',
      'binary_sensor.vehicle_state_fp_window | Front passenger window | off | window',
      'binary_sensor.vehicle_state_is_user_present | User present | off | presence',
      'binary_sensor.vehicle_state_tpms_soft_warning_fl | Tire pressure warning front left | off | problem | diagnostic',
      'lock.vehicle_state_locked | Lock | locked',
      'lock.charge_state_charge_port_latch | Charge cable lock | unlocked',
      [
        'climate.driver_temp | Climate | off',
        {
          hvac_modes: ['heat_cool', 'off'],
          current_temperature: 9.2,
          temperature: 21,
          supported_features: 401,
        },
      ],
      [
        'cover.charge_state_charge_port_door_open | Charge port door | closed | door',
        { supported_features: 3 },
      ],
      ['cover.vehicle_state_ft | Frunk | closed | door', { supported_features: 1 }],
      ['cover.vehicle_state_rt | Trunk | closed | door', { supported_features: 3 }],
      ['cover.windows | Vent windows | closed | window', { supported_features: 3 }],
      'switch.charge_state_user_charge_enable_request | Charge | off | switch',
      'switch.vehicle_state_sentry_mode | Sentry mode | off | switch',
      'number.charge_state_charge_limit_soc | Charge limit | 80 | battery %',
      'number.charge_state_charge_current_request | Charge current | 16 | current A',
      'select.climate_state_seat_heater_left | Seat heater front left | off',
      'select.climate_state_seat_heater_right | Seat heater front right | off',
      'button.flash_lights | Flash lights | unknown',
      'button.honk | Honk horn | unknown',
      'button.homelink | HomeLink | unknown',
      'button.enable_keyless_driving | Keyless driving | unknown',
      'button.wake | Wake | unknown',
      'media_player.media | Media player | idle | speaker',
      'device_tracker.location | Location | home',
      'update.software | Update | off',
    ],
  );
  b.device(
    'X5',
    drive,
    ['bmw_connected_drive', 'BMW', 'X5 xDrive45e'],
    [
      'sensor.remaining_battery_percent | Remaining battery percent | 41 | battery % m',
      'sensor.remaining_fuel | Remaining fuel | 38 | volume_storage L m',
      'sensor.remaining_fuel_percent | Remaining fuel percent | 55 | - % m',
      'sensor.remaining_range_total | Remaining range total | 512 | distance km m',
      'sensor.remaining_range_electric | Remaining range electric | 32 | distance km m',
      'sensor.mileage | Mileage | 61240 | distance km i',
      [
        'sensor.charging_status | Charging status | not_charging | enum',
        { options: ['default', 'charging', 'error', 'not_charging', 'plugged_in'] },
      ],
      'sensor.charging_end_time | Charging end time | unknown | timestamp',
      'binary_sensor.lids | Lids | off | opening',
      'binary_sensor.windows | Windows | off | opening',
      'binary_sensor.door_lock_state | Door lock state | off | lock',
      'binary_sensor.condition_based_services | Condition based services | off | problem',
      'lock.lock | Lock | locked',
      'button.light_flash | Flash lights | unknown',
      'button.activate_air_conditioning | Activate air conditioning | unknown',
      'button.find_vehicle | Find vehicle | unknown',
      'device_tracker.car | | home',
      'image.front | Front view | 2026-12-24T08:00:00+00:00',
    ],
  );

  // ---- doors that open by themselves, locks, alarm ----------------------------------------------
  b.device('Garage door', garage, ESP, [
    ['cover.garage | | closed | garage', { supported_features: 15, current_position: 0 }],
    ['light.opener | Light | off', ONOFF],
    'binary_sensor.obstruction | Obstruction | off | problem',
    'binary_sensor.motion | Motion | off | motion',
    'lock.remotes | Lock remotes | unlocked | | config',
    'sensor.openings | Openings | 9122 | - - i | diagnostic',
  ]);
  b.device('Driveway gate', drive, SHELLY, [
    ['cover.gate | | closed | gate', { supported_features: 11 }],
    'binary_sensor.input | Input | off | power | diagnostic',
  ]);
  for (const [area, name] of [
    [hall, 'Front door lock'],
    [kitchen, 'Kitchen door lock'],
    [garage, 'Side door lock'],
  ])
    b.device(
      name,
      area,
      ['zwave_js', 'Yale', 'Assure 2'],
      [
        ['lock.lock | | locked', { supported_features: 0 }],
        'sensor.battery | Battery level | 71 | battery % m | diagnostic',
        'sensor.user_id | Last user | 3 | | diagnostic',
        'binary_sensor.tamper | Tampering | off | tamper | diagnostic',
        'button.ping | Ping | unknown | | config',
      ],
    );
  b.device(
    'Alarm',
    hall,
    ['alarmo', 'nielsfaber', 'Alarmo'],
    [['alarm_control_panel.alarmo | | disarmed', { supported_features: 63, code_format: 'number' }]],
  );

  // ---- players ------------------------------------------------------------------------------------
  [living, kitchen, dining, bedroom, bath, study, terrace, gym].forEach((area, i) =>
    b.device(
      b.out.registries.areas[area].name,
      area,
      ['sonos', 'Sonos', 'Era 100'],
      speaker(i === 1 ? 'playing' : 'paused'),
    ),
  );
  b.device(
    'Apple TV',
    living,
    ['apple_tv', 'Apple', 'Apple TV 4K'],
    [['media_player.tv | | standby', { supported_features: 448439 }], 'remote.tv | | on'],
  );
  b.device(
    'Living room TV',
    living,
    ['webostv', 'LG', 'OLED65C3'],
    [['media_player.webostv | | off | tv', { supported_features: 23997 }]],
  );

  // ---- cameras --------------------------------------------------------------------------------------
  for (const [area, name] of [
    [drive, 'Driveway camera'],
    [garden, 'Garden camera'],
    [terrace, 'Terrace camera'],
    [hall, 'Doorbell'],
    [pool, 'Pool camera'],
    [shed, 'Shed camera'],
  ])
    b.device(name, area, ['frigate', 'Frigate', '0.17'], frigateCamera());
  b.service(
    'Frigate',
    ['frigate', 'Frigate', '0.17'],
    [
      'sensor.detection_fps | Detection FPS | 6 | - fps m | diagnostic',
      'sensor.coral_inference_speed | Coral inference speed | 9.1 | - ms m | diagnostic',
      'sensor.frigate_cpu_usage | Frigate CPU usage | 21 | - % m | diagnostic',
      'sensor.frigate_memory_usage | Frigate memory usage | 12 | - % m | diagnostic',
      'sensor.status | Status | running | | diagnostic',
      'sensor.uptime | Uptime | 712331 | duration s | diagnostic',
      'update.server | Server | off | | diagnostic',
    ],
  );

  // ---- network and servers ----------------------------------------------------------------------------
  b.device(
    'Dream Machine',
    network,
    ['unifi', 'Ubiquiti', 'UDM-SE'],
    [
      ...accessPoint(61),
      'sensor.wan_download | WAN download | 14.2 | data_rate Mbit/s m',
      'sensor.wan_upload | WAN upload | 3.1 | data_rate Mbit/s m',
      'sensor.wan_latency | Google WAN latency | 11 | duration ms m | diagnostic',
      'sensor.device_temperature | CPU temperature | 61 | temperature °C m | diagnostic',
    ],
  );
  [
    [network, 'Switch 24 PoE'],
    [living, 'AP Living room'],
    [landing, 'AP First floor'],
    [garage, 'AP Garage'],
    [loft, 'AP Loft'],
  ].forEach(([area, name], i) => b.device(name, area, ['unifi', 'Ubiquiti', 'U7 Pro'], accessPoint(7 + i)));
  for (let n = 1; n <= 104; n++)
    b.device(
      `Client ${n}`,
      null,
      ['unifi', '', ''],
      [
        `device_tracker.client | | ${n % 3 ? 'home' : 'not_home'}`,
        ...(n % 4 === 0 ? ['switch.block | Block | on | switch | config'] : []),
      ],
    );
  b.device(
    'DiskStation',
    network,
    ['synology_dsm', 'Synology', 'DS923+'],
    [
      'sensor.cpu_total_load | CPU utilization (total) | 12 | - % m',
      'sensor.memory_real_usage | Memory usage (real) | 34 | - % m',
      'sensor.network_down | Download throughput | 210.4 | data_rate kB/s m',
      'sensor.network_up | Upload throughput | 1820.1 | data_rate kB/s m',
      'sensor.temperature | Temperature | 41 | temperature °C m | diagnostic',
      'sensor.uptime | Last boot | 2026-10-03T03:11:00+00:00 | timestamp | diagnostic',
      'binary_sensor.security_status | Security status | off | safety | diagnostic',
      'button.reboot | Restart | unknown | restart | config',
      'button.shutdown | Shutdown | unknown | | config',
      'update.dsm | DSM update | off | | config',
    ],
  );
  b.device(
    'DiskStation (Volume 1)',
    network,
    ['synology_dsm', 'Synology', 'DS923+'],
    [
      'sensor.volume_status | Status | normal',
      'sensor.volume_size_used | Used space | 11.3 | data_size TB m',
      'sensor.volume_percentage_used | Volume used | 61.4 | - % m',
      'sensor.volume_disk_temp_avg | Average disk temp | 37 | temperature °C m | diagnostic',
    ],
  );
  for (const n of [1, 2, 3, 4])
    b.device(
      `DiskStation (Drive ${n})`,
      network,
      ['synology_dsm', 'Seagate', 'IronWolf 8 TB'],
      [
        'sensor.disk_status | Status | normal | | diagnostic',
        `sensor.disk_temp | Temperature | ${35 + n} | temperature °C m | diagnostic`,
        'binary_sensor.disk_exceed_bad_sector_thr | Exceeded max bad sectors | off | safety | diagnostic',
        'binary_sensor.disk_below_remain_life_thr | Below min remaining life | off | safety | diagnostic',
      ],
    );
  for (const [name, cpu] of [
    ['pve1', 9],
    ['pve2', 22],
    ['pve3', 4],
  ] as Array<[string, number]>)
    b.device(
      name,
      network,
      ['proxmoxve', 'Proxmox', 'Node'],
      [
        'binary_sensor.status | Status | on | running',
        `sensor.cpu | CPU usage | ${cpu} | - % m`,
        'sensor.memory | Memory usage | 47.1 | - % m',
        'sensor.disk | Disk usage | 38.2 | - % m',
        'sensor.uptime | Uptime | 2026-09-14T01:00:00+00:00 | timestamp | diagnostic',
        'button.reboot | Reboot | unknown | restart | config',
        'button.shutdown | Shutdown | unknown | | config',
      ],
    );
  [
    'adguard',
    'vaultwarden',
    'jellyfin',
    'immich',
    'paperless',
    'nextcloud',
    'grafana',
    'mosquitto',
    'gitea',
  ].forEach((name, i) =>
    b.device(
      name,
      null,
      ['proxmoxve', 'Proxmox', 'Container'],
      [
        `binary_sensor.status | Status | ${i === 6 ? 'off' : 'on'} | running`,
        `sensor.cpu | CPU usage | ${1 + i} | - % m`,
        'sensor.memory | Memory usage | 21 | - % m',
        'sensor.disk | Disk usage | 44 | - % m',
        'button.start | Start | unknown | | config',
        'button.stop | Stop | unknown | | config',
        'button.restart | Restart | unknown | restart | config',
      ],
    ),
  );
  b.device(
    'UPS',
    network,
    ['nut', 'APC', 'Back-UPS Pro 1500'],
    [
      'sensor.ups_status_display | Status | Online',
      'sensor.battery_charge | Battery charge | 100 | battery % m',
      'sensor.ups_load | Load | 21 | - % m',
      'sensor.battery_runtime | Battery runtime | 2610 | duration s m',
      'sensor.input_voltage | Input voltage | 230 | voltage V m | diagnostic',
      'sensor.ups_status | Status data | OL | | diagnostic',
    ],
  );
  b.device(
    'Starlink',
    garden,
    ['starlink', 'SpaceX', 'rev4'],
    [
      'sensor.ping | Ping | 31 | duration ms m',
      'sensor.downlink_throughput | Downlink throughput | 41.2 | data_rate Mbit/s m',
      'sensor.uplink_throughput | Uplink throughput | 3.1 | data_rate Mbit/s m',
      'sensor.ping_drop_rate | Ping drop rate | 0.1 | - % m',
      'sensor.azimuth | Azimuth | 14 | - ° m | diagnostic',
      'sensor.elevation | Elevation | 68 | - ° m | diagnostic',
      'binary_sensor.connection | Connection | on | connectivity | diagnostic',
      'binary_sensor.obstructed | Obstructed | off | problem | diagnostic',
      'binary_sensor.update | Update | off | update | diagnostic',
      'binary_sensor.roaming | Roaming mode | off | | diagnostic',
      'switch.stowed | Stowed | off | switch',
      'button.reboot | Restart | unknown | restart | diagnostic',
      'device_tracker.device_location | Device location | home | | diagnostic',
    ],
  );
  b.service(
    'SpeedTest',
    ['speedtestdotnet', 'Ookla', ''],
    [
      'sensor.ping | Ping | 12.1 | duration ms m',
      'sensor.download | Download | 812.4 | data_rate Mbit/s m',
      'sensor.upload | Upload | 98.1 | data_rate Mbit/s m',
    ],
  );
  b.device(
    'FRITZ!Box 7590',
    study,
    ['fritz', 'AVM', 'FRITZ!Box 7590'],
    [
      'binary_sensor.is_connected | Connection | on | connectivity | diagnostic',
      'binary_sensor.is_linked | Link | on | plug | diagnostic',
      'sensor.kb_s_received | Download throughput | 1210.2 | data_rate kB/s m',
      'sensor.kb_s_sent | Upload throughput | 88.4 | data_rate kB/s m',
      'sensor.external_ip | External IP | 203.0.113.7',
      'sensor.gb_received | GB received | 812.1 | data_size GB i',
      'sensor.device_uptime | Last restart | 2026-12-01T03:00:00+00:00 | timestamp | diagnostic',
      'switch.wifi | Wi-Fi | on | | config',
      'switch.wifi_guest | Wi-Fi guest | off | | config',
    ],
  );

  // ---- outside ------------------------------------------------------------------------------------------
  b.device(
    'Weather station',
    garden,
    ['ecowitt', 'Ecowitt', 'GW2000'],
    [
      'sensor.outdoor_temperature | Outdoor temperature | 4.2 | temperature °C m',
      'sensor.feels_like | Feels like temperature | 1.1 | temperature °C m',
      'sensor.dewpoint | Dewpoint | 1.9 | temperature °C m',
      'sensor.outdoor_humidity | Humidity | 84 | humidity % m',
      'sensor.wind_speed | Wind speed | 14.2 | wind_speed km/h m',
      'sensor.wind_gust | Wind gust | 27.7 | wind_speed km/h m',
      'sensor.wind_direction | Wind direction | 231 | wind_direction °',
      'sensor.solar_radiation | Solar radiation | 88 | irradiance W/m² m',
      'sensor.uv_index | UV index | 1 | - - m',
      'sensor.rain_rate | Rain rate | 0 | precipitation_intensity mm/h m',
      'sensor.daily_rain | Daily rain | 2.4 | precipitation mm i',
      'sensor.absolute_pressure | Absolute pressure | 1002 | atmospheric_pressure hPa m',
      'sensor.relative_pressure | Relative pressure | 1016 | atmospheric_pressure hPa m',
    ],
  );
  for (const [area, name] of [
    [garden, 'Tomato bed'],
    [garden, 'Lawn soil'],
    [terrace, 'Olive tree'],
  ])
    b.device(
      name,
      area,
      ['ecowitt', 'Ecowitt', 'WH51'],
      [
        'sensor.soil_moisture | Soil moisture | 38 | moisture % m',
        'sensor.battery | Battery | 1.4 | voltage V m | diagnostic',
      ],
    );
  b.device(
    'Irrigation',
    garden,
    ['opensprinkler', 'OpenSprinkler', '3.2'],
    [
      ...['Front lawn', 'Back lawn', 'Hedge', 'Roses', 'Vegetables', 'Greenhouse'].map(
        (zone, i) => `switch.station_${i} | ${zone} | ${i === 1 ? 'on' : 'off'}`,
      ),
      'sensor.time_left | Time left | 2026-12-24T12:21:00+00:00 | timestamp',
      'binary_sensor.rain_delay | Rain delay active | off',
      'sensor.water_level | Water level | 80 | - % m',
      'switch.enabled | Enabled | on | | config',
    ],
  );
  b.device(
    'Pool heat pump',
    pool,
    ['mqtt', 'Zodiac', 'Z400'],
    [
      [
        'climate.pool | | heat',
        {
          hvac_modes: ['off', 'heat'],
          current_temperature: 24.1,
          temperature: 27,
          min_temp: 10,
          max_temp: 32,
          supported_features: 385,
        },
      ],
      'sensor.water_temperature | Water temperature | 24.1 | temperature °C m',
      'sensor.ph | pH | 7.2 | ph - m',
      'sensor.orp | ORP | 690 | - mV m',
      'sensor.salt | Salt | 3.4 | - g/L m',
    ],
  );
  b.device('Aquarium', living, ESP, [
    'sensor.water_temperature | Water temperature | 25.1 | temperature °C m',
    'switch.heater | Heater | on',
    'switch.light | Light | on',
    'switch.filter | Filter | on',
    'binary_sensor.water_low | Water low | off | problem',
  ]);

  // ---- phones, tablets --------------------------------------------------------------------------------------
  ["Anna's iPhone", "Ben's Pixel", "Emma's iPhone", "Noah's iPhone", 'Wall tablet', 'iPad'].forEach(
    (name, i) =>
      b.device(
        name,
        i === 4 ? hall : null,
        ['mobile_app', i === 1 ? 'Google' : 'Apple', ''],
        phone(30 + i * 11),
      ),
  );

  // ---- Home Assistant itself --------------------------------------------------------------------------------
  b.service(
    'System Monitor',
    ['systemmonitor', '', ''],
    [
      'sensor.processor_use | Processor use | 14 | - % m | diagnostic',
      'sensor.memory_use_percent | Memory usage | 52.1 | - % m | diagnostic',
      'sensor.disk_use_percent | Disk usage / | 41.2 | - % m | diagnostic',
      'sensor.last_boot | Last boot | 2026-12-02T05:00:00+00:00 | timestamp | diagnostic',
      'sensor.processor_temperature | Processor temperature | 52 | temperature °C m | diagnostic',
    ],
  );
  b.service(
    'Backup',
    ['backup', 'Home Assistant', ''],
    [
      'sensor.backup_manager_state | Backup Manager state | idle | enum | diagnostic',
      'sensor.next_scheduled_automatic_backup | Next scheduled automatic backup | 2026-12-25T04:45:00+00:00 | timestamp',
      'sensor.last_successful_automatic_backup | Last successful automatic backup | 2026-12-24T04:45:00+00:00 | timestamp',
      'event.automatic_backup | Automatic backup | 2026-12-24T04:45:00+00:00',
    ],
  );
  b.service(
    'Sun',
    ['sun', '', ''],
    [
      'sensor.next_dawn | Next dawn | 2026-12-25T07:12:00+00:00 | timestamp | diagnostic',
      'sensor.next_dusk | Next dusk | 2026-12-24T16:51:00+00:00 | timestamp | diagnostic',
      'sensor.next_rising | Next rising | 2026-12-25T07:48:00+00:00 | timestamp | diagnostic',
      'sensor.next_setting | Next setting | 2026-12-24T16:14:00+00:00 | timestamp | diagnostic',
    ],
  );
  b.service(
    'Moon',
    ['moon', '', ''],
    [
      [
        'sensor.phase | Phase | waxing_gibbous | enum',
        { options: ['first_quarter', 'full_moon', 'new_moon', 'waxing_gibbous'] },
      ],
    ],
  );
  b.service(
    'Forecast',
    ['met', 'Met.no', ''],
    [['weather.forecast | | cloudy', { temperature: 4, humidity: 84, supported_features: 3 }]],
  );
  b.service(
    'Waste collection',
    ['waste_collection_schedule', '', ''],
    [
      ['sensor.residual | Residual waste | 2026-12-28 | date', { daysTo: 4 }],
      'sensor.paper | Paper | 2027-01-04 | date',
      'sensor.organic | Organic waste | 2026-12-30 | date',
    ],
  );
  b.service(
    'Mail and packages',
    ['mail_and_packages', 'IMAP', ''],
    [
      'sensor.packages_in_transit | Packages in transit | 2 | - package(s)',
      'sensor.packages_delivered | Packages delivered | 1 | - package(s)',
      'sensor.usps_mail | USPS mail | 3 | - piece(s)',
      'sensor.mail_updated | Mail updated | 2026-12-24T11:30:00+00:00 | timestamp | diagnostic',
      'camera.mail | Mail camera | idle',
    ],
  );
  for (const name of [
    'File editor',
    'Mosquitto broker',
    'Zigbee2MQTT',
    'ESPHome Device Builder',
    'Studio Code Server',
    'Samba share',
    'Matter Server',
    'MariaDB',
    'InfluxDB',
    'Node-RED',
  ])
    b.service(
      name,
      ['hassio', 'Home Assistant Add-ons', ''],
      [
        'binary_sensor.state | Running | on | running | diagnostic',
        'sensor.version | Version | 1.2.3 | | diagnostic',
        'sensor.version_latest | Newest version | 1.2.3 | | diagnostic',
        'sensor.cpu_percent | CPU percent | 1.2 | - % m | diagnostic',
        'sensor.memory_percent | Memory percent | 2.2 | - % m | diagnostic',
        'update.update | Update | off | | config',
        'switch.boot | Start on boot | on | | config',
      ],
    );
  for (let n = 1; n <= 45; n++)
    b.service(
      `Card ${n}`,
      ['hacs', 'HACS', 'plugin'],
      [
        `update.hacs | Update | ${n % 9 ? 'off' : 'on'} | | config`,
        'switch.pre_release | Pre-release | off | | config',
      ],
    );

  // Bermuda: how far each phone is from each room. Nobody wants to see any of it.
  Object.values(b.out.registries.areas)
    .slice(0, 24)
    .forEach(({ name }) =>
      ["Anna's iPhone", "Ben's Pixel", "Emma's iPhone", "Noah's iPhone", 'Car key'].forEach((phoneName) =>
        b.loose(`sensor.distance | ${phoneName} distance to ${name} | 4.2 | distance m m`, {
          platform: 'bermuda',
        }),
      ),
    );

  // ---- without a device ------------------------------------------------------------------------------------
  b.loose('sun.sun | Sun | below_horizon', { registered: false });
  b.loose('weather.home | Home | cloudy', { platform: 'openweathermap' });
  ['Anna', 'Ben', 'Emma', 'Noah'].forEach((name, i) =>
    b.loose(`person.p | ${name} | ${i === 1 ? 'Work' : 'home'}`),
  );
  ['Family', 'Work', 'School', 'Birthdays', 'Holidays', 'Football'].forEach((name) =>
    b.loose(`calendar.c | ${name} | off`, { platform: 'google' }),
  );
  ['Shopping list', 'Chores', 'Garden jobs', 'Packing list'].forEach((name) =>
    b.loose(`todo.t | ${name} | 3`, { platform: 'local_todo' }),
  );
  [
    'Movie night',
    'Dinner',
    'Good morning',
    'Good night',
    'All off',
    'Party',
    'Reading',
    'Vacation',
    'Cleaning',
    'Christmas',
  ].forEach((name) => b.loose(`scene.s | ${name} | unknown`));
  [
    'Goodnight',
    'Leave home',
    'Arrive home',
    'Announce dinner',
    'Restart router',
    'Open gate for parcel',
    'Feed the fish',
    'Water the plants',
    'Vacuum downstairs',
    'Lock up',
  ].forEach((name) => b.loose(`script.s | ${name} | off`));
  for (let n = 1; n <= 110; n++) b.loose(`automation.a | Automation ${n} | ${n % 7 ? 'on' : 'off'}`);
  for (const name of [
    'Guest mode',
    'Vacation mode',
    'Kids asleep',
    'Quiet hours',
    'Alarm test',
    'Heating season',
    'Party mode',
  ])
    b.loose(`input_boolean.h | ${name} | off`);
  for (const name of ['Target soil moisture', 'Night temperature', 'Morning brightness', 'Volume at night'])
    b.loose([`input_number.h | ${name} | 40 | - %`, { min: 0, max: 100, step: 1 }]);
  for (const name of ['House mode', 'Heating plan', 'Who cooks']) b.loose(`input_select.h | ${name} | Home`);
  for (const name of ['Wake up time', 'Last watering']) b.loose(`input_datetime.h | ${name} | 06:45:00`);
  b.loose('input_text.h | Note on the fridge | Buy milk');
  b.loose('input_button.h | Ring the bell | unknown');
  for (const name of ['Tea', 'Pizza', 'Laundry reminder'])
    b.loose([`timer.t | ${name} | idle`, { duration: '0:04:00' }]);
  b.loose('counter.c | Days without rain | 3');
  b.loose('schedule.s | Heating schedule | on');
  for (const [name, line] of Object.entries({
    'Lights on': '7 | - lights m',
    'Windows open': '1 | - windows m',
    'Average indoor temperature': '20.7 | temperature °C m',
    'Energy cost today': '3.12 | monetary € t',
    'Electricity price': '0.284 | monetary €/kWh m',
    'Heating degree days': '11.2 | - Kd m',
    'Holiday countdown': '2027-07-02 | date',
    'Self consumption': '64 | - % m',
    'Low batteries': '2 | - devices m',
  }))
    b.loose(`sensor.t | ${name} | ${line}`, { platform: 'template' });
  for (const name of ['Someone home', 'Everyone asleep', 'Workday sensor', 'Freezing outside'])
    b.loose(`binary_sensor.t | ${name} | on`, { platform: 'template' });
  b.loose('group.g | All lights | on', { registered: false });
  b.loose('light.g | All garden lights | off', { platform: 'group', area_id: garden });
  b.loose('sensor.t | Garden temperature average | 4.4 | temperature °C m', {
    platform: 'template',
    area_id: garden,
  });
  for (let n = 1; n <= 40; n++) b.loose(`sensor.old | Old sensor ${n} | unavailable`, { platform: 'mqtt' });

  // ---- a temperature that is not one of the room, and batteries nobody changes --------------
  // Notes to self: each of these was the climate of its room once, or red on a good day.
  const GOVEE = ['govee_ble', 'Govee', 'H5075'] as const;
  const inside = (t: number, h: number): Line[] => [
    `sensor.temperature | Temperature | ${t} | temperature °C m`,
    `sensor.humidity | Humidity | ${h} | humidity % m`,
    'sensor.battery | Battery | 88 | battery % m | diagnostic',
  ];
  b.device('Fridge', kitchen, GOVEE, inside(3.1, 52));
  b.device('Chest freezer', storage, GOVEE, inside(-19.4, 60).slice(0, 1));
  b.device(
    'Fridge freezer',
    garage,
    ['home_connect', 'Bosch', 'KGN39'],
    [
      'sensor.fridge_temperature | Fridge temperature | 4 | temperature °C m',
      'sensor.freezer_temperature | Freezer temperature | -18 | temperature °C m',
    ],
  );
  b.device(
    'Furnace',
    gym,
    ['mqtt', 'Ecoburner', ''],
    [
      'sensor.temperature | Temperature | 64.8 | temperature °C m',
      'sensor.supply_temperature | Supply temperature | 61.2 | temperature °C m',
    ],
  );
  b.device(
    'NAS',
    network,
    ['mqtt', 'Home made', ''],
    [
      'sensor.temperature | Temperature | 34.8 | temperature °C m',
      'sensor.disk_temperature | Disk temperature | 37.5 | temperature °C m',
    ],
  );
  b.device(
    'SolarEdge I1',
    boilerRoom,
    ['solaredge_modbus_multi', 'SolarEdge', 'SE10K'],
    [
      'sensor.b1_soe | Battery 1 state of energy | 7 | battery % m',
      'sensor.b1_power | Battery 1 power | -310 | power W m',
    ],
  );
  b.device(
    'Encharge 122302',
    boilerRoom,
    ['enphase_envoy', 'Enphase', 'Encharge'],
    [
      'sensor.battery | Battery | 7 | battery % m',
      'sensor.temperature | Temperature | 27 | temperature °C m',
    ],
  );
  b.device(
    'Delta 2',
    workshop,
    ['mqtt', 'EcoFlow', 'DELTA 2'],
    [
      'sensor.main_battery_level | Main battery level | 15 | battery % m',
      'sensor.total_in | Total in power | 0 | power W m',
    ],
  );
  b.device(
    "Noah's iPhone",
    null,
    ['icloud', 'Apple', 'iPhone 15'],
    ['device_tracker.t | | home', 'sensor.battery | Battery | 12 | battery % m'],
  );
  return b.out;
}
