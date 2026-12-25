// What a thing is, as far as its class, its integration and its name say. Pure.
//
// Notes to self:
// - First the device class and the integration's own key, which are the same in every
//   language. A name is the last resort, and then in the languages most installs are in.
// - `own` is what it is called on its device ("Battery level"), `all` has the device in
//   it as well ("Oil tank Level"). A tank is recognized by the second, a level by the
//   first: otherwise the WiFi signal of the oil tank is a tank.
import { phaseOf } from '../../components/tiles/cycle';
import type { Area, Device, House, Thing } from '../../house';

interface Said {
  own: string;
  all: string;
}
const said = new WeakMap<Thing, Said>();
const spoken = (text: string) => text.toLowerCase().replace(/[_.\-()/]+/g, ' ');

function sayingsOf(thing: Thing): Said {
  const known = said.get(thing);
  if (known) return known;
  const own = spoken(`${thing.short} ${thing.key ?? ''}`);
  const all = `${own} ${spoken(thing.name)} ${spoken(thing.id.slice(thing.id.indexOf('.') + 1))}`;
  const says = { own, all };
  said.set(thing, says);
  return says;
}
export const own = (thing: Thing, pattern: RegExp): boolean => pattern.test(sayingsOf(thing).own);
export const all = (thing: Thing, pattern: RegExp): boolean => pattern.test(sayingsOf(thing).all);

// Only its name, without the integration's word for it.
const called = (thing: Thing, pattern: RegExp): boolean => pattern.test(spoken(thing.short));

export const isA = (thing: Thing, ...domains: string[]): boolean => domains.includes(thing.domain);
export const has = (thing: Thing, attribute: string): boolean => thing.seen.attributes[attribute] != null;
export const classIs = (thing: Thing, ...classes: string[]): boolean =>
  thing.deviceClass != null && classes.includes(thing.deviceClass);

export const deviceOf = (thing: Thing, house: House): Device | undefined => {
  if (!thing.deviceId) return undefined;
  let byId = devicesById.get(house);
  if (!byId) devicesById.set(house, (byId = new Map(house.devices.map((d) => [d.id, d]))));
  return byId.get(thing.deviceId);
};
const devicesById = new WeakMap<House, Map<string, Device>>();

const areasById = new WeakMap<House, Map<string, Area>>();
const areaOf = (thing: Thing, house: House): Area | undefined => {
  if (!thing.areaId) return undefined;
  let byId = areasById.get(house);
  if (!byId) areasById.set(house, (byId = new Map(house.areas.map((area) => [area.id, area]))));
  return byId.get(thing.areaId);
};

// ---- numbers ------------------------------------------------------------------------

export const isPercent = (thing: Thing): boolean => thing.numeric && thing.unit === '%';

// A meter only goes up, or says since when it counts (historySeries.ts meterKind).
export const isMeter = (thing: Thing): boolean =>
  thing.numeric &&
  !own(thing, /\buptime\b/) &&
  (thing.stateClass === 'total_increasing' ||
    (thing.stateClass === 'total' && has(thing, 'last_reset')) ||
    has(thing, 'history_28d') ||
    // An integration that says energy and forgets the rest: it counts, whatever it says.
    (classIs(thing, 'energy', 'gas', 'water') && thing.stateClass !== 'measurement'));

const LEVEL = /\b(level|fill|full|remaining|left|tank|salt|f(ü|u)llstand|niveau|nivel|livello|stand)\b/;
const TANK =
  /\b(tank|oil|propane|lpg|cistern|salt|softener|reservoir|rain ?(water|barrel)|heating oil|heiz(ö|o)l|zisterne|(ö|o)ltank|cuve|citerne|fuel|diesel|pellets?|silo|gas bottle|water butt)\b/;
const NO_TANK = /\b(signal|wifi|quality|battery|humidity|moisture|temperature|voltage|days|hours?)\b/;

