// A house around the demo entities of MockHass, so that the editor has floors, rooms and
// devices without a Home Assistant. In the shape Home Assistant sends, and read by the
// same code (build.ts).
//
// Notes to self: a new demo entity belongs in here too. sampleHouse.test.ts says so when
// it is neither here nor in LOOSE. That list is for what Home Assistant has no device for
// either: people, scenes, helpers.
import type { HassRegistries } from '../types';

// The entity itself is the device (''), or what it is called on it. A minus in front is
// hidden in Home Assistant, a question mark is for the diagnostics.
type Parts = Record<string, string>;
interface Sample {
  name: string;
  service?: boolean;
  maker?: string;
  model?: string;
  parts: Parts;
}

const FLOORS: ReadonlyArray<readonly [id: string, name: string, level: number]> = [
  ['basement', 'Basement', -1],
  ['ground', 'Ground floor', 0],
  ['upstairs', 'Upstairs', 1],
];

const one = (name: string, ...ids: string[]): Sample => ({
  name,
  parts: Object.fromEntries(ids.map((id) => [id, ''])),
});
const device = (name: string, parts: Parts, more: Partial<Sample> = {}): Sample => ({ name, parts, ...more });

interface Room {
  name: string;
  floor?: string;
  icon?: string;
  temperature?: string;
  humidity?: string;
  devices: Sample[];
}

