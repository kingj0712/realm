// The house as the editor knows it. Read from the registries of Home Assistant by
// build.ts, which is the only place that knows their shape.
import type { HassEntity } from '../types';

export interface Floor {
  id: string;
  name: string;
  // Null when nobody said which one it is.
  level: number | null;
}

export interface Area {
  id: string;
  name: string;
  floorId?: string;
  // Home Assistant's name of it: "mdi:sofa".
  icon?: string;
  // The sensors somebody chose for this area. They win over any other in it.
  temperatureId?: string;
  humidityId?: string;
  // What stands in it, by name. A part of a device (an outlet) is a device of its own.
  devices: Device[];
  // Everything in it: of its devices, and what was put here by itself.
  things: Thing[];
}

export interface Device {
  id: string;
  name: string;
  areaId?: string;
  // The device this one is a part of.
  parentId?: string;
  // Not a thing that stands somewhere: an add-on, an account, Home Assistant itself.
  service: boolean;
  maker?: string;
  model?: string;
  // Its entities, what somebody looks at before the settings and the diagnostics.
  things: Thing[];
}

export interface Thing {
  id: string;
  // Home Assistant's name for it: "Bedroom climate Temperature".
  name: string;
  // Without the name of its device, or of its area: "Temperature". The name of the
  // device when it has none of its own.
  short: string;
  // It is the device, and has no name of its own: the light of a lamp, the plug itself.
  itself: boolean;
  domain: string;
  deviceClass?: string;
  stateClass?: string;
  unit?: string;
  // Its state is a number.
  numeric: boolean;
  // supported_features, 0 when it does not say.
  features: number;
  // supported_color_modes of a light.
  colorModes?: readonly string[];
  category?: 'config' | 'diagnostic';
  // Which integration it is from ("hue"), and that one's own word for what it is
  // ("washer_status"). Both the same in every language, unlike the name.
  platform?: string;
  key?: string;
  deviceId?: string;
  // Its own, else that of its device.
  areaId?: string;
  // It has something to say. False for a sensor that has never reported and for one that
  // is offline. A button that nobody has pressed yet has nothing to report.
  reported: boolean;
  // From Home Assistant. False for a sample. A house has either the one or the other.
  live: boolean;
  // How it was when the house was read. For guesses only (which scale, which attributes
  // there are), never to be shown: a state goes stale here within a second.
  seen: Pick<HassEntity, 'state' | 'attributes'>;
}

// Things without a device and without a place, by kind: scenes, helpers, automations.
export interface Kind {
  id: string;
  name: string;
  things: Thing[];
}

export interface House {
  // From the ground up, then down, then by name. Those without a level come last.
  floors: Floor[];
  // In the order of their floors, and within one in the order of Home Assistant, which is
  // the one somebody gave them. Those without a floor come last.
  areas: Area[];
  // Every device with something to show, by name.
  devices: Device[];
  // By entity id.
  things: Map<string, Thing>;
  // Not in a room: devices without one and services, then everything else.
  unplaced: Device[];
  kinds: Kind[];
}