// How full something is that is filled and runs empty. In percent, or it cannot be drawn.
export const isTankLevel = (thing: Thing): boolean =>
  isPercent(thing) &&
  !classIs(thing, 'battery', 'humidity', 'moisture') &&
  !thing.category &&
  !CAR_MAKERS.test(thing.platform ?? '') &&
  !own(thing, NO_TANK) &&
  all(thing, TANK) &&
  (own(thing, LEVEL) || own(thing, TANK));

// Something else that is full or empty. It can be drawn as a tank, if somebody wants to.
export const isFillLevel = (thing: Thing): boolean =>
  isPercent(thing) && !thing.category && own(thing, LEVEL) && !own(thing, NO_TANK);

// The same in inches or gallons.
const isLevel = (thing: Thing): boolean =>
  isFillLevel(thing) ||
  (['distance', 'volume', 'volume_storage'].includes(measureOf(thing)) &&
    own(thing, LEVEL) &&
    !own(thing, NO_TANK));

// It has to be bought, so running low is something to act on. Rain is not.
export const isSupply = (thing: Thing): boolean =>
  !all(thing, /\b(rain ?(water|barrel)|cistern|zisterne|citerne|well|pool|water butt)\b/);

const STORAGE = /\b(storage|volume|disk|disc|filesystem|speicher|used space|usage \/)\b/;
export const isDiskUse = (thing: Thing): boolean =>
  isPercent(thing) &&
  isA(thing, 'sensor') &&
  thing.platform !== 'mobile_app' &&
  own(thing, STORAGE) &&
  !own(thing, /\b(free|temp|health|life)\b/);
export const isCpu = (thing: Thing): boolean =>
  isPercent(thing) &&
  own(thing, /\b(cpu|processor|prozessor)\b/) &&
  !own(thing, /\b(temp|steal|1 min|5 min|15 min|user|system load)\b/);
export const isMemory = (thing: Thing): boolean =>
  isPercent(thing) &&
  own(thing, /\b(memory|ram|arbeitsspeicher)\b/) &&
  !own(thing, /\b(swap|free|available)\b/);

const RATE = /(bit|b)\/s$|bps$/i;
const isRate = (thing: Thing): boolean =>
  thing.numeric && (classIs(thing, 'data_rate') || RATE.test(thing.unit ?? ''));
export const isDownload = (thing: Thing): boolean =>
  isRate(thing) && own(thing, /\b(down\w*|receiv\w*|rx|incoming|empfang\w*)\b/);
export const isUpload = (thing: Thing): boolean =>
  isRate(thing) && own(thing, /\b(up\w*|sent|send|tx|outgoing|gesendet)\b/);
export const isPing = (thing: Thing): boolean =>
  thing.numeric && own(thing, /\b(ping|latency)\b/) && !own(thing, /\b(rate|drop|loss|jitter)\b/);

// The room, or what flows through a pipe: a temperature somebody measured. Not one that
// is set, and not the calibration of the sensor.
export const isTemperature = (thing: Thing): boolean =>
  isA(thing, 'sensor') && thing.numeric && classIs(thing, 'temperature');

// ---- the room, or something in it ----------------------------------------------------
//
// Notes to self: a thermometer in a fridge is a device "Fridge" with an entity
// "Temperature". Its own name says nothing, and a kitchen of 37 °F is on the first page
// somebody sees. So the device is asked as well, without the name of the room: the sensor
// of the boiler room is not in the boiler.

// By its own name: it says of itself that it is no room.
const NOT_OF_ROOM =
  /\b(set ?point|target|flow|return|supply|cpu|gpu|chip|device|dew ?point|feels|nozzle|bed temperature|brood|battery|disk|disc|drive|hdd|ssd|nvme|probe|coolant|motor|vorlauf|r(ü|u)cklauf)\b/;
// By that or by the name of its device: it is outside, or in something.
const IN_SOMETHING =
  /\b(water|fridge|refrigerator|freezer|k(ü|u)hlschrank|gefrier\w*|r(é|e)frig(é|e)rateur|frigo\w*|cong(é|e)lateur|nevera|congelador|pump|pipe|engine|generator|aquarium|fish tank|terrarium|vivarium|pool|hot tub|spa|soil|compost|incubator|oven|stove\w*|cook\w*|kettle|grill|bbq|smoker|backofen|bee ?hives?|hives?|washer|washing machine|dryer|dish ?washer|server|nas|printer|router|modem|gateway|ups|inverter|charger|wallbox)\b/;