const ROOMS: readonly Room[] = [
  {
    name: 'Basement',
    floor: 'basement',
    icon: 'mdi:home-floor-b',
    humidity: 'sensor.basement_humidity',
    devices: [
      one('Basement Smoke', 'binary_sensor.smoke_basement'),
      one('Basement Water Leak', 'binary_sensor.water_leak_basement'),
      device('Climate sensor', {
        'sensor.basement_humidity': 'Humidity',
        'binary_sensor.basement_motion': 'Motion',
      }),
      device('Sump pump', {
        'sensor.sump_pit_level': 'Pit level',
        'binary_sensor.sump_high_water': 'High water',
      }),
      device('Boiler', {
        'sensor.boiler_pressure': 'Pressure',
        'sensor.boiler_supply_temp': 'Supply temperature',
        'sensor.boiler_return_temp': 'Return temperature',
        'sensor.boiler_delta_t': 'Delta-T',
      }),
      device('Oil tank', { 'sensor.fuel_oil_level': 'Level', 'sensor.fuel_oil_tank': '-Raw level' }),
      device('Water softener', { 'sensor.softener_salt': 'Salt' }),
      device('Water heater', { 'sensor.water_heater_power': 'Power' }),
      device('Energy meter', {
        'sensor.home_consumption': 'Home',
        'sensor.grid_power': 'Grid',
        'sensor.solar_power': 'Solar',
        'sensor.battery_power': 'Battery',
        'sensor.daily_energy': 'Energy today',
        'sensor.house_meter': 'Meter reading',
        'sensor.grid_meter': 'Net from the grid',
        'sensor.power_consumption': 'Circuits',
        'sensor.lights_power': 'Lights',
      }),
    ],
  },
  {
    name: 'Workshop',
    floor: 'basement',
    icon: 'mdi:toolbox',
    devices: [
      one('Workshop', 'light.basement_workshop'),
      device('Workshop Robot', {
        'vacuum.workshop': '',
        'sensor.workshop_vacuum_battery': '?Battery',
      }),
      device('Workshop Purifier', {
        'fan.workshop_purifier': '',
        'sensor.workshop_pm25': 'PM2.5',
        'sensor.workshop_filter_life': 'Filter life',
      }),
    ],
  },
  {
    name: 'Server closet',
    floor: 'basement',
    icon: 'mdi:server',
    devices: [
      device('NAS', {
        'sensor.nas_storage': 'Storage used',
        'sensor.nas_cpu': 'CPU',
        'sensor.nas_memory': 'Memory',
        'sensor.nas_uptime': '?Last boot',
      }),
      device('Docker host', {
        'sensor.docker_host_cpu': 'CPU',
        'sensor.docker_host_memory': 'Memory',
        'sensor.docker_host_disk': 'Disk',
        'sensor.docker_host_uptime': '?Last boot',
      }),
      device('Media box', {
        'binary_sensor.media_box_up': 'Running',
        'sensor.media_box_cpu': 'CPU',
        'sensor.media_box_memory': 'Memory',
      }),
      device(
        'UDM Pro',
        {
          'sensor.udm': 'State',
          'sensor.udm_wan_download': 'WAN download',
          'sensor.udm_wan_upload': 'WAN upload',
          'sensor.udm_cpu': 'CPU',
          'sensor.udm_memory': 'Memory',
        },
        { maker: 'Ubiquiti', model: 'UniFi Dream Machine Pro' },
      ),
      device('UPS', { 'sensor.ups_battery': 'Battery' }),
    ],
  },
  {
    name: 'Hallway',
    floor: 'ground',
    icon: 'mdi:door',
    temperature: 'sensor.main_floor_temperature',
    devices: [
      one('Front Door', 'binary_sensor.front_door'),
      device('Main Thermostat', {
        'climate.thermostat_main': '',
        'sensor.main_floor_temperature': 'Temperature',
      }),
    ],
  },
  {
    name: 'Living room',
    floor: 'ground',
    icon: 'mdi:sofa',
    devices: [
      one('Patio Door', 'binary_sensor.patio_door'),
      one('Living Room', 'climate.living_room'),
      device('Ceiling Fan', { 'fan.ceiling_fan': '', 'light.living_room_dimmer': 'Light' }),
      one('Accent Light', 'light.living_room_accent'),
      one('Reading Lamp', 'light.reading_lamp'),
      one('Shelf Strip', 'light.shelf_strip'),
      one('Curtains', 'cover.living_room_curtains'),
      one('Living Room', 'media_player.living_room'),
      one('Living Room TV', 'media_player.tv'),
      device('Air Purifier', {
        'fan.living_room_purifier': '',
        'sensor.air_pm1': 'PM1',
        'sensor.air_pm25': 'PM2.5',
        'sensor.air_pm10': 'PM10',
        'sensor.air_filter_life': 'Filter life',
      }),
      device(
        'Roomba',
        { 'vacuum.living_room': '', 'sensor.living_room_vacuum_battery': '?Battery' },
        { maker: 'iRobot' },
      ),
    ],
  },
  {
    name: 'Kitchen',
    floor: 'ground',
    icon: 'mdi:silverware-fork-knife',
    devices: [
      one('Back Door', 'binary_sensor.back_door'),
      one('Kitchen Main', 'light.kitchen_main'),
      one('Pantry', 'light.pantry'),
      one('Kitchen Speaker', 'media_player.kitchen'),
      one('Dishwasher', 'sensor.dishwasher'),
      one('Oven', 'sensor.oven'),
      one('Stovetop', 'sensor.stovetop'),
      one('Microwave', 'sensor.microwave'),
      one('Refrigerator', 'sensor.refrigerator'),
      device('Kitchen circuit', { 'sensor.kitchen_power': 'Power' }),
    ],
  },
  {
    name: 'Laundry',
    floor: 'ground',
    icon: 'mdi:washing-machine',
    devices: [
      one('Washer', 'sensor.washing_machine'),
      one('Dryer', 'sensor.dryer'),
      device('Laundry circuit', { 'sensor.laundry_power': 'Power' }),
    ],
  },
  {
    name: 'Office',
    floor: 'ground',
    icon: 'mdi:desk',
    devices: [one('Office Blinds', 'cover.office_blinds'), one('Office Radio', 'media_player.office')],
  },
  {
    name: 'Den',
    floor: 'ground',
    devices: [one('Den', 'media_player.den')],
  },
  {
    name: 'Garage',
    floor: 'ground',
    icon: 'mdi:garage',
    devices: [
      device('Garage Door', { 'cover.garage_door': '', 'binary_sensor.garage_door': 'Contact' }),
      device(
        'Model 3',
        {
          'sensor.tesla_model3': '',
          'lock.tesla_model3_lock': 'Lock',
          'climate.tesla_model3_climate': 'Climate',
          'button.tesla_model3_remote_start': 'Remote start',
        },
        { maker: 'Tesla' },
      ),
      one('Family Van', 'sensor.family_van'),
    ],
  },
  {
    name: 'Main bedroom',
    floor: 'upstairs',
    icon: 'mdi:bed',
    devices: [
      device('Main bedroom sensor', {
        'sensor.master_bedroom_temp': 'Temperature',
        'sensor.master_bedroom_humidity': 'Humidity',
        'binary_sensor.master_bedroom_occupancy': 'Occupancy',
      }),
      one('Master Light', 'light.master_bedroom'),
      one('Bedroom', 'climate.bedroom'),
      one('Bedroom Blinds', 'cover.bedroom_blinds'),
      one('Bedroom Curtains', 'cover.bedroom_curtains'),
      device('Upstairs Robot', {
        'vacuum.upstairs': '',
        'sensor.upstairs_vacuum_battery': '?Battery',
      }),
    ],
  },
  {
    name: 'Kids bedroom',
    floor: 'upstairs',
    icon: 'mdi:teddy-bear',
    devices: [
      device('Kids bedroom sensor', {
        'sensor.kids_bedroom_temp': 'Temperature',
        'sensor.kids_bedroom_humidity': 'Humidity',
        'binary_sensor.kids_bedroom_occupancy': 'Occupancy',
      }),
      one('Kids Light', 'light.kids_bedroom'),
    ],
  },
  {
    name: 'Guest bedroom',
    floor: 'upstairs',
    icon: 'mdi:bed-outline',
    devices: [
      device('Guest bedroom sensor', {
        'sensor.guest_bedroom_temp': 'Temperature',
        'sensor.guest_bedroom_humidity': 'Humidity',
        'binary_sensor.guest_bedroom_occupancy': 'Occupancy',
      }),
      one('Guest Light', 'light.guest_bedroom'),
      one('Guest AC', 'climate.guest_ac'),
    ],
  },
  {
    name: 'Sunroom',
    floor: 'upstairs',
    devices: [one('Sunroom', 'climate.sunroom')],
  },
  {
    name: 'Porch',
    icon: 'mdi:coach-lamp',
    devices: [
      one('Porch Light', 'switch.porch_light'),
      one('Porch Fan', 'fan.porch_fan'),
      one('Front Porch', 'camera.front_porch'),
      one('Mailbox', 'sensor.mailbox'),
    ],
  },
  {
    name: 'Yard',
    icon: 'mdi:tree',
    temperature: 'sensor.outdoor_temperature',
    humidity: 'sensor.outdoor_humidity',
    devices: [
      device('Weather station', {
        'sensor.outdoor_temperature': 'Temperature',
        'sensor.outdoor_humidity': 'Humidity',
        'sensor.wind_speed': 'Wind speed',
        'sensor.wind_gust': 'Wind gust',
        'sensor.wind_direction': 'Wind direction',
      }),
      one('Backyard', 'camera.backyard'),
      one('Driveway', 'camera.driveway'),
      device('Irrigation controller', {
        'switch.irrigation_zone_1': 'Lawn',
        'switch.irrigation_zone_2': 'Garden',
        'switch.irrigation_zone_3': 'Beds',
        'switch.irrigation_zone_4': 'Orchard',
        'timer.irrigation': 'Time left',
      }),
      device('Propane tank', { 'sensor.propane_level': 'Level' }),
      one('Generac', 'sensor.generator'),
      device('Starlink', {
        'sensor.starlink': '',
        'sensor.starlink_downlink': 'Downlink',
        'sensor.starlink_uplink': 'Uplink',
        'sensor.starlink_ping': 'Ping',
      }),
    ],
  },
  {
    name: 'Barn',
    icon: 'mdi:barn',
    devices: [
      one('Barn Lock', 'lock.barn'),
      one('Farm Truck', 'sensor.farm_truck'),
      one('Barn mailbox', 'sensor.mailbox_barn'),
      device('Hive 1', {
        'sensor.beehive_weight': 'Weight',
        'sensor.beehive_temp': 'Brood temperature',
        'sensor.beehive_humidity': 'Humidity',
      }),
    ],
  },
];

