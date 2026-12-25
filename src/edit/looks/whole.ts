// Panes about several things at once: where the power comes from, the computers, the rooms
// as a table. They have no main entity and find what they need by themselves, in a device
// or in the whole house. Pure.
import type { Area, House, Thing } from '../../house';
import {
  classIs,
  energyRoleOf,
  interestOf,
  isA,
  isCpu,
  isDiskUse,
  isMemory,
  isPower,
  isPresence,
  isTemperature,
  own,
  roomFit,
  type EnergyRole,
} from './about';
import type { Props } from './types';

const best = (things: readonly Thing[], fits: (thing: Thing) => boolean): Thing | undefined =>
  things.filter((thing) => fits(thing) && thing.reported).sort((a, b) => interestOf(b) - interestOf(a))[0];

// ---- energy ------------------------------------------------------------------------

type Roles = Partial<Record<EnergyRole, Thing>>;

function rolesOf(things: readonly Thing[]): Roles {
  const roles: Roles = {};
  for (const role of ['home', 'grid', 'solar', 'battery'] as const) {
    const thing = best(things, (t) => energyRoleOf(t) === role);
    if (thing) roles[role] = thing;
  }
  return roles;
}

// Of one device when it can be: two meters rarely agree, and then the flows do not add up.
export function energyRoles(things: readonly Thing[]): Roles | null {
  const devices = new Map<string, Thing[]>();
  for (const thing of things) {
    if (!isPower(thing) || !thing.deviceId) continue;
    const list = devices.get(thing.deviceId);
    if (list) list.push(thing);
    else devices.set(thing.deviceId, [thing]);
  }
  const all = [...devices.values(), things.filter(isPower)].map(rolesOf);
  const full = all.filter((r) => r.home && r.grid && (r.solar || r.battery));
  return full.sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0] ?? null;
}

export function energyProps(things: readonly Thing[]): Props | null {
  const roles = energyRoles(things);
  if (!roles) return null;
  return {
    homeEntityId: roles.home!.id,
    gridEntityId: roles.grid!.id,
    ...(roles.solar && { solarEntityId: roles.solar.id }),
    ...(roles.battery && { batteryEntityId: roles.battery.id }),
  };
}

const CIRCUIT = /\b(circuit|breaker|kreis|stromkreis|channel)\b/;
const METERS = /^(emporia_vue|iotawatt|refoss|sense|smappee|curb)$/;

// The circuits of the house, the biggest first. A smart plug is not one: half of them
// hang on a circuit that is in the list already.
export function circuitsOf(house: House): Thing[] {
  return [...house.things.values()]
    .filter(
      (t) =>
        isPower(t) &&
        !t.category &&
        t.reported &&
        (METERS.test(t.platform ?? '') || CIRCUIT.test(t.name.toLowerCase())),
    )
    .sort((a, b) => Number(b.seen.state) - Number(a.seen.state));
}

export function powerFlowProps(house: House): Props | null {
  const things = [...house.things.values()];
  const roles = energyRoles(things);
  const circuits = circuitsOf(house).slice(0, 8);
  if (circuits.length < 3) return null;
  const nameOf = (t: Thing) =>
    (house.devices.find((d) => d.id === t.deviceId)?.name ?? t.short).replace(/\s+circuit$/i, '');
  const source = (role: 'solar' | 'grid' | 'battery', label: string) => {
    const thing = roles?.[role];
    return thing ? [{ entityId: thing.id, label, role }] : [];
  };
  const sources = [...source('solar', 'Solar'), ...source('grid', 'Grid'), ...source('battery', 'Battery')];
  if (sources.length === 0) return null;
  return { sources, consumers: circuits.map((t) => ({ entityId: t.id, label: nameOf(t) })) };
}

// ---- computers -------------------------------------------------------------------------

export interface HostProps {
  name: string;
  cpuEntityId: string;
  memoryEntityId: string;
  diskEntityId?: string;
  uptimeEntityId?: string;
  statusEntityId?: string;
}

// Add-ons and network boxes have a load as well. Nobody watches those side by side.
const NO_HOST = /^(hassio|unifi|omada|tplink_omada|mikrotik|frigate)$/;

export function hostsOf(house: House): HostProps[] {
  // The machines before what runs on them: a container stands in no room.
  return [...house.devices]
    .sort((a, b) => Number(!a.areaId) - Number(!b.areaId))
    .filter(({ things }) => !NO_HOST.test(things[0].platform ?? ''))
    .flatMap((device) => {
      const cpu = device.things.find(isCpu);
      const memory = device.things.find(isMemory);
      if (!cpu?.reported || !memory) return [];
      const disk = device.things.find(isDiskUse);
      const uptime = device.things.find(
        (t) => classIs(t, 'timestamp') && own(t, /\b(uptime|boot|restart)\b/),
      );
      const status = device.things.find(
        (t) => isA(t, 'binary_sensor') && classIs(t, 'running', 'connectivity'),
      );
      return [
        {
          name: device.name,
          cpuEntityId: cpu.id,
          memoryEntityId: memory.id,
          ...(disk && { diskEntityId: disk.id }),
          ...(uptime && { uptimeEntityId: uptime.id }),
          ...(status && { statusEntityId: status.id }),
        },
      ];
    });
}

// ---- rooms --------------------------------------------------------------------------------

// The one somebody chose for the room, else the one that is most certainly about it. None
// is better than that of the fridge.
const ofRoom = (area: Area, house: House, isWarmth: boolean): Thing | undefined =>
  area.things
    .filter((t) => t.reported && isTemperature(t) === isWarmth)
    .map((thing) => ({ thing, fit: roomFit(thing, house) }))
    .filter(({ fit }) => fit > 0)
    .sort((a, b) => b.fit - a.fit || interestOf(b.thing) - interestOf(a.thing))[0]?.thing;

export const roomTemperature = (area: Area, house: House): Thing | undefined =>
  (area.temperatureId && house.things.get(area.temperatureId)) || ofRoom(area, house, true);
export const roomHumidity = (area: Area, house: House): Thing | undefined =>
  (area.humidityId && house.things.get(area.humidityId)) || ofRoom(area, house, false);

// A row per room with what most rooms have: the two readings, whether somebody is there,
// and its light. Rooms without a thermometer are left out.
export function roomsProps(areas: readonly Area[], house: House): Props | null {
  const rows = areas.flatMap((area) => {
    const temperature = roomTemperature(area, house);
    if (!temperature) return [];
    const humidity = roomHumidity(area, house);
    const presence = best(area.things, isPresence);
    const lights = area.things.filter((t) => isA(t, 'light') && !t.category);
    return [
      {
        label: area.name,
        cells: [
          { type: 'value', entityId: temperature.id },
          ...(humidity ? [{ type: 'value', entityId: humidity.id }] : []),
          ...(presence
            ? [{ type: 'binary', entityId: presence.id, icon: 'mdiMotionSensor', activeStatus: 'info' }]
            : []),
          // One switch has to mean one thing, so only where there is one light.
          ...(lights.length === 1
            ? [{ type: 'toggle', entityId: lights[0].id, icon: 'mdiLightbulbOn' }]
            : []),
        ],
      },
    ];
  });
  return rows.length >= 2 ? { rows } : null;
}