// A coop in the yard is not the yard. In an area called Coop, or Chicken coop, the word is
// the room's and does not count. Only of these: a Boiler sensor in the Boiler room may well
// be the one on the boiler, and a Pool sensor in the Pool house floats in the pool.
const IN_A_HUT = /\b(coop|hen ?house|green ?house|gew(ä|a)chshaus|barn|shed|stable|kennel)\b/g;
// And on a patio the thermometer is outdoors by right.
const OUTDOORS = /\b(outdoors?|outside|exterior|au(ß|ss)en\w*)\b/;
const OUTDOOR_AREA =
  /\b(outdoors?|outside|exterior|(front|back)? ?(yard|garden)|patio|porch|terrace|deck|balcony|veranda|gazebo|lawn|driveway|garten|terrasse|balkon|hof|jardin)\b/;

// The same for what makes the warmth, as long as it is not the thermostat as well.
const HEATING = /\b(boiler|furnace|heizkessel|heat ?pump|fireplace)\b/;

const elsewhere = new WeakMap<Thing, boolean>();
const isElsewhere = (thing: Thing, house: House): boolean => {
  let answer = elsewhere.get(thing);
  if (answer === undefined) elsewhere.set(thing, (answer = isInSomething(thing, house)));
  return answer;
};
function isInSomething(thing: Thing, house: House): boolean {
  if (own(thing, NOT_OF_ROOM)) return true;
  const room = spoken(areaOf(thing, house)?.name ?? '').trim();
  const device = deviceOf(thing, house);
  const names = `${sayingsOf(thing).all} ${spoken(device?.name ?? '')}`;
  const says = room ? names.replaceAll(room, ' ') : names;
  if (IN_SOMETHING.test(says.replace(/heat ?pump/g, 'heatpump'))) return true;
  if (OUTDOORS.test(says) && !OUTDOOR_AREA.test(room)) return true;
  if ([...says.matchAll(IN_A_HUT)].some(([hut]) => !` ${room} `.includes(` ${hut} `))) return true;
  if (HEATING.test(says) && !device?.things.some((t) => isA(t, 'climate'))) return true;
  // A computer, a robot, a battery and a plug measure themselves.
  if (STORES_POWER.test(thing.platform ?? '')) return true;
  return (
    device !== undefined &&
    (isCar(thing, house) ||
      isPlug(device) ||
      device.things.some((t) => isCpu(t) || isA(t, 'vacuum', 'lawn_mower', 'water_heater')))
  );
}

// It switches something and says what that uses.
const isPlug = ({ things }: Device): boolean =>
  things.some((t) => isA(t, 'switch') && !t.category) && things.some((t) => classIs(t, 'power', 'current'));

// The two somebody chose for the room in Home Assistant. Then nothing has to be guessed.
const chosen = new WeakMap<House, Set<string>>();
export function isChosenForRoom(thing: Thing, house: House): boolean {
  let ids = chosen.get(house);
  if (!ids) {
    ids = new Set(house.areas.flatMap((area) => [area.temperatureId ?? '', area.humidityId ?? '']));
    chosen.set(house, ids);
  }
  return ids.has(thing.id);
}