const SERVICES: readonly Sample[] = [
  device('Home Assistant', {
    'sensor.ha_cpu': 'CPU',
    'sensor.ha_memory': 'Memory',
    'sensor.ha_disk': 'Disk',
    'sensor.ha_uptime': '?Last boot',
  }),
  device('Internet', {
    'sensor.internet_status': '',
    'sensor.wan_download': 'Download',
    'sensor.wan_upload': 'Upload',
    'sensor.wan_ping': 'Ping',
  }),
  device('Speedtest', {
    'sensor.speedtest': '',
    'sensor.speedtest_download': 'Download',
    'sensor.speedtest_upload': 'Upload',
    'sensor.speedtest_ping': 'Ping',
  }),
].map((sample) => ({ ...sample, service: true }));

// No device in Home Assistant either.
export const LOOSE: ReadonlySet<string> = new Set([
  'weather.home',
  'sun.sun',
  'sensor.moon_phase',
  'person.user_1',
  'person.user_2',
  'person.guest',
  'scene.movie_night',
  'scene.good_morning',
  'scene.bedtime',
  'scene.away_mode',
  'calendar.home',
  'todo.house_chores',
  'timer.oven',
  'timer.tea',
  'sensor.notifications',
  'sensor.trash_pickup',
  'sensor.vacation_countdown',
  'sensor.hvac_schedule_living_room',
]);

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '_');

function sampleRegistries(): HassRegistries {
  const out = { floors: {}, areas: {}, devices: {}, entities: {} } as Required<HassRegistries>;
  for (const [floor_id, name, level] of FLOORS) out.floors[floor_id] = { floor_id, name, level };
  const add = (sample: Sample, area_id: string | null): void => {
    const id = slug(sample.name);
    const { name, service, maker, model, parts } = sample;
    out.devices[id] = {
      id,
      name,
      area_id,
      entry_type: service ? 'service' : null,
      manufacturer: maker,
      model,
    };
    for (const [entity_id, part] of Object.entries(parts)) {
      const [, mark, own] = /^([-?]?)(.*)$/.exec(part)!;
      out.entities[entity_id] = {
        entity_id,
        device_id: id,
        platform: 'demo',
        ...(own && { name: own }),
        ...(mark === '-' && { hidden: true }),
        ...(mark === '?' && { entity_category: 'diagnostic' }),
      };
    }
  };
  for (const { name, floor, icon, temperature, humidity, devices } of ROOMS) {
    const area_id = slug(name);
    out.areas[area_id] = {
      area_id,
      name,
      floor_id: floor ?? null,
      icon: icon ?? null,
      temperature_entity_id: temperature ?? null,
      humidity_entity_id: humidity ?? null,
    };
    for (const sample of devices) add(sample, area_id);
  }
  for (const sample of SERVICES) add(sample, null);
  return out;
}

export const SAMPLE_REGISTRIES: HassRegistries = sampleRegistries();
