// Demo entity pool used for local development and as the seed pool inside
// Home Assistant. When Realm runs under HA, `HassStore.syncFromLive()`
// overlays the live `hass.states` on top of these so real entities win on
// entity-id collisions; demo entries fill any gaps so unmapped tiles stay
// interactive. Edit-mode REMAP and BUILD FROM HA help swap these demo IDs
// for real ones. See WIKI sections 5 and 9 for the live/demo data model.
import type { HassEntity } from '../types';
import { HassStore } from './HassStore';
import { uid } from './uid';
import { hsToRgb, rgbToHs } from '../format/color';

// ---- Demo clock -------------------------------------------------------------
// Notes to self: demo timestamps are relative to page load so the Showcase never ages.
// A wall tablet left on for days will see results go stale, which the stale rules then flag. Fine.
// (They used to be fixed dates in May 2026: by December the speedtest read
// "209d ago" and the vacation countdown had expired.)
const T0 = Date.now();
const MIN = 60_000;
const DAY_MIN = 1440;
const pad2 = (n: number) => String(n).padStart(2, '0');

// The instant `mins` minutes from page load (negative is the past), as ISO.
export const rel = (mins: number) => new Date(T0 + mins * MIN).toISOString();

// The local calendar date `days` days from page load, as 'YYYY-MM-DD'.
// Steps by calendar day (setDate), not by 24 hours, so a daylight-saving
// change inside the range cannot land it on the wrong date.
export const relDate = (days: number) => {
  const d = new Date(T0);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

// A fixed local clock time on a relative day: relAt(1, '09:00') is 9 AM
// tomorrow. No zone suffix, so every parser reads it as local time. Use this
// where a date-only string would go through new Date() and be read as UTC.
export const relAt = (days: number, clock: string) => `${relDate(days)}T${clock}:00`;

// The next time the local clock reads h:m. This is how HA's sun.sun reports
// its next_rising, next_setting and friends.
function nextClock(h: number, m: number): string {
  const d = new Date(T0);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= T0) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

// Minutes since the local clock last read h:m (the mirror of nextClock).
// Notes to self: for demo events that belong to a time of day, like the Good
// Morning scene or the mail. As a plain "N minutes before page load" they
// landed wherever the page happened to open: at 23:58 the scene had run at
// 18:58 and the mail had come at 22:28.
function minsSinceClock(h: number, m: number): number {
  const d = new Date(T0);
  d.setHours(h, m, 0, 0);
  if (d.getTime() > T0) d.setDate(d.getDate() - 1);
  return (T0 - d.getTime()) / MIN;
}

// The day offset relAt() needs for "the next time the clock reads h:m": 0 for
// today, 1 for tomorrow. Today only counts while it is still `leadMins` away,
// so an appointment is never shown as starting in two minutes.
function nextClockDay(h: number, m: number, leadMins: number): 0 | 1 {
  const d = new Date(T0);
  d.setHours(h, m, 0, 0);
  return d.getTime() - T0 > leadMins * MIN ? 0 : 1;
}

// The demo sun keeps fixed hours on the local clock: up at 6:00, down at 20:30.
const SUNRISE_MIN = 6 * 60;
const SUNSET_MIN = 20 * 60 + 30;

// Where the demo sun is at a given moment. Elevation and azimuth are rough (a
// sine hump by day, a shallower dip by night, a steady east to west sweep).
// They only have to agree with the state, so the attribute table never shows
// "below_horizon" next to an elevation of 42. Exported for the unit test.
export function demoSunAt(when: Date): {
  up: boolean;
  elevation: number;
  azimuth: number;
  changedMinsAgo: number;
} {
  const clock = when.getHours() * 60 + when.getMinutes();
  const up = clock >= SUNRISE_MIN && clock < SUNSET_MIN;
  const dayLen = SUNSET_MIN - SUNRISE_MIN;
  // Minutes since the sun last crossed the horizon, then how far through this
  // day (or night) that is, 0 to 1.
  const since = up ? clock - SUNRISE_MIN : (clock - SUNSET_MIN + DAY_MIN) % DAY_MIN;
  const f = since / (up ? dayLen : DAY_MIN - dayLen);
  return {
    up,
    elevation: Math.round((up ? 62 : -28) * Math.sin(Math.PI * f) * 10) / 10,
    azimuth: Math.round(up ? 65 + 230 * f : (295 + 130 * f) % 360),
    changedMinsAgo: since,
  };
}
const SUN = demoSunAt(new Date(T0));

// ---- Demo story -------------------------------------------------------------
// One timeline for the demo, in minutes before page load. The notification
// feed, the entities it talks about and their own timestamp attributes all
// read these, so they cannot tell different stories.
// Two entries are clock times, not fixed ages, because they only make sense
// at a time of day: the mail comes at 13:30 and Good Morning runs at 7:00,
// today if the clock is past that, otherwise yesterday. Their place in the
// order therefore moves, which is why the feed below sorts itself.
const STORY = {
  garageClosed: 9,
  garageOpened: 12,
  sumpHigh: 27,
  frontDoorUnlocked: 57,
  mailDelivered: minsSinceClock(13, 30),
  speedtestRan: 120,
  leak: 142,
  goodMorning: minsSinceClock(7, 0),
  generatorRan: 6 * DAY_MIN,
  // The oven timer: a 1:30 run with this many minutes still on the clock.
  ovenTimerLeft: 24.3,
} as const;
// Days until the next pickup. State, next_date and days_until all come from it.
const TRASH_IN_DAYS = 2;
// The dentist is at 15:00 on the next day that still has it at least half an
// hour ahead. (It was "three hours from page load", which is 3 AM for a page
// opened at midnight.)
const DENTIST_DAY = nextClockDay(15, 0, 30);

// Stable 32-bit hash of a string (FNV-1a). The demo uses it wherever it wants
// "random, but the same on every load": the default ages just below and the
// history seeds further down.
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// How long ago each demo entity last changed, in minutes before page load.
// Notes to self: every entity used to be stamped with the page-load time, so
// any "since 9:12" or "closed for 3 h" line would read "just now" on every
// pane. This is a lookup by id and not a fourth ent() argument on purpose: a
// trailing argument makes Prettier re-indent the whole entity, which turns a
// one-number change into a rewrite of lines other branches also touch.
// Only entities whose age is part of the story are listed. Everything else
// falls back to defaultChangedMinsAgo(). Exported so the unit test can check
// every id here still exists (a renamed entity would quietly lose its age).
export const CHANGED_MINS_AGO: Record<string, number> = {
  // In step with the notification feed.
  'binary_sensor.garage_door': STORY.garageClosed,
  'cover.garage_door': STORY.garageClosed,
  'binary_sensor.sump_high_water': STORY.sumpHigh,
  'binary_sensor.water_leak_basement': STORY.leak,
  // In step with the timestamp each one carries in its own attributes.
  'sensor.mailbox': STORY.mailDelivered,
  'sensor.speedtest': STORY.speedtestRan,
  'sensor.generator': STORY.generatorRan,
  'timer.oven': 90 - STORY.ovenTimerLeft,
  'sun.sun': SUN.changedMinsAgo,
  // An open door is minutes old, not half a day.
  'binary_sensor.front_door': 4,
  'binary_sensor.patio_door': 35,
  // People.
  'person.user_1': 95,
  'person.user_2': 250,
  'person.guest': 2 * DAY_MIN,
  // Mid-cycle things started recently, believable next to their time left.
  'sensor.washing_machine': 22,
  'sensor.dishwasher': 58,
  'sensor.oven': 8,
  'sensor.stovetop': 14,
  'switch.irrigation_zone_2': 18,
  'camera.backyard': 2,
  'vacuum.living_room': 190,
};

// Everything not listed above gets a stable age derived from its id, so the
// pool looks lived in: a reading (numeric state) moved within the last quarter
// hour, a mode or position (door, light, lock) has held for 20 minutes to 8
// hours.
function defaultChangedMinsAgo(entityId: string, state: string): number {
  const r = hashId(entityId) / 2 ** 32;
  const isReading = state.trim() !== '' && Number.isFinite(Number(state));
  return isReading ? 1 + r * 14 : 20 + r * 460;
}

function ent(entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const changed = rel(-(CHANGED_MINS_AGO[entity_id] ?? defaultChangedMinsAgo(entity_id, state)));
  return {
    entity_id,
    state,
    attributes,
    last_changed: changed,
    last_updated: changed,
    context: { id: uid(), user_id: null, parent_id: null },
  };
}

const initialStates: Record<string, HassEntity> = {
  // -- existing entities (unchanged) ----------------------------------------
  'binary_sensor.garage_door': ent('binary_sensor.garage_door', 'off', {
    friendly_name: 'Garage Door',
    device_class: 'garage_door',
  }),
  'binary_sensor.front_door': ent('binary_sensor.front_door', 'on', {
    friendly_name: 'Front Door',
    device_class: 'door',
  }),
  'binary_sensor.back_door': ent('binary_sensor.back_door', 'off', {
    friendly_name: 'Back Door',
    device_class: 'door',
  }),
  'binary_sensor.patio_door': ent('binary_sensor.patio_door', 'on', {
    friendly_name: 'Patio Door',
    device_class: 'door',
  }),
  'binary_sensor.basement_motion': ent('binary_sensor.basement_motion', 'off', {
    friendly_name: 'Basement Motion',
    device_class: 'motion',
  }),
  'sensor.outdoor_temperature': ent('sensor.outdoor_temperature', '54.3', {
    friendly_name: 'Outdoor Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  // Same 62% that weather.home reports, so the Humidity pane and the Weather
  // pane beside it agree. Change both together.
  'sensor.outdoor_humidity': ent('sensor.outdoor_humidity', '62', {
    friendly_name: 'Outdoor Humidity',
    unit_of_measurement: '%',
    device_class: 'humidity',
  }),
  'sensor.fuel_oil_tank': ent('sensor.fuel_oil_tank', '47', {
    friendly_name: 'Oil Tank',
    unit_of_measurement: '%',
  }),
  'sensor.sump_pit_level': ent('sensor.sump_pit_level', '12.4', {
    friendly_name: 'Sump Pit Level',
    unit_of_measurement: 'in',
  }),
  'sensor.basement_humidity': ent('sensor.basement_humidity', '78', {
    friendly_name: 'Basement Humidity',
    unit_of_measurement: '%',
    device_class: 'humidity',
  }),
  'switch.porch_light': ent('switch.porch_light', 'off', { friendly_name: 'Porch Light' }),
  'light.kitchen_main': ent('light.kitchen_main', 'on', { friendly_name: 'Kitchen Main', brightness: 220 }),
  'light.basement_workshop': ent('light.basement_workshop', 'off', { friendly_name: 'Workshop' }),
  'light.living_room_dimmer': ent('light.living_room_dimmer', 'on', {
    friendly_name: 'Living Room',
    brightness: 128,
    supported_features: 33,
  }),
  'light.living_room_accent': ent('light.living_room_accent', 'on', {
    friendly_name: 'Accent Light',
    brightness: 200,
    rgb_color: [255, 128, 64],
    supported_color_modes: ['rgb'],
  }),
  'cover.garage_door': ent('cover.garage_door', 'closed', {
    friendly_name: 'Garage Door',
    device_class: 'garage',
    current_position: 0,
    supported_features: 11,
  }),
  'sensor.fuel_oil_level': ent('sensor.fuel_oil_level', '47', {
    friendly_name: 'Fuel Oil',
    unit_of_measurement: '%',
    capacity_gal: 275,
  }),
  'sensor.propane_level': ent('sensor.propane_level', '18', {
    friendly_name: 'Propane',
    unit_of_measurement: '%',
    capacity_gal: 500,
  }),
  'sensor.ups_battery': ent('sensor.ups_battery', '87', {
    friendly_name: 'UPS Battery',
    unit_of_measurement: '%',
    device_class: 'battery',
  }),
  'sensor.softener_salt': ent('sensor.softener_salt', '22', {
    friendly_name: 'Softener Salt',
    unit_of_measurement: '%',
  }),
  'sensor.boiler_pressure': ent('sensor.boiler_pressure', '14.2', {
    friendly_name: 'Boiler PSI',
    unit_of_measurement: 'PSI',
  }),
  'sensor.boiler_supply_temp': ent('sensor.boiler_supply_temp', '162.4', {
    friendly_name: 'Supply Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  'sensor.boiler_return_temp': ent('sensor.boiler_return_temp', '148.7', {
    friendly_name: 'Return Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  'sensor.boiler_delta_t': ent('sensor.boiler_delta_t', '13.7', {
    friendly_name: 'Delta-T',
    unit_of_measurement: '°F',
  }),
  'sensor.power_consumption': ent('sensor.power_consumption', '2.4', {
    friendly_name: 'Power Draw',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'climate.living_room': ent('climate.living_room', 'heat', {
    friendly_name: 'Living Room',
    current_temperature: 68,
    temperature: 70,
    hvac_modes: ['off', 'heat', 'cool', 'auto'],
    min_temp: 50,
    max_temp: 85,
    target_temp_step: 1,
    unit_of_measurement: '°F',
  }),
  'climate.bedroom': ent('climate.bedroom', 'cool', {
    friendly_name: 'Bedroom',
    current_temperature: 73,
    temperature: 68,
    hvac_modes: ['off', 'heat', 'cool', 'auto'],
    min_temp: 50,
    max_temp: 85,
    target_temp_step: 1,
    unit_of_measurement: '°F',
  }),
  'binary_sensor.smoke_basement': ent('binary_sensor.smoke_basement', 'off', {
    friendly_name: 'Basement Smoke',
    device_class: 'smoke',
  }),
  'binary_sensor.water_leak_basement': ent('binary_sensor.water_leak_basement', 'on', {
    friendly_name: 'Basement Water Leak',
    device_class: 'moisture',
  }),
  'binary_sensor.sump_high_water': ent('binary_sensor.sump_high_water', 'on', {
    friendly_name: 'Sump High Water',
    device_class: 'moisture',
  }),
  'sensor.master_bedroom_temp': ent('sensor.master_bedroom_temp', '72', {
    friendly_name: 'Master Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  'sensor.master_bedroom_humidity': ent('sensor.master_bedroom_humidity', '45', {
    friendly_name: 'Master Humidity',
    unit_of_measurement: '%',
    device_class: 'humidity',
  }),
  'binary_sensor.master_bedroom_occupancy': ent('binary_sensor.master_bedroom_occupancy', 'on', {
    friendly_name: 'Master Occupancy',
    device_class: 'occupancy',
  }),
  'light.master_bedroom': ent('light.master_bedroom', 'on', {
    friendly_name: 'Master Light',
    brightness: 180,
  }),
  'sensor.kids_bedroom_temp': ent('sensor.kids_bedroom_temp', '70', {
    friendly_name: 'Kids Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  'sensor.kids_bedroom_humidity': ent('sensor.kids_bedroom_humidity', '52', {
    friendly_name: 'Kids Humidity',
    unit_of_measurement: '%',
    device_class: 'humidity',
  }),
  'binary_sensor.kids_bedroom_occupancy': ent('binary_sensor.kids_bedroom_occupancy', 'off', {
    friendly_name: 'Kids Occupancy',
    device_class: 'occupancy',
  }),
  'light.kids_bedroom': ent('light.kids_bedroom', 'off', { friendly_name: 'Kids Light' }),
  'sensor.guest_bedroom_temp': ent('sensor.guest_bedroom_temp', '67', {
    friendly_name: 'Guest Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  'sensor.guest_bedroom_humidity': ent('sensor.guest_bedroom_humidity', '48', {
    friendly_name: 'Guest Humidity',
    unit_of_measurement: '%',
    device_class: 'humidity',
  }),
  'binary_sensor.guest_bedroom_occupancy': ent('binary_sensor.guest_bedroom_occupancy', 'off', {
    friendly_name: 'Guest Occupancy',
    device_class: 'occupancy',
  }),
  'light.guest_bedroom': ent('light.guest_bedroom', 'off', { friendly_name: 'Guest Light' }),
  'weather.home': ent('weather.home', 'partlycloudy', {
    friendly_name: 'Home Weather',
    temperature: 54,
    temperature_unit: '°F',
    humidity: 62,
    pressure: 30.1,
    // HA weather entities name their own units. 30.1 is inches of mercury.
    pressure_unit: 'inHg',
    wind_speed: 8,
    wind_speed_unit: 'mph',
    wind_bearing: 270,
    forecast: [
      { datetime: relAt(1, '12:00'), condition: 'cloudy', temperature: 58, templow: 42 },
      { datetime: relAt(2, '12:00'), condition: 'rainy', temperature: 55, templow: 41 },
      { datetime: relAt(3, '12:00'), condition: 'sunny', temperature: 64, templow: 46 },
    ],
  }),
  'camera.front_porch': ent('camera.front_porch', 'idle', {
    friendly_name: 'Front Porch',
    entity_picture: null,
  }),
  'camera.backyard': ent('camera.backyard', 'recording', { friendly_name: 'Backyard', entity_picture: null }),
  'sensor.grid_power': ent('sensor.grid_power', '1.8', {
    friendly_name: 'Grid',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.solar_power': ent('sensor.solar_power', '3.2', {
    friendly_name: 'Solar',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.battery_power': ent('sensor.battery_power', '-0.5', {
    friendly_name: 'Battery',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.home_consumption': ent('sensor.home_consumption', '4.5', {
    friendly_name: 'Home',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'media_player.living_room': ent('media_player.living_room', 'playing', {
    friendly_name: 'Living Room',
    media_title: 'Time',
    media_artist: 'Pink Floyd',
    media_album_name: 'The Dark Side of the Moon',
    media_duration: 412,
    media_position: 158,
    // media_position is only true at this instant. A tile that wants a moving
    // progress bar adds the time since then while the state is 'playing'.
    // The play and pause handlers below do not re-stamp it yet.
    media_position_updated_at: rel(0),
    volume_level: 0.35,
    source: 'Spotify',
    entity_picture: null,
    supported_features: 152431,
  }),

  // -- new entities for the 20-tile expansion -------------------------------
  // CalendarTile
  'calendar.home': ent('calendar.home', 'on', {
    friendly_name: 'Home Calendar',
    // Soonest first, as HA sends them. Sorted here because the dentist can be
    // today or tomorrow afternoon, which is before or after the stand-up.
    // Every start is a relAt() string, and those sort as text.
    all_events: [
      { start: relAt(DENTIST_DAY, '15:00'), end: relAt(DENTIST_DAY, '16:00'), summary: 'Dentist' },
      { start: relAt(1, '09:00'), end: relAt(1, '10:00'), summary: 'Stand-up' },
      { start: relAt(2, '14:00'), end: relAt(2, '17:00'), summary: 'Yard work' },
      { start: relAt(4, '19:00'), end: relAt(4, '21:00'), summary: 'Dinner with User 2' },
    ].sort((a, b) => a.start.localeCompare(b.start)),
  }),

  // TodoListTile. Like HA, the state is the number of open (needs_action)
  // items: three below. It said 4 once. The tile counts the items itself, so
  // the mismatch only showed where the raw state is printed (detail view).
  'todo.house_chores': ent('todo.house_chores', '3', {
    friendly_name: 'House Chores',
    items: [
      { uid: '1', summary: 'Take out trash', status: 'needs_action' },
      { uid: '2', summary: 'Mow lawn', status: 'needs_action' },
      { uid: '3', summary: 'Replace furnace filter', status: 'completed' },
      { uid: '4', summary: 'Order propane', status: 'needs_action' },
      { uid: '5', summary: 'Check trail cameras', status: 'completed' },
    ],
  }),

  // Person / PresenceList
  'person.user_1': ent('person.user_1', 'home', {
    friendly_name: 'User 1',
    source: 'device_tracker.user_1_phone',
    gps_accuracy: 12,
    entity_picture: null,
  }),
  'person.user_2': ent('person.user_2', 'away', {
    friendly_name: 'User 2',
    source: 'device_tracker.user_2_phone',
    gps_accuracy: 25,
    entity_picture: null,
  }),
  'person.guest': ent('person.guest', 'not_home', {
    friendly_name: 'Guest',
    source: 'device_tracker.guest_phone',
    gps_accuracy: 0,
    entity_picture: null,
  }),

  // Scenes
  'scene.movie_night': ent('scene.movie_night', 'unknown', { friendly_name: 'Movie Night' }),
  'scene.good_morning': ent('scene.good_morning', 'unknown', { friendly_name: 'Good Morning' }),
  'scene.bedtime': ent('scene.bedtime', 'unknown', { friendly_name: 'Bedtime' }),
  'scene.away_mode': ent('scene.away_mode', 'unknown', { friendly_name: 'Away Mode' }),

  // Notifications
  'sensor.notifications': ent('sensor.notifications', '5', {
    friendly_name: 'Notifications',
    // Newest first. Sorted here because Good Morning is pinned to 7:00, so
    // where it falls among the others depends on when the page loaded. Every
    // time is a rel() string (UTC ISO), and those sort as text.
    items: [
      { time: rel(-STORY.garageOpened), level: 'info', text: 'Garage door opened' },
      { time: rel(-STORY.sumpHigh), level: 'warn', text: 'Sump high water alarm' },
      { time: rel(-STORY.frontDoorUnlocked), level: 'info', text: 'Front door unlocked' },
      { time: rel(-STORY.leak), level: 'alarm', text: 'Basement water leak' },
      { time: rel(-STORY.goodMorning), level: 'info', text: 'Good Morning scene activated' },
    ].sort((a, b) => b.time.localeCompare(a.time)),
  }),

  // Wind
  'sensor.wind_speed': ent('sensor.wind_speed', '8.4', {
    friendly_name: 'Wind Speed',
    unit_of_measurement: 'mph',
  }),
  'sensor.wind_direction': ent('sensor.wind_direction', '247', {
    friendly_name: 'Wind Direction',
    unit_of_measurement: '°',
  }),

  // Sun / Moon. State and position are read from the local clock once, at
  // page load (see demoSunAt), so a page opened at midnight says NIGHT. They
  // do not move after that: a demo tab left open from the afternoon keeps
  // saying DAY until it is reloaded. Left that way on purpose. A timer would
  // have to call setEntity('sun.sun'), and that writes to the same pool the
  // live Home Assistant states are laid over, so inside HA it would fight the
  // real sun entity. Keep the rising and setting times equal to SUNRISE_MIN
  // and SUNSET_MIN.
  'sun.sun': ent('sun.sun', SUN.up ? 'above_horizon' : 'below_horizon', {
    next_dawn: nextClock(5, 30),
    next_dusk: nextClock(21, 0),
    next_midnight: nextClock(1, 15),
    next_noon: nextClock(13, 15),
    next_rising: nextClock(6, 0),
    next_setting: nextClock(20, 30),
    elevation: SUN.elevation,
    azimuth: SUN.azimuth,
  }),
  'sensor.moon_phase': ent('sensor.moon_phase', 'waxing_gibbous', { friendly_name: 'Moon' }),

  // Heatmap source: 28 days of daily energy
  'sensor.daily_energy': ent('sensor.daily_energy', '38.2', {
    friendly_name: 'Daily Energy',
    unit_of_measurement: 'kWh',
    history_28d: [
      22, 27, 31, 28, 24, 35, 41, 38, 29, 26, 30, 33, 36, 42, 45, 39, 32, 28, 25, 27, 31, 34, 38, 41, 36, 30,
      33, 38,
    ],
  }),

  // Network
  'sensor.internet_status': ent('sensor.internet_status', 'online', {
    friendly_name: 'Internet',
    download_mbps: 940,
    upload_mbps: 38,
    ping_ms: 14,
  }),

  // Server stats
  'sensor.ha_cpu': ent('sensor.ha_cpu', '23.4', { friendly_name: 'HA CPU', unit_of_measurement: '%' }),
  'sensor.ha_memory': ent('sensor.ha_memory', '58.7', {
    friendly_name: 'HA Memory',
    unit_of_measurement: '%',
  }),
  'sensor.ha_disk': ent('sensor.ha_disk', '34.2', { friendly_name: 'HA Disk', unit_of_measurement: '%' }),

  // Vacuum
  'vacuum.living_room': ent('vacuum.living_room', 'docked', {
    friendly_name: 'Roomba',
    battery_level: 87,
    fan_speed: 'auto',
    fan_speed_list: ['eco', 'auto', 'performance'],
    supported_features: 12347,
  }),

  // Beehive
  'sensor.beehive_weight': ent('sensor.beehive_weight', '47.3', {
    friendly_name: 'Hive 1 Weight',
    unit_of_measurement: 'lb',
  }),
  'sensor.beehive_temp': ent('sensor.beehive_temp', '92', {
    friendly_name: 'Hive 1 Temp',
    unit_of_measurement: '°F',
  }),
  'sensor.beehive_humidity': ent('sensor.beehive_humidity', '58', {
    friendly_name: 'Hive 1 Humidity',
    unit_of_measurement: '%',
  }),

  // Irrigation zones
  'switch.irrigation_zone_1': ent('switch.irrigation_zone_1', 'off', { friendly_name: 'Lawn Front' }),
  'switch.irrigation_zone_2': ent('switch.irrigation_zone_2', 'on', { friendly_name: 'Garden' }),
  'switch.irrigation_zone_3': ent('switch.irrigation_zone_3', 'off', { friendly_name: 'Beds' }),
  'switch.irrigation_zone_4': ent('switch.irrigation_zone_4', 'off', { friendly_name: 'Orchard' }),

  // Trash schedule
  'sensor.trash_pickup': ent('sensor.trash_pickup', String(TRASH_IN_DAYS), {
    friendly_name: 'Trash Pickup',
    next_date: relDate(TRASH_IN_DAYS),
    next_type: 'recycling',
    days_until: TRASH_IN_DAYS,
  }),

  // Generator
  'sensor.generator': ent('sensor.generator', 'standby', {
    friendly_name: 'Generac',
    fuel_level: 78,
    last_run: rel(-STORY.generatorRan),
    runtime_hours: 42.5,
  }),

  // Mailbox
  'sensor.mailbox': ent('sensor.mailbox', '3', {
    friendly_name: 'Mailbox',
    packages: 2,
    mail: 1,
    last_delivery: rel(-STORY.mailDelivered),
  }),

  // Timer
  'timer.oven': ent('timer.oven', 'active', {
    friendly_name: 'Oven Timer',
    duration: '01:30:00',
    remaining: '00:24:18',
    finishes_at: rel(STORY.ovenTimerLeft),
  }),
  'timer.irrigation': ent('timer.irrigation', 'idle', {
    friendly_name: 'Irrigation',
    duration: '00:30:00',
    remaining: '00:00:00',
  }),

  // HVAC schedule (custom: setpoints by hour 0-23)
  'sensor.hvac_schedule_living_room': ent('sensor.hvac_schedule_living_room', 'active', {
    friendly_name: 'Living Room Schedule',
    schedule: [
      62, 62, 62, 62, 62, 62, 68, 70, 70, 68, 68, 68, 68, 68, 68, 68, 68, 70, 72, 72, 70, 68, 66, 64,
    ],
    // No current_hour on purpose (it was pinned at 13). Without it the tile
    // reads the local clock, so the NOW marker agrees with the header clock.
  }),

  // ---- new in round 5 -----------------------------------------------------

  // ClimateThermostatTile (richer climate entity)
  'climate.thermostat_main': ent('climate.thermostat_main', 'heat', {
    friendly_name: 'Main Thermostat',
    current_temperature: 68.5,
    temperature: 70,
    hvac_modes: ['off', 'heat', 'cool', 'auto', 'heat_cool'],
    hvac_action: 'heating',
    fan_modes: ['auto', 'on', 'circulate'],
    fan_mode: 'auto',
    preset_modes: ['none', 'eco', 'comfort', 'away', 'sleep'],
    preset_mode: 'comfort',
    current_humidity: 42,
    unit_of_measurement: '°F',
    min_temp: 50,
    max_temp: 90,
    target_temp_step: 1,
  }),

  // AirPurifierTile
  'fan.living_room_purifier': ent('fan.living_room_purifier', 'on', {
    friendly_name: 'Air Purifier',
    percentage: 50,
    percentage_step: 25,
    preset_modes: ['auto', 'sleep', 'turbo'],
    preset_mode: 'auto',
  }),
  'sensor.air_pm1': ent('sensor.air_pm1', '4', { friendly_name: 'PM1', unit_of_measurement: 'µg/m³' }),
  'sensor.air_pm25': ent('sensor.air_pm25', '12', { friendly_name: 'PM2.5', unit_of_measurement: 'µg/m³' }),
  'sensor.air_pm10': ent('sensor.air_pm10', '18', { friendly_name: 'PM10', unit_of_measurement: 'µg/m³' }),
  'sensor.air_filter_life': ent('sensor.air_filter_life', '67', {
    friendly_name: 'Filter Life',
    unit_of_measurement: '%',
  }),

  // LightFanTile
  'fan.ceiling_fan': ent('fan.ceiling_fan', 'on', {
    friendly_name: 'Ceiling Fan',
    percentage: 50,
    percentage_step: 25,
    direction: 'forward',
    preset_modes: ['breeze', 'whoosh'],
    preset_mode: null,
  }),

  // CurtainTile
  'cover.living_room_curtains': ent('cover.living_room_curtains', 'open', {
    friendly_name: 'Living Curtains',
    device_class: 'curtain',
    current_position: 80,
    supported_features: 15,
  }),

  // BlindsTile
  'cover.bedroom_blinds': ent('cover.bedroom_blinds', 'open', {
    friendly_name: 'Bedroom Blinds',
    device_class: 'blind',
    current_position: 60,
    supported_features: 15,
  }),

  // NASTile
  'sensor.nas_storage': ent('sensor.nas_storage', '42', {
    friendly_name: 'NAS Storage',
    unit_of_measurement: '%',
    total_tb: 24,
    used_tb: 10.1,
    read_mbps: 12.4,
    write_mbps: 5.7,
    connected_users: 3,
  }),

  // SpeedTestTile
  'sensor.speedtest': ent('sensor.speedtest', 'idle', {
    friendly_name: 'Speedtest',
    download: 942.1,
    upload: 35.8,
    ping: 16,
    last_run: rel(-STORY.speedtestRan),
  }),

  // StarlinkTile
  'sensor.starlink': ent('sensor.starlink', 'online', {
    friendly_name: 'Starlink',
    download_mbps: 187,
    upload_mbps: 18,
    ping_ms: 38,
    obstruction_pct: 1.2,
    uptime_pct: 99.4,
  }),

  // UDMTile
  'sensor.udm': ent('sensor.udm', 'online', {
    friendly_name: 'UDM Pro',
    wan_status: 'connected',
    clients_count: 28,
    download_mbps: 124,
    upload_mbps: 8,
    uptime_days: 42,
  }),

  // VehicleTile
  'sensor.tesla_model3': ent('sensor.tesla_model3', 'parked', {
    friendly_name: 'Model 3',
    battery_level: 67,
    range_miles: 192,
    locked: true,
    climate_on: false,
    charging: false,
  }),
  'lock.tesla_model3_lock': ent('lock.tesla_model3_lock', 'locked', { friendly_name: 'Tesla Lock' }),
  'climate.tesla_model3_climate': ent('climate.tesla_model3_climate', 'off', {
    friendly_name: 'Tesla Climate',
  }),
  // What the Vehicle tile's Start button presses. A button entity's state is
  // the time of its last press, or 'unknown' before the first one.
  'button.tesla_model3_remote_start': ent('button.tesla_model3_remote_start', 'unknown', {
    friendly_name: 'Tesla Remote Start',
  }),

  // LaundryTile
  'sensor.washing_machine': ent('sensor.washing_machine', 'running', {
    friendly_name: 'Washer',
    cycle: 'Heavy Duty',
    time_remaining: '0:48',
  }),
  'sensor.dryer': ent('sensor.dryer', 'idle', { friendly_name: 'Dryer', cycle: '—', time_remaining: '0:00' }),

  // CountdownTile
  'sensor.vacation_countdown': ent('sensor.vacation_countdown', '23', {
    friendly_name: 'Vacation',
    target_iso: relDate(23),
    repeat: 'none',
  }),

  // ApplianceTile (Samsung-ish via SmartThings)
  'sensor.dishwasher': ent('sensor.dishwasher', 'running', {
    friendly_name: 'Dishwasher',
    cycle: 'Normal',
    time_remaining: '0:32',
    power_w: 1400,
  }),
  'sensor.oven': ent('sensor.oven', 'preheating', {
    friendly_name: 'Oven',
    current_temp: 387,
    target_temp: 425,
    unit: '°F',
    power_w: 2400,
  }),
  'sensor.microwave': ent('sensor.microwave', 'idle', {
    friendly_name: 'Microwave',
    cycle: '—',
    time_remaining: '0:00',
  }),
  'sensor.stovetop': ent('sensor.stovetop', 'on', { friendly_name: 'Stovetop', power_w: 1800 }),
  'sensor.refrigerator': ent('sensor.refrigerator', 'cooling', {
    friendly_name: 'Refrigerator',
    fridge_temp: 38,
    freezer_temp: 0,
    unit: '°F',
    door_open: false,
    power_w: 110,
  }),

  // HomelabTile hosts
  'sensor.nas_cpu': ent('sensor.nas_cpu', '12.3', { friendly_name: 'NAS CPU', unit_of_measurement: '%' }),
  'sensor.nas_memory': ent('sensor.nas_memory', '64.1', {
    friendly_name: 'NAS RAM',
    unit_of_measurement: '%',
  }),
  'sensor.docker_host_cpu': ent('sensor.docker_host_cpu', '38.4', {
    friendly_name: 'Docker CPU',
    unit_of_measurement: '%',
  }),
  'sensor.docker_host_memory': ent('sensor.docker_host_memory', '47.2', {
    friendly_name: 'Docker RAM',
    unit_of_measurement: '%',
  }),
};

function toArray(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

// Small seeded random source (mulberry32), returns numbers in 0..1.
// Notes to self: Math.random redrew every demo chart on each reload. Seeding
// from the entity id (see the history provider at the bottom) keeps the demo,
// and screenshots of it, the same from one load to the next.
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// The range a made-up history must stay inside, from what the entity says it
// measures. Either end can be infinite.
export function historyLimits(current: number, attrs: Record<string, unknown>): { lo: number; hi: number } {
  const unit = attrs.unit_of_measurement;
  const cls = attrs.device_class;
  let lo = -Infinity;
  let hi = Infinity;
  if (unit === '%' || cls === 'humidity' || cls === 'battery' || cls === 'moisture') {
    lo = 0;
    hi = 100;
  } else if (unit === '°') {
    // A bearing, like wind direction.
    lo = 0;
    hi = 360;
  } else if (cls !== 'temperature' && unit !== '°F' && unit !== '°C' && current >= 0) {
    // Power, energy, speed, pressure, weight, counts: none of them go below
    // zero. Temperatures can, and so can anything already reading negative
    // (battery power while charging), so those are left open.
    lo = 0;
  }
  // Never fence out the reading itself.
  return { lo: Math.min(lo, current), hi: Math.max(hi, current) };
}

// Made-up history for a demo entity: a walk that keeps getting pulled back
// toward the current value, so it wanders without drifting away, and ends on
// the current value without a jump.
//
// Notes to self: the old version was a free random walk with its last point
// overwritten by the current value. That drew a cliff at the right edge of
// every sparkline (it read as a sensor fault) and let a power sensor dip below
// zero.
//
// This one is built backwards. It starts on the current value and steps into
// the past, then the list is flipped. The newest points are therefore the ones
// closest to the current value, and the last step is an ordinary step. (A
// forward walk with the leftover gap ramped out over the last 10 points was
// tried first. It put a visible slope on the tail whenever the walk happened
// to end far from the reading.)
export function fakeHistory(
  currentValue: number,
  totalPoints: number,
  {
    lo = -Infinity,
    hi = Infinity,
    rand = Math.random,
  }: { lo?: number; hi?: number; rand?: () => number } = {},
): number[] {
  const n = Math.floor(totalPoints);
  if (n <= 0) return [];

  // Typical distance from the current value. The floor keeps a reading near
  // zero from drawing a dead flat line.
  const spread = Math.max(Math.abs(currentValue) * 0.05, 0.5);
  // Share of the gap to the current value closed on each step.
  const pull = 0.05;
  // Size of the random step. With this pull, 0.54 makes the walk settle at a
  // standard deviation of about one spread.
  const kick = spread * 0.54;

  const newestFirst = [currentValue];
  let val = currentValue;
  for (let i = 1; i < n; i++) {
    val += pull * (currentValue - val) + (rand() * 2 - 1) * kick;
    // Clamp the walk itself, not just the output, so it leaves a limit as
    // soon as the next step points away from it.
    val = Math.min(hi, Math.max(lo, val));
    newestFirst.push(val);
  }
  return newestFirst.reverse();
}

export function createMockStore(): HassStore {
  const store = new HassStore(initialStates);

  store.setServiceHandler((domain, service, serviceData, target) => {
    const ids = toArray(target?.entity_id);
    if (!ids.length) return;

    for (const id of ids) {
      const cur = store.getEntity(id);
      if (!cur) continue;

      const key = `${domain}.${service}`;
      switch (key) {
        case 'switch.turn_on':
          store.setEntity(id, { state: 'on' });
          break;
        case 'switch.turn_off':
          store.setEntity(id, { state: 'off' });
          break;
        case 'light.turn_on': {
          const attrs: Record<string, unknown> = { ...cur.attributes };
          const brightPct = serviceData?.brightness_pct;
          const brightAbs = serviceData?.brightness;
          const rgb = serviceData?.rgb_color;
          const hs = serviceData?.hs_color;
          if (typeof brightPct === 'number') attrs.brightness = Math.round((brightPct / 100) * 255);
          else if (typeof brightAbs === 'number') attrs.brightness = brightAbs;
          // Like HA, keep hs_color and rgb_color in step whichever one the
          // caller sent, so a tile reading either sees the new color.
          if (Array.isArray(rgb) && rgb.length === 3) {
            attrs.rgb_color = rgb;
            attrs.hs_color = rgbToHs(rgb[0], rgb[1], rgb[2]);
          } else if (Array.isArray(hs) && hs.length === 2) {
            attrs.hs_color = hs;
            attrs.rgb_color = hsToRgb(hs[0], hs[1]);
          }
          store.setEntity(id, { state: 'on', attributes: attrs });
          break;
        }
        case 'light.turn_off':
          store.setEntity(id, { state: 'off' });
          break;
        case 'switch.toggle':
        case 'light.toggle':
        case 'homeassistant.toggle':
          store.setEntity(id, { state: cur.state === 'on' ? 'off' : 'on' });
          break;
        case 'climate.set_temperature': {
          const t = serviceData?.temperature;
          if (typeof t === 'number')
            store.setEntity(id, { attributes: { ...cur.attributes, temperature: t } });
          break;
        }
        case 'climate.set_hvac_mode': {
          const m = serviceData?.hvac_mode;
          if (typeof m === 'string') store.setEntity(id, { state: m });
          break;
        }
        case 'climate.set_fan_mode': {
          const m = serviceData?.fan_mode;
          if (typeof m === 'string') store.setEntity(id, { attributes: { ...cur.attributes, fan_mode: m } });
          break;
        }
        case 'climate.set_preset_mode': {
          const m = serviceData?.preset_mode;
          if (typeof m === 'string')
            store.setEntity(id, { attributes: { ...cur.attributes, preset_mode: m } });
          break;
        }
        case 'climate.turn_on':
          store.setEntity(id, { state: 'heat' });
          break;
        case 'climate.turn_off':
          store.setEntity(id, { state: 'off' });
          break;
        case 'fan.turn_on': {
          const attrs: Record<string, unknown> = { ...cur.attributes };
          const pct = serviceData?.percentage;
          const preset = serviceData?.preset_mode;
          if (typeof pct === 'number') attrs.percentage = pct;
          if (typeof preset === 'string') attrs.preset_mode = preset;
          store.setEntity(id, { state: 'on', attributes: attrs });
          break;
        }
        case 'fan.turn_off':
          store.setEntity(id, { state: 'off' });
          break;
        case 'fan.set_percentage': {
          const pct = serviceData?.percentage;
          if (typeof pct === 'number') {
            store.setEntity(id, {
              state: pct > 0 ? 'on' : 'off',
              attributes: { ...cur.attributes, percentage: pct },
            });
          }
          break;
        }
        case 'fan.set_preset_mode': {
          const preset = serviceData?.preset_mode;
          if (typeof preset === 'string')
            store.setEntity(id, { state: 'on', attributes: { ...cur.attributes, preset_mode: preset } });
          break;
        }
        case 'fan.set_direction': {
          const dir = serviceData?.direction;
          if (typeof dir === 'string')
            store.setEntity(id, { attributes: { ...cur.attributes, direction: dir } });
          break;
        }
        case 'lock.lock':
          store.setEntity(id, { state: 'locked' });
          break;
        case 'lock.unlock':
          store.setEntity(id, { state: 'unlocked' });
          break;
        case 'cover.set_cover_position': {
          const pos = serviceData?.position;
          if (typeof pos === 'number') {
            store.setEntity(id, {
              state: pos > 0 ? 'open' : 'closed',
              attributes: { ...cur.attributes, current_position: pos },
            });
          }
          break;
        }
        case 'button.press':
          store.setEntity(id, { attributes: { ...cur.attributes } });
          break;
        case 'cover.open_cover':
          store.setEntity(id, { state: 'open', attributes: { ...cur.attributes, current_position: 100 } });
          break;
        case 'cover.close_cover':
          store.setEntity(id, { state: 'closed', attributes: { ...cur.attributes, current_position: 0 } });
          break;
        case 'cover.toggle': {
          const opening = cur.state !== 'open';
          store.setEntity(id, {
            state: opening ? 'open' : 'closed',
            attributes: { ...cur.attributes, current_position: opening ? 100 : 0 },
          });
          break;
        }
        case 'media_player.media_play':
          store.setEntity(id, { state: 'playing' });
          break;
        case 'media_player.media_pause':
          store.setEntity(id, { state: 'paused' });
          break;
        case 'media_player.media_play_pause':
          store.setEntity(id, { state: cur.state === 'playing' ? 'paused' : 'playing' });
          break;
        case 'media_player.media_stop':
          store.setEntity(id, { state: 'idle' });
          break;
        case 'media_player.media_next_track':
        case 'media_player.media_previous_track':
          store.setEntity(id, { attributes: { ...cur.attributes } });
          break;
        case 'scene.turn_on':
          // Briefly flash last_changed so subscribers re-render
          store.setEntity(id, { attributes: { ...cur.attributes } });
          break;
        case 'todo.update_item': {
          const uidArg = serviceData?.item;
          const status = serviceData?.status;
          if (typeof uidArg === 'string' && typeof status === 'string') {
            const items = (cur.attributes.items as Array<Record<string, unknown>> | undefined) ?? [];
            const next = items.map((it) => (it.uid === uidArg ? { ...it, status } : it));
            const remaining = next.filter((it) => it.status !== 'completed').length;
            store.setEntity(id, { state: String(remaining), attributes: { ...cur.attributes, items: next } });
          }
          break;
        }
        case 'vacuum.start':
          store.setEntity(id, { state: 'cleaning' });
          break;
        case 'vacuum.return_to_base':
          store.setEntity(id, { state: 'returning' });
          break;
        case 'vacuum.stop':
          store.setEntity(id, { state: 'idle' });
          break;
        case 'timer.start':
          store.setEntity(id, { state: 'active' });
          break;
        case 'timer.pause':
          store.setEntity(id, { state: 'paused' });
          break;
        case 'timer.cancel':
          store.setEntity(id, { state: 'idle' });
          break;
        default:
          break;
      }
    }
  });

  const historyCache = new Map<string, number[]>();
  store.setHistoryProvider((entityId, points) => {
    let h = historyCache.get(entityId);
    if (!h) {
      const entity = store.getEntity(entityId);
      if (!entity) return [];
      const cur = parseFloat(entity.state);
      if (!Number.isFinite(cur)) return [];
      h = fakeHistory(cur, Math.max(points, 120), {
        ...historyLimits(cur, entity.attributes),
        rand: seededRandom(hashId(entityId)),
      });
      historyCache.set(entityId, h);
    }
    return h.slice(-points);
  });

  return store;
}