// Is it the temperature, or the humidity, of the room it stands in? 0 when it is not, and
// of several the highest: a device that measures both was put up for the room, one that is
// called after the room most likely, and a motion detector just has it as well.
export function roomFit(thing: Thing, house: House): number {
  const isWarmth = isTemperature(thing);
  if (!isWarmth && !(thing.numeric && classIs(thing, 'humidity'))) return 0;
  if (isChosenForRoom(thing, house)) return 9;
  if (thing.category || isElsewhere(thing, house)) return 0;
  const other = isWarmth ? 'humidity' : 'temperature';
  const hasBoth = deviceOf(thing, house)?.things.some((t) => !t.category && classIs(t, other)) ?? false;
  const room = areaOf(thing, house)?.name.toLowerCase();
  const isNamed =
    own(thing, /\b(inside|indoor|room|ambient)\b/) ||
    (room !== undefined &&
      `${thing.name} ${deviceOf(thing, house)?.name ?? ''}`.toLowerCase().includes(room));
  return 1 + (hasBoth ? 2 : 0) + (isNamed ? 1 : 0);
}
export const isRoomTemperature = (thing: Thing, house: House): boolean =>
  isTemperature(thing) && roomFit(thing, house) > 0;

// The same for a thermostat: what it measures itself, whatever it is called, and else what
// the room says. The heating of a car or of an aquarium is not about the room it stands in.
const HOLDS =
  /\b(aquarium|fish tank|terrarium|vivarium|pool|hot tub|spa|fridge|refrigerator|freezer|oven|water)\b/;
export function thermostatFit(thing: Thing, main: Thing | undefined, house: House): number {
  if (!isTemperature(thing)) return 0;
  if (main?.deviceId && main.deviceId === thing.deviceId) {
    if (thing.category || own(thing, NOT_OF_ROOM) || own(thing, IN_SOMETHING)) return 0;
    return Math.max(own(thing, /\b(inside|indoor|room|ambient)\b/) ? 2 : 1, roomFit(thing, house));
  }
  if (main && (isCar(main, house) || all(main, HOLDS))) return 0;
  return roomFit(thing, house);
}
export const isRoomHumidity = (thing: Thing, house: House): boolean =>
  classIs(thing, 'humidity') && roomFit(thing, house) > 0;

const FREEZER = /\b(freezer|deep ?freeze|gefrier\w*|cong(é|e)lateur|congelador)\b/;
const FRIDGE = /\b(fridge|refrigerator|k(ü|u)hlschrank|r(é|e)frig(é|e)rateur|frigo\w*|nevera)\b/;
// Its own name first: the fridge of a device that is called "Fridge freezer" is no freezer,
// and neither is the plug it hangs on. When nobody can tell, it is not: this decides about
// an alarm.
export function isFreezer(thing: Thing, house: House): boolean {
  if (!isTemperature(thing) || thing.category) return false;
  if (own(thing, FREEZER) || own(thing, FRIDGE)) return own(thing, FREEZER) && !own(thing, FRIDGE);
  const device = deviceOf(thing, house);
  return all(thing, FREEZER) && !all(thing, FRIDGE) && !(device && isPlug(device));
}

// Batteries somebody has to change. A phone, a car and the battery of the house are empty
// now and then, and that is no news.
export const isBattery = (thing: Thing): boolean =>
  isPercent(thing) && (classIs(thing, 'battery') || own(thing, /\bbatter(y|ie)\b/));
const IS_CHARGED =
  /\b(powerwall|(home|house) battery|hausbatterie|percentage charged|state of (energy|charge)|soc|phone\w*|iphone\w*|ipad\w*|tablet\w*|watch|laptop|macbook\w*|notebook|airpods\w*|headphones|earbuds|e ?bike|scooter|power ?(bank|station))\b/;
const STORES_POWER =
  /^(powerwall|solaredge\w*|enphase\w*|sonnen\w*|ecoflow\w*|e3dc\w*|bluetti\w*|anker\w*|growatt\w*|solax\w*|foxess\w*|goodwe\w*|givenergy\w*|victron\w*|huawei_solar|fronius|sma|senec\w*|sigenergy\w*|kostal\w*)$/;
// It runs when the power is out, and then it matters how long.
const isUps = (thing: Thing): boolean =>
  all(thing, /\b(ups|usv)\b/) || /^(nut|apcupsd)$/.test(thing.platform ?? '');
