// Demo entity pool used for local development and as the seed pool inside
// Home Assistant. When Realm runs under HA, `HassStore.syncFromLive()`
// overlays the live `hass.states` on top of these so real entities win on
// entity-id collisions; demo entries fill any gaps so unmapped tiles stay
// interactive. Edit-mode REMAP and BUILD FROM HA help swap these demo IDs
// for real ones. See WIKI sections 5 and 9 for the live/demo data model.
import type { HassEntity } from '../types';
import { demoDays, demoHours } from './demoForecast';
import { createDemoHistory } from './demoHistory';
import { HassStore } from './HassStore';
import { uid } from './uid';
import { positionAt } from '../components/tiles/media';
import { readTimer } from '../components/tiles/timer';
import { hsToRgb, kelvinToRgb, rgbToHs } from '../format/color';
import { SAMPLE_REGISTRIES } from '../house/sampleHouse';
import { BACKYARD, FRONT_PORCH } from './demoPictures';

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

// The same moment written like rel() does, in UTC, for lists that are sorted as text.
const atClock = (days: number, clock: string) => new Date(relAt(days, clock)).toISOString();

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
  dishwasherLeaked: 342,
  dishwasherDry: 336,
  goodMorning: minsSinceClock(7, 0),
  generatorRan: 6 * DAY_MIN,
  // The sprinklers go round once a day, one zone after the other. The lawn is
  // done, the garden has this long behind it and this long to go.
  gardenWatered: 18,
  gardenLeft: 11.6,
  // Minutes until the two machines are done. The same as their time_remaining.
  washerLeft: 48,
  dishwasherLeft: 32,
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
// "random, but the same on every load": the default ages just below.
// (Demo history is seeded the same way, with its own copy of this hash in
// demoHistory.ts. That file cannot import from here: this one imports it.)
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
  // Emptied before dinner on the day of its last delivery.
  'sensor.mailbox_barn': minsSinceClock(17, 20) + DAY_MIN,
  'sensor.speedtest': STORY.speedtestRan,
  'sensor.speedtest_download': STORY.speedtestRan,
  'sensor.speedtest_upload': STORY.speedtestRan,
  'sensor.speedtest_ping': STORY.speedtestRan,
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
  'switch.irrigation_zone_1': STORY.gardenWatered + 1,
  'switch.irrigation_zone_2': STORY.gardenWatered,
  'timer.irrigation': STORY.gardenWatered,
  // These two are next, so their last turn was yesterday.
  'switch.irrigation_zone_3': DAY_MIN - STORY.gardenLeft - 24,
  'switch.irrigation_zone_4': DAY_MIN - STORY.gardenLeft - 50,
  'camera.backyard': 2,
  'vacuum.living_room': 190,
  'vacuum.upstairs': 17,
  'vacuum.workshop': 44,
  // Nothing has burned lately.
  'binary_sensor.smoke_basement': 41 * DAY_MIN,
  // The line has been up since the last outage, 26 days ago.
  'sensor.internet_status': 26 * DAY_MIN,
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
  // The other three kinds of light a color pane meets: colors and whites, off,
  // and whites alone.
  'light.reading_lamp': ent('light.reading_lamp', 'on', {
    friendly_name: 'Reading Lamp',
    brightness: 166,
    color_mode: 'color_temp',
    color_temp_kelvin: 2700,
    min_color_temp_kelvin: 2000,
    max_color_temp_kelvin: 6500,
    rgb_color: [255, 167, 88],
    hs_color: [28.4, 65.5],
    supported_color_modes: ['color_temp', 'hs'],
  }),
  'light.shelf_strip': ent('light.shelf_strip', 'off', {
    friendly_name: 'Shelf Strip',
    supported_color_modes: ['hs'],
  }),
  'light.pantry': ent('light.pantry', 'on', {
    friendly_name: 'Pantry',
    brightness: 230,
    color_mode: 'color_temp',
    color_temp_kelvin: 4000,
    min_color_temp_kelvin: 2700,
    max_color_temp_kelvin: 5000,
    rgb_color: [255, 206, 166],
    supported_color_modes: ['color_temp'],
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
    friendly_name: 'Boiler Pressure',
    unit_of_measurement: 'psi',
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
    hvac_action: 'heating',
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
    hvac_action: 'cooling',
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
    dew_point: 41,
    uv_index: 2,
    visibility: 10,
    visibility_unit: 'mi',
    // Home Assistant sends these two when somebody asks. A sample has them here, where
    // useForecast looks for them. Bits: a daily and an hourly forecast.
    supported_features: 3,
    forecast: demoDays(T0),
    forecast_hourly: demoHours(T0, 54),
  }),
  'camera.front_porch': ent('camera.front_porch', 'idle', {
    friendly_name: 'Front Porch',
    entity_picture: FRONT_PORCH,
    motion_detected: false,
  }),
  'camera.backyard': ent('camera.backyard', 'recording', {
    friendly_name: 'Backyard',
    entity_picture: BACKYARD,
    motion_detected: true,
  }),
  // One with no picture to show, which happens to every camera some day.
  'camera.driveway': ent('camera.driveway', 'idle', { friendly_name: 'Driveway', entity_picture: null }),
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
  // Where part of those 4.5 kW goes, for the Sankey pane. They add up to less
  // than Home on purpose: nobody has a meter on everything, and the rest shows as
  // Unmetered.
  'sensor.kitchen_power': ent('sensor.kitchen_power', '1.9', {
    friendly_name: 'Kitchen',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.water_heater_power': ent('sensor.water_heater_power', '1.2', {
    friendly_name: 'Water Heater',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.laundry_power': ent('sensor.laundry_power', '0.5', {
    friendly_name: 'Laundry',
    unit_of_measurement: 'kW',
    device_class: 'power',
  }),
  'sensor.lights_power': ent('sensor.lights_power', '0.3', {
    friendly_name: 'Lights',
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
    media_position_updated_at: rel(0),
    volume_level: 0.35,
    source: 'Spotify',
    source_list: ['Spotify', 'Radio', 'TV', 'Line in'],
    entity_picture: null,
    // Pause, seek, volume, mute, previous, next, on, off, source, play.
    supported_features: 18879,
  }),
  // Off, a film that is paused, and a player that has only a title.
  'media_player.kitchen': ent('media_player.kitchen', 'off', {
    friendly_name: 'Kitchen Speaker',
    supported_features: 18879,
  }),
  'media_player.tv': ent('media_player.tv', 'paused', {
    friendly_name: 'Living Room TV',
    media_title: 'The One Where the Whole House Watches the Moon Landing',
    media_series_title: 'Homestead Nights',
    media_season: 2,
    media_episode: 7,
    media_duration: 3260,
    media_position: 1431,
    media_position_updated_at: rel(-6),
    volume_level: 0.6,
    source: 'Plex',
    supported_features: 18879,
  }),
  // The one with a cover, drawn here so that the demo loads nothing.
  'media_player.den': ent('media_player.den', 'playing', {
    friendly_name: 'Den',
    media_title: 'Morning Chores',
    media_artist: 'The Gate Hinges',
    media_album_name: 'Frost Dates',
    media_duration: 214,
    media_position: 61,
    media_position_updated_at: rel(0),
    volume_level: 0.45,
    is_volume_muted: false,
    source: 'Radio',
    source_list: ['Spotify', 'Radio', 'TV', 'Line in'],
    entity_picture: `data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><path fill="#1f3a4d" d="M0 0h300v300H0z"/><circle cx="206" cy="112" r="52" fill="#e8b04a"/><path fill="#2f5d50" d="M0 190l90-60 80 70 60-40 70 50v90H0z"/><path fill="#173029" d="M0 240l110-40 190 50v50H0z"/></svg>',
    )}`,
    supported_features: 18879,
  }),
  'media_player.office': ent('media_player.office', 'idle', {
    friendly_name: 'Office Radio',
    volume_level: 0.2,
    supported_features: 16517,
  }),

  // -- new entities for the 20-tile expansion -------------------------------
  // CalendarTile
  'calendar.home': ent('calendar.home', 'on', {
    friendly_name: 'Home Calendar',
    // Soonest first, as HA sends them. Sorted here because the dentist can be
    // today or tomorrow afternoon, which is before or after the stand-up.
    // Every start is a relAt() string, and those sort as text.
    all_events: [
      {
        start: relAt(DENTIST_DAY, '15:00'),
        end: relAt(DENTIST_DAY, '16:00'),
        summary: 'Dentist',
        location: 'Main Street 12',
      },
      { start: relAt(1, '09:00'), end: relAt(1, '10:00'), summary: 'Stand-up', location: 'Video call' },
      { start: relAt(2, '14:00'), end: relAt(2, '17:00'), summary: 'Yard work' },
      { start: relAt(4, '19:00'), end: relAt(4, '21:00'), summary: 'Dinner with User 2' },
      // All day: a date and no time, and it ends on the day after.
      { start: relDate(6), end: relDate(7), summary: 'School closed' },
      { start: relAt(7, '10:30'), end: relAt(7, '12:00'), summary: 'Furnace service' },
      { start: relAt(9, '17:00'), end: relAt(9, '18:00'), summary: 'Piano lesson' },
      { start: relAt(12, '08:15'), end: relAt(12, '09:00'), summary: 'Car inspection' },
    ].sort((a, b) => a.start.localeCompare(b.start)),
  }),

  // TodoListTile. Like HA, the state is the number of open (needs_action)
  // items: three below. It said 4 once. The tile counts the items itself, so
  // the mismatch only showed where the raw state is printed (detail view).
  'todo.house_chores': ent('todo.house_chores', '3', {
    friendly_name: 'House Chores',
    items: [
      // The evening before the pickup.
      { uid: '1', summary: 'Take out trash', status: 'needs_action', due: relDate(TRASH_IN_DAYS - 1) },
      { uid: '2', summary: 'Mow lawn', status: 'needs_action' },
      { uid: '3', summary: 'Replace furnace filter', status: 'completed' },
      // The tank is low (sensor.propane_level).
      { uid: '4', summary: 'Order propane', status: 'needs_action', due: relDate(4) },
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
  // Home Assistant puts the name of the zone in the state, or not_home for
  // nowhere it knows. One of each.
  'person.user_2': ent('person.user_2', 'Work', {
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
  // As in HA: the state is the moment of the last run ('unknown' before the first),
  // and entity_id lists what the scene sets.
  'scene.movie_night': ent('scene.movie_night', rel(-2 * DAY_MIN - 85), {
    friendly_name: 'Movie Night',
    entity_id: [
      'light.living_room_dimmer',
      'light.living_room_accent',
      'light.kitchen_main',
      'cover.living_room_curtains',
    ],
  }),
  'scene.good_morning': ent('scene.good_morning', rel(-STORY.goodMorning), {
    friendly_name: 'Good Morning',
    entity_id: [
      'light.kitchen_main',
      'cover.bedroom_blinds',
      'cover.living_room_curtains',
      'light.master_bedroom',
      'switch.porch_light',
      'fan.ceiling_fan',
      'climate.living_room',
    ],
  }),
  'scene.bedtime': ent('scene.bedtime', rel(-minsSinceClock(22, 40)), {
    friendly_name: 'Bedtime',
    entity_id: ['light.master_bedroom', 'light.kitchen_main', 'cover.bedroom_blinds'],
  }),
  // Never run, and it does not say what it sets.
  'scene.away_mode': ent('scene.away_mode', 'unknown', { friendly_name: 'Away Mode' }),

  // Notifications
  'sensor.notifications': ent('sensor.notifications', '8', {
    friendly_name: 'Notifications',
    // Newest first. Sorted here because Good Morning is pinned to 7:00, so
    // where it falls among the others depends on when the page loaded. Every
    // time is a rel() string (UTC ISO), and those sort as text.
    items: [
      ['cover.garage_door', rel(-STORY.garageOpened), 'info', 'Garage door opened'],
      ['binary_sensor.sump_high_water', rel(-STORY.sumpHigh), 'alarm', 'Sump high water', null],
      ['binary_sensor.front_door', rel(-STORY.frontDoorUnlocked), 'info', 'Front door unlocked'],
      ['binary_sensor.water_leak_basement', rel(-STORY.leak), 'alarm', 'Basement water leak', null],
      // One that is over. Of the dishwasher, which has no entity here to contradict it.
      ['', rel(-STORY.dishwasherLeaked), 'alarm', 'Dishwasher leak detected', rel(-STORY.dishwasherDry)],
      ['scene.good_morning', rel(-STORY.goodMorning), 'info', 'Good Morning scene activated'],
      ['scene.bedtime', atClock(-1, '22:40'), 'info', 'Bedtime scene activated'],
      // Not of a device: a notification, to dismiss in the window.
      ['dryer', atClock(-1, '21:15'), 'info', 'Dryer finished'],
    ]
      .map(([about, time, level, text, until]) => ({
        time: String(time),
        level,
        text,
        ...(until !== undefined && { until }),
        ...(about && { [String(about).includes('.') ? 'entity_id' : 'notification_id']: about }),
      }))
      .sort((a, b) => b.time.localeCompare(a.time)),
  }),

  // Wind
  'sensor.wind_speed': ent('sensor.wind_speed', '8.4', {
    friendly_name: 'Wind Speed',
    unit_of_measurement: 'mph',
  }),
  'sensor.wind_gust': ent('sensor.wind_gust', '14.2', {
    friendly_name: 'Wind Gust',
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

  // What a real house has, and no list of days in it: a meter that never starts over, and
  // one that also counts back what the roof sends out. Their past is in demoHistory.ts.
  'sensor.house_meter': ent('sensor.house_meter', '12856.41', {
    friendly_name: 'House Meter',
    unit_of_measurement: 'kWh',
    device_class: 'energy',
    state_class: 'total_increasing',
  }),
  'sensor.grid_meter': ent('sensor.grid_meter', '354.26', {
    friendly_name: 'Grid, net',
    unit_of_measurement: 'kWh',
    device_class: 'energy',
    state_class: 'total',
  }),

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
  // The same three figures as sensors of their own. An attribute has no
  // history in HA, so the Network pane can only draw a trend from these.
  // Change them together with the attributes above.
  'sensor.wan_download': ent('sensor.wan_download', '940', {
    friendly_name: 'WAN Download',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.wan_upload': ent('sensor.wan_upload', '38', {
    friendly_name: 'WAN Upload',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.wan_ping': ent('sensor.wan_ping', '14', {
    friendly_name: 'WAN Ping',
    unit_of_measurement: 'ms',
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
    fan_speed: 'auto',
    fan_speed_list: ['eco', 'auto', 'performance'],
    // Start, pause, stop, return home, suction, battery, locate.
    supported_features: 12924,
  }),
  // The battery is a sensor of its own, as in a real house.
  'sensor.living_room_vacuum_battery': ent('sensor.living_room_vacuum_battery', '87', {
    friendly_name: 'Roomba Battery',
    device_class: 'battery',
    unit_of_measurement: '%',
  }),
  'sensor.upstairs_vacuum_battery': ent('sensor.upstairs_vacuum_battery', '64', {
    friendly_name: 'Upstairs Robot Battery',
    device_class: 'battery',
    unit_of_measurement: '%',
  }),
  'sensor.workshop_vacuum_battery': ent('sensor.workshop_vacuum_battery', '14', {
    friendly_name: 'Workshop Robot Battery',
    device_class: 'battery',
    unit_of_measurement: '%',
  }),
  // One at work, and one that got no further.
  'vacuum.upstairs': ent('vacuum.upstairs', 'cleaning', {
    friendly_name: 'Upstairs Robot',
    fan_speed: 'performance',
    fan_speed_list: ['eco', 'auto', 'performance'],
    supported_features: 12924,
  }),
  'vacuum.workshop': ent('vacuum.workshop', 'error', {
    friendly_name: 'Workshop Robot',
    fan_speed: 'auto',
    fan_speed_list: ['eco', 'auto', 'performance'],
    error: 'Brush is stuck',
    supported_features: 12924,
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

  // A second box with nothing in it: what the pane looks like most of the day.
  'sensor.mailbox_barn': ent('sensor.mailbox_barn', '0', {
    friendly_name: 'Barn mailbox',
    packages: 0,
    mail: 0,
    last_delivery: rel(-minsSinceClock(17, 20) - DAY_MIN - 230),
  }),

  // Timer
  'timer.oven': ent('timer.oven', 'active', {
    friendly_name: 'Oven Timer',
    duration: '01:30:00',
    remaining: '00:24:18',
    finishes_at: rel(STORY.ovenTimerLeft),
  }),
  'timer.tea': ent('timer.tea', 'paused', {
    friendly_name: 'Bread Proof',
    duration: '0:45:00',
    remaining: '0:12:40',
  }),
  // What is left of the zone that is running.
  'timer.irrigation': ent('timer.irrigation', 'active', {
    friendly_name: 'Irrigation',
    duration: '00:30:00',
    remaining: '00:30:00',
    finishes_at: rel(STORY.gardenLeft),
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

  // The room sensor behind it. Same reading as its current_temperature: the
  // thermostat pane draws this one's history. Change both together.
  'sensor.main_floor_temperature': ent('sensor.main_floor_temperature', '68.5', {
    friendly_name: 'Main Floor Temp',
    unit_of_measurement: '°F',
    device_class: 'temperature',
  }),
  // A second one between two setpoints, resting.
  'climate.sunroom': ent('climate.sunroom', 'heat_cool', {
    friendly_name: 'Sunroom',
    current_temperature: 71,
    target_temp_low: 66,
    target_temp_high: 74,
    hvac_modes: ['off', 'heat', 'cool', 'heat_cool'],
    hvac_action: 'idle',
    unit_of_measurement: '°F',
    min_temp: 50,
    max_temp: 90,
    target_temp_step: 1,
  }),

  // An air conditioner that is off. It has no room sensor, and Home Assistant sends
  // null for a temperature that does not apply.
  'climate.guest_ac': ent('climate.guest_ac', 'off', {
    friendly_name: 'Guest AC',
    current_temperature: null,
    temperature: null,
    hvac_modes: ['off', 'cool', 'fan_only'],
    fan_modes: ['auto', 'low', 'high'],
    fan_mode: 'auto',
    temperature_unit: '°F',
    min_temp: 61,
    max_temp: 86,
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

  // A second one, for the other half of the scale: off, in bad air, with a filter
  // that is due.
  'fan.workshop_purifier': ent('fan.workshop_purifier', 'off', {
    friendly_name: 'Workshop Purifier',
    percentage: 0,
    percentage_step: 33.33,
    preset_modes: ['auto', 'sleep', 'turbo'],
    preset_mode: null,
  }),
  'sensor.workshop_pm25': ent('sensor.workshop_pm25', '61', {
    friendly_name: 'Workshop PM2.5',
    unit_of_measurement: 'µg/m³',
  }),
  'sensor.workshop_filter_life': ent('sensor.workshop_filter_life', '6', {
    friendly_name: 'Workshop Filter',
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

  // A switched one: no speeds, no presets.
  'fan.porch_fan': ent('fan.porch_fan', 'off', { friendly_name: 'Porch Fan' }),

  // CurtainTile
  'cover.living_room_curtains': ent('cover.living_room_curtains', 'open', {
    friendly_name: 'Curtains',
    device_class: 'curtain',
    current_position: 80,
    supported_features: 15,
  }),

  'cover.bedroom_curtains': ent('cover.bedroom_curtains', 'closed', {
    friendly_name: 'Bedroom Curtains',
    device_class: 'curtain',
    current_position: 0,
    supported_features: 15,
  }),

  // BlindsTile
  // Down, with the slats half open: the only one that reports its tilt.
  'cover.office_blinds': ent('cover.office_blinds', 'closed', {
    friendly_name: 'Office Blinds',
    device_class: 'blind',
    current_position: 0,
    current_tilt_position: 50,
    supported_features: 255,
  }),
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
  // The same three as sensors of their own, one result every three hours. Change
  // them together with the attributes above.
  'sensor.speedtest_download': ent('sensor.speedtest_download', '942.1', {
    friendly_name: 'Speedtest Download',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.speedtest_upload': ent('sensor.speedtest_upload', '35.8', {
    friendly_name: 'Speedtest Upload',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.speedtest_ping': ent('sensor.speedtest_ping', '16', {
    friendly_name: 'Speedtest Ping',
    unit_of_measurement: 'ms',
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
  'sensor.starlink_downlink': ent('sensor.starlink_downlink', '187', {
    friendly_name: 'Starlink Downlink',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.starlink_uplink': ent('sensor.starlink_uplink', '18', {
    friendly_name: 'Starlink Uplink',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.starlink_ping': ent('sensor.starlink_ping', '38', {
    friendly_name: 'Starlink Ping',
    unit_of_measurement: 'ms',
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
  'sensor.udm_wan_download': ent('sensor.udm_wan_download', '124', {
    friendly_name: 'UDM WAN Download',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.udm_wan_upload': ent('sensor.udm_wan_upload', '8', {
    friendly_name: 'UDM WAN Upload',
    unit_of_measurement: 'Mbps',
    device_class: 'data_rate',
  }),
  'sensor.udm_cpu': ent('sensor.udm_cpu', '14', { friendly_name: 'UDM CPU', unit_of_measurement: '%' }),
  'sensor.udm_memory': ent('sensor.udm_memory', '61', {
    friendly_name: 'UDM Memory',
    unit_of_measurement: '%',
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
  'sensor.family_van': ent('sensor.family_van', 'parked', {
    friendly_name: 'Family Van',
    battery_level: 41,
    fuel_level: 88,
    range_miles: 14,
    charging: true,
    locked: false,
    climate_on: false,
    odometer: 31245,
    tire_pressure: 36,
  }),
  'sensor.farm_truck': ent('sensor.farm_truck', 'driving', {
    friendly_name: 'Farm Truck',
    fuel_level: 16,
    range_miles: 58,
    odometer: 128410,
  }),
  'lock.tesla_model3_lock': ent('lock.tesla_model3_lock', 'locked', { friendly_name: 'Tesla Lock' }),
  // One that needs somebody to go and look at it.
  'lock.barn': ent('lock.barn', 'jammed', { friendly_name: 'Barn Lock' }),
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
    completion_time: rel(STORY.washerLeft),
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
    completion_time: rel(STORY.dishwasherLeft),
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
  'sensor.docker_host_disk': ent('sensor.docker_host_disk', '71.5', {
    friendly_name: 'Docker Disk',
    unit_of_measurement: '%',
  }),
  // When each one booted, the way HA's own uptime sensors say it.
  'sensor.ha_uptime': ent('sensor.ha_uptime', rel(-12 * DAY_MIN), {
    friendly_name: 'HA Uptime',
    device_class: 'timestamp',
  }),
  'sensor.nas_uptime': ent('sensor.nas_uptime', rel(-96 * DAY_MIN), {
    friendly_name: 'NAS Uptime',
    device_class: 'timestamp',
  }),
  'sensor.docker_host_uptime': ent('sensor.docker_host_uptime', rel(-26 * DAY_MIN), {
    friendly_name: 'Docker Uptime',
    device_class: 'timestamp',
  }),
  // A box that is switched off, so there is one down host to look at.
  'binary_sensor.media_box_up': ent('binary_sensor.media_box_up', 'off', {
    friendly_name: 'Media Box',
    device_class: 'connectivity',
  }),
  'sensor.media_box_cpu': ent('sensor.media_box_cpu', 'unavailable', {
    friendly_name: 'Media Box CPU',
    unit_of_measurement: '%',
  }),
  'sensor.media_box_memory': ent('sensor.media_box_memory', 'unavailable', {
    friendly_name: 'Media Box RAM',
    unit_of_measurement: '%',
  }),
};

function toArray(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

// The demo controller: a zone that is started runs for half an hour, and the timer
// is idle when none does. Without this the demo counted a zone down that somebody
// had just stopped, or gave a new one what was left of the old one.
function restartWaterTimer(store: HassStore, zoneId: string): void {
  const timer = store.getEntity('timer.irrigation');
  if (!timer) return;
  const on = store.getEntity(zoneId)?.state === 'on';
  if (!on && [1, 2, 3, 4].some((n) => store.getEntity(`switch.irrigation_zone_${n}`)?.state === 'on')) return;
  store.setEntity('timer.irrigation', {
    state: on ? 'active' : 'idle',
    attributes: {
      ...timer.attributes,
      finishes_at: on ? new Date(Date.now() + 30 * MIN).toISOString() : undefined,
    },
  });
}

// A speed test takes a while. The demo's takes six seconds, and comes back with
// a result a little off the last one.
function runDemoSpeedtest(store: HassStore): void {
  store.setEntity('sensor.speedtest', { state: 'running' });
  setTimeout(() => {
    const last = store.getEntity('sensor.speedtest');
    if (!last) return;
    const near = (value: number, share: number) =>
      Math.round(value * (1 + (Math.random() - 0.5) * share) * 10) / 10;
    const [download, upload, ping] = [near(925, 0.06), near(36, 0.06), Math.round(near(16, 0.3))];
    store.setEntity('sensor.speedtest', {
      state: 'idle',
      attributes: { ...last.attributes, download, upload, ping, last_run: new Date().toISOString() },
    });
    store.setEntity('sensor.speedtest_download', { state: String(download) });
    store.setEntity('sensor.speedtest_upload', { state: String(upload) });
    store.setEntity('sensor.speedtest_ping', { state: String(ping) });
  }, 6000);
}

export function createMockStore(): HassStore {
  const store = new HassStore(initialStates);
  // Which of them stand in which room. Home Assistant's own take their place.
  store.setRegistries(SAMPLE_REGISTRIES);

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
          const kelvin = serviceData?.color_temp_kelvin;
          if (Array.isArray(rgb) && rgb.length === 3) {
            attrs.rgb_color = rgb;
            attrs.hs_color = rgbToHs(rgb[0], rgb[1], rgb[2]);
            attrs.color_mode = 'hs';
          } else if (Array.isArray(hs) && hs.length === 2) {
            attrs.hs_color = hs;
            attrs.rgb_color = hsToRgb(hs[0], hs[1]);
            attrs.color_mode = 'hs';
          } else if (typeof kelvin === 'number') {
            const white = kelvinToRgb(kelvin);
            attrs.color_temp_kelvin = kelvin;
            attrs.rgb_color = white;
            attrs.hs_color = rgbToHs(white[0], white[1], white[2]);
            attrs.color_mode = 'color_temp';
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
        case 'cover.set_cover_tilt_position': {
          const tilt = serviceData?.tilt_position;
          if (typeof tilt === 'number')
            store.setEntity(id, { attributes: { ...cur.attributes, current_tilt_position: tilt } });
          break;
        }
        case 'homeassistant.update_entity':
          if (id === 'sensor.speedtest') runDemoSpeedtest(store);
          break;
        case 'button.press':
          // As in HA, the state of a button is the time of its last press.
          store.setEntity(id, { state: new Date().toISOString() });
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
        case 'media_player.media_pause':
        case 'media_player.media_play_pause': {
          const plays = service === 'media_play_pause' ? cur.state !== 'playing' : service === 'media_play';
          // As in HA, the position is stamped again whenever playing starts or stops.
          store.setEntity(id, {
            state: plays ? 'playing' : 'paused',
            attributes: {
              ...cur.attributes,
              media_position: positionAt(cur, Date.now()),
              media_position_updated_at: new Date().toISOString(),
            },
          });
          break;
        }
        case 'media_player.media_seek': {
          const to = serviceData?.seek_position;
          if (typeof to === 'number')
            store.setEntity(id, {
              attributes: {
                ...cur.attributes,
                media_position: to,
                media_position_updated_at: new Date().toISOString(),
              },
            });
          break;
        }
        case 'media_player.volume_set': {
          const level = serviceData?.volume_level;
          if (typeof level === 'number')
            store.setEntity(id, {
              attributes: { ...cur.attributes, volume_level: level, is_volume_muted: false },
            });
          break;
        }
        case 'media_player.volume_mute':
          store.setEntity(id, {
            attributes: { ...cur.attributes, is_volume_muted: serviceData?.is_volume_muted === true },
          });
          break;
        case 'media_player.select_source':
          store.setEntity(id, { attributes: { ...cur.attributes, source: serviceData?.source } });
          break;
        case 'media_player.turn_on':
          store.setEntity(id, { state: 'idle' });
          break;
        case 'media_player.turn_off':
          store.setEntity(id, { state: 'off' });
          break;
        case 'media_player.media_stop':
          store.setEntity(id, { state: 'idle' });
          break;
        case 'media_player.media_next_track':
        case 'media_player.media_previous_track':
          // There is one song in the demo. Both start it over.
          store.setEntity(id, {
            attributes: {
              ...cur.attributes,
              media_position: 0,
              media_position_updated_at: new Date().toISOString(),
            },
          });
          break;
        case 'scene.turn_on':
          store.setEntity(id, { state: new Date().toISOString() });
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
        case 'persistent_notification.dismiss': {
          const items = (cur.attributes.items as Array<Record<string, unknown>> | undefined) ?? [];
          const left = items.filter((it) => it.notification_id !== serviceData?.notification_id);
          store.setEntity(id, { state: String(left.length), attributes: { ...cur.attributes, items: left } });
          break;
        }
        case 'vacuum.start':
          store.setEntity(id, { state: 'cleaning' });
          break;
        case 'vacuum.pause':
          store.setEntity(id, { state: 'paused' });
          break;
        case 'vacuum.set_fan_speed': {
          const speed = serviceData?.fan_speed;
          if (typeof speed === 'string')
            store.setEntity(id, { attributes: { ...cur.attributes, fan_speed: speed } });
          break;
        }
        case 'vacuum.return_to_base':
          store.setEntity(id, { state: 'returning' });
          break;
        case 'vacuum.stop':
          store.setEntity(id, { state: 'idle' });
          break;
        // As in HA: a running timer says when it ends, a paused one what is left.
        case 'timer.start': {
          const { left } = readTimer(cur, Date.now());
          const { remaining: _gone, ...rest } = cur.attributes;
          store.setEntity(id, {
            state: 'active',
            attributes: { ...rest, finishes_at: new Date(Date.now() + left * 1000).toISOString() },
          });
          break;
        }
        case 'timer.pause': {
          const { left } = readTimer(cur, Date.now());
          const { finishes_at: _end, ...rest } = cur.attributes;
          const two = (n: number) => String(n).padStart(2, '0');
          store.setEntity(id, {
            state: 'paused',
            attributes: {
              ...rest,
              remaining: `${Math.floor(left / 3600)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`,
            },
          });
          break;
        }
        case 'timer.cancel': {
          const { finishes_at: _end, remaining: _left, ...rest } = cur.attributes;
          store.setEntity(id, { state: 'idle', attributes: rest });
          break;
        }
        default:
          break;
      }
      if (id.startsWith('switch.irrigation_zone_')) restartWaterTimer(store, id);
    }
  });

  // Generated history, seeded per entity so it is the same on every read
  // (see demoHistory.ts). The store caches it and appends later changes.
  store.setHistoryProvider(createDemoHistory((entityId) => store.getEntity(entityId)));

  return store;
}