// Only where that is certain, because limits come with it: on a device that neither moves
// around nor has anything to do with power.
export function isChangedBattery(thing: Thing, house: House): boolean {
  if (!isBattery(thing) || !isA(thing, 'sensor')) return false;
  if (isUps(thing)) return true;
  const device = deviceOf(thing, house);
  if (!device || isCar(thing, house) || thing.platform === 'mobile_app') return false;
  if (STORES_POWER.test(thing.platform ?? '') || all(thing, IS_CHARGED)) return false;
  return !device.things.some(
    (t) =>
      isA(t, 'device_tracker', 'vacuum', 'lawn_mower') ||
      isPower(t) ||
      classIs(t, 'energy', 'energy_storage'),
  );
}

export const isPower = (thing: Thing): boolean =>
  isA(thing, 'sensor') && thing.numeric && (classIs(thing, 'power') || /^[kM]?W$/.test(thing.unit ?? ''));

// ---- words ---------------------------------------------------------------------------

// Water, smoke, gas: somebody has to run. The rest of the classes are news.
export const isHazard = (thing: Thing): boolean =>
  isA(thing, 'binary_sensor') &&
  thing.category !== 'diagnostic' &&
  (classIs(thing, 'smoke', 'gas', 'carbon_monoxide', 'moisture', 'glass_break') || classIs(thing, 'safety'));
export const isOpening = (thing: Thing): boolean =>
  isA(thing, 'binary_sensor') &&
  classIs(thing, 'door', 'window', 'garage_door', 'opening') &&
  !thing.category;
export const isPresence = (thing: Thing): boolean =>
  isA(thing, 'binary_sensor') && classIs(thing, 'motion', 'occupancy', 'presence') && !thing.category;
// A garage, a gate, a front door: something a person or a car goes through.
export const isWayIn = (thing: Thing): boolean =>
  isA(thing, 'cover') && classIs(thing, 'garage', 'gate', 'door');

// Its state is a day or a moment. An event is the moment it happened, and a helper for a
// date and a time can be set to a time alone.
export const isDate = (thing: Thing): boolean =>
  classIs(thing, 'date', 'timestamp') ||
  isA(thing, 'date', 'datetime', 'event') ||
  (isA(thing, 'input_datetime') && /^\d{4}-/.test(thing.seen.state)) ||
  has(thing, 'target_iso');
export const isAhead = (thing: Thing): boolean =>
  isDate(thing) &&
  own(
    thing,
    /\b(next|until|due|finish|end|ends|expir\w*|countdown|holiday|vacation|arrival|full|left|remaining)\b/,
  ) &&
  !own(thing, /\b(last|previous)\b/);

// ---- machines -------------------------------------------------------------------------

const STATE_NAME = /\b(status|state|operation|job|phase|stage|zustand|(é|e)tat|estado)\b/;
const MACHINE =
  /\b(wash(er|ing machine)?|dryer|tumble|dish ?washer|oven|stove(top)?|cook\w*|hob|microwave|fridge|refrigerator|freezer|coffee|printer|print|waschmaschine|trockner|geschirrsp(ü|u)ler|backofen|k(ü|u)hlschrank|lave (linge|vaisselle)|s(è|e)che linge|lavadora|secadora|lavavajillas|lavatrice|asciugatrice)\b/;

// The sensor that says what a machine with a program is doing. Its list of states has a
// word for working and one for done, or it is a machine by name.
export function isMachineState(thing: Thing, house: House): boolean {
  if (!isA(thing, 'sensor') || thing.numeric || isDate(thing)) return false;
  if (!(thing.itself || own(thing, STATE_NAME) || (!thing.deviceId && all(thing, MACHINE)))) return false;
  if (own(thing, /\b(battery|volume|disk|drive|node|network|service|type|program phase)\b/)) return false;
  const device = deviceOf(thing, house);
  // A robot and a car say what they do as well, and have a pane of their own. So does a
  // printer for paper: what somebody wants to know is the ink.
  if (isCar(thing, house) || device?.things.some((t) => isA(t, 'vacuum', 'lawn_mower'))) return false;
  if (device && device.things.filter(isInk).length >= 2) return false;
  const options = thing.seen.attributes.options;
  if (Array.isArray(options)) {
    const phases = options.map((o) => phaseOf(String(o)));
    if (phases.includes('done') || (phases.includes('working') && all(thing, MACHINE))) return true;
  }
  if (has(thing, 'completion_time') || has(thing, 'time_remaining') || has(thing, 'cycle')) return true;
  return all(thing, MACHINE) || (device != null && device.things.some(isFinish));
}
const isInk = (thing: Thing): boolean => isPercent(thing) && own(thing, /\b(toner|ink|cartridge|drum)\b/);
export const isFinish = (thing: Thing): boolean =>
  isA(thing, 'sensor') &&
  !own(thing, /\b(last|begin|brush|filter|sensor)\b/) &&
  own(
    thing,
    /\b(finish\w*|end time|ends?|remaining time|time remaining|time left|completion time|fertig\w*|restzeit)\b/,
  ) &&
  (classIs(thing, 'timestamp', 'duration') || /^(s|min|h)$/.test(thing.unit ?? ''));

const WASHER = /\b(washer|washing machine|waschmaschine|lave linge|lavadora|lavatrice|wasmachine)\b/;
const DRYER = /\b(dryer|tumble|trockner|s(è|e)che linge|secadora|asciugatrice|droger)\b/;
export const isWasher = (thing: Thing, house: House): boolean =>
  isMachineState(thing, house) && all(thing, WASHER) && !all(thing, /\bdish/);
export const isDryer = (thing: Thing, house: House): boolean =>
  isMachineState(thing, house) && all(thing, DRYER) && !all(thing, WASHER);

// ---- a car ----------------------------------------------------------------------------

const CAR_MAKERS =
  /^(tesla\w*|teslemetry|tessie|bmw\w*|mini_connected|volkswagen\w*|weconnect\w*|vw\w*|volvo\w*|audi\w*|mercedes\w*|mbapi\w*|myskoda|skoda\w*|seat\w*|cupra\w*|polestar\w*|kia\w*|hyundai\w*|fordpass|ford\w*|subaru|renault|nissan\w*|toyota\w*|mazda\w*|stellantis\w*|psa_car\w*|smart\w*hash\w*|rivian|lucid\w*|jlr\w*|porsche\w*|onstar\w*|mg_saic\w*)$/;
const RANGE = /\b(range|reichweite|autonomie|autonom(í|i)a)\b/;
const ODOMETER = /\b(odometer|mileage|kilometerstand|kilom(é|e)trage)\b/;

export const isRange = (thing: Thing): boolean =>
  thing.numeric && /^(km|mi)$/.test(thing.unit ?? '') && own(thing, RANGE);
export const isOdometer = (thing: Thing): boolean =>
  thing.numeric && /^(km|mi)$/.test(thing.unit ?? '') && own(thing, ODOMETER);
export const isTires = (thing: Thing): boolean =>
  thing.numeric && own(thing, /\b(tires?|tyres?|tpms|reifen\w*)\b/);
export const isCharging = (thing: Thing): boolean =>
  own(thing, /\bcharging\b/) &&
  !thing.numeric &&
  !isDate(thing) &&
  (isA(thing, 'binary_sensor') || (isA(thing, 'sensor') && !own(thing, /\btime|reason|plug type\b/)));

const cars = new WeakMap<House, Map<string, boolean>>();
export function isCar(thing: Thing, house: House): boolean {
  if (has(thing, 'range_miles')) return true;
  const device = deviceOf(thing, house);
  if (!device) return false;
  let known = cars.get(house);
  if (!known) cars.set(house, (known = new Map()));
  const before = known.get(device.id);
  if (before != null) return before;
  const signs = [isRange, isOdometer, isTires].filter((sign) => device.things.some(sign)).length;
  const answer =
    device.things.some((t) => has(t, 'range_miles')) ||
    signs >= 2 ||
    (signs === 1 && device.things.some((t) => CAR_MAKERS.test(t.platform ?? '')));
  known.set(device.id, answer);
  return answer;
}

// ---- energy -----------------------------------------------------------------------------

export type EnergyRole = 'home' | 'grid' | 'solar' | 'battery';
export function energyRoleOf(thing: Thing): EnergyRole | null {
  if (!isPower(thing) || thing.category) return null;
  if (own(thing, /\b(reactive|apparent|charger|max\w*|peak|limit)\b/)) return null;
  if (own(thing, /\b(battery|batterie|akku|powerwall)\b/)) return 'battery';
  if (own(thing, /\b(solar|pv|photovoltaic|production|generation|erzeugung)\b/)) return 'solar';
  if (own(thing, /\b(grid|mains|utility|net power|netz\w*|import)\b/)) return 'grid';
  if (own(thing, /\b(home|house|load|consumption|verbrauch|usage|hausverbrauch)\b/)) return 'home';
  return null;
}

// ---- how much somebody cares --------------------------------------------------------------

const INTEREST: Record<string, number> = {
  temperature: 3.2,
  carbon_dioxide: 2.8,
  power: 2.7,
  volume_storage: 2.6,
  humidity: 2.5,
  pm25: 2.4,
  weight: 2.4,
  pressure: 2.3,
  volume_flow_rate: 2.3,
  wind_speed: 2.2,
  precipitation: 2.1,
  energy: 2,
  gas: 2,
  water: 2,
  ph: 2,
  data_rate: 2,
  moisture: 2,
  monetary: 2,
  battery: 1.8,
  duration: 1.5,
  carbon_monoxide: 2.4,
  aqi: 1.6,
  volatile_organic_compounds: 1.6,
  pm10: 1.2,
  pm1: 1,
  illuminance: 1.1,
  atmospheric_pressure: 0.9,
  distance: 1.7,
  irradiance: 1,
  precipitation_intensity: 1.2,
  wind_direction: 0.8,
  voltage: 0.6,
  current: 0.6,
  power_factor: 0.2,
  signal_strength: 0.1,
};

// What it measures, also when its integration does not say so: many template sensors have
// a unit and no class.
const BY_UNIT: ReadonlyArray<readonly [RegExp, string]> = [
  [/^°[CF]$/, 'temperature'],
  [/^[kM]?W$/, 'power'],
  [/^[kM]?Wh$/, 'energy'],
  [/^(psi|bar|kPa)$/, 'pressure'],
  [/^(lb|kg)$/, 'weight'],
  [/^(ppm)$/, 'carbon_dioxide'],
  [/^(mph|km\/h|m\/s|kn)$/, 'wind_speed'],
  [/^(in|ft|mm|cm|m)$/, 'distance'],
];
export const measureOf = ({ deviceClass, unit = '' }: Thing): string =>
  deviceClass ?? BY_UNIT.find(([pattern]) => pattern.test(unit))?.[1] ?? '';

// 0 to about 4: which of the readings of a device is the one to look at. Settings and
// diagnostics are only looked at when there is nothing else.
export function interestOf(thing: Thing): number {
  let interest = INTEREST[measureOf(thing)] ?? (isPercent(thing) ? 2 : 1.4);
  if (thing.itself) interest += 1;
  // How high the water stands is what a pump is about, and not its spare battery.
  if (isLevel(thing)) interest += 1;
  // Bought and paid for the day, or a month: less than what it does right now.
  if (called(thing, /\b(lifetime|total|month|week|seven days|returned|min|max|average|avg|quality|count)\b/))
    interest *= 0.5;
  if (
    own(thing, /\b(dew ?point|feels|apparent|gust|setpoint|target|usable|calibration|drop rate|days left)\b/)
  )
    interest *= 0.5;
  if (isTemperature(thing) && own(thing, /\b(outdoor|outside)\b/)) interest *= 0.8;
  // What somebody has set, next to what is measured.
  if (thing.domain !== 'sensor') interest *= 0.6;
  // How far a phone went is not what it is asked for.
  if (thing.platform === 'mobile_app' && !classIs(thing, 'battery')) interest *= 0.5;
  if (thing.category === 'diagnostic') interest *= 0.2;
  if (thing.category === 'config') interest *= 0.05;
  if (!thing.reported) interest *= 0.1;
  return interest;
}
