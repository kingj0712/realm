// Shape of what Home Assistant injects into a panel_custom element.
// Not exhaustive; expand as we touch more of the API.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
  context: { id: string; user_id: string | null; parent_id: string | null };
}

export interface HassUser {
  id: string;
  name: string;
  is_admin: boolean;
  is_owner: boolean;
}

export interface HassConfig {
  latitude: number;
  longitude: number;
  elevation: number;
  unit_system: { length: string; mass: string; temperature: string; volume: string };
  location_name: string;
  time_zone: string;
  version: string;
  // 'NOT_RUNNING' | 'STARTING' | 'RUNNING' | 'STOPPING' | 'FINAL_WRITE'. While
  // it is not RUNNING, integrations can still be missing that will be there.
  state?: string;
  // Every integration that is loaded, by domain. HA adds to it while running.
  components?: string[];
}

export interface HassThemes {
  darkMode: boolean;
  theme: string;
  themes: Record<string, unknown>;
}

export interface ServiceTarget {
  entity_id?: string | string[];
  device_id?: string | string[];
  area_id?: string | string[];
}

// The user's HA profile settings (HA calls this FrontendLocaleData). The
// format fields are plain strings on purpose: HA adds values now and then and
// an unknown one must fall back to a default here, not fail a type check.
export interface HassLocale {
  language: string;
  // 'language' | 'system' | 'comma_decimal' | 'decimal_comma' | 'space_comma' | 'quote_decimal' | 'none'
  number_format?: string;
  // 'language' | 'system' | '12' | '24'
  time_format?: string;
  // 'language' | 'system' | 'DMY' | 'MDY' | 'YMD'
  date_format?: string;
  // 'local' (the browser's zone) | 'server' (hass.config.time_zone)
  time_zone?: string;
  first_weekday?: string;
  // Not from hass.locale: main.tsx puts hass.config.time_zone here, so every
  // formatter that gets the locale also knows on whose clock Home Assistant writes
  // (format/zone.ts).
  house_zone?: string;
}

// One row of hass.entities (HA calls it EntityRegistryDisplayEntry): the
// slim copy of the entity registry the frontend keeps in memory. A disabled entity is
// not in it, a hidden one is.
// display_precision is the decimals the user picked for the entity in HA, or
// the integration's suggestion when the user picked none.
export interface HassEntityRegistryEntry {
  entity_id: string;
  // The entity's own name ("Battery"), left out when it is the device itself. Before
  // Home Assistant had next_name_part it still had the name of the device in front for
  // integrations without has_entity_name. src/house/names.ts knows both.
  name?: string | null;
  has_entity_name?: boolean;
  // What stands in front of it in the full name: 'area' | 'device'.
  next_name_part?: string | null;
  icon?: string | null;
  device_id?: string | null;
  // Only its own. Most have none and stand where their device stands.
  area_id?: string | null;
  labels?: string[];
  hidden?: boolean;
  entity_category?: string | null;
  translation_key?: string | null;
  platform?: string;
  display_precision?: number | null;
}

// The three other registries of `hass`, by id. Checked against Home Assistant 2026.12.3
// (helpers/*_registry.py, and what its frontend really hands over). Only what Realm
// reads; every field but the id and the name can be missing or null.
export interface HassFloor {
  floor_id: string;
  name: string;
  // 0 is the ground floor, null is "somebody did not say".
  level?: number | null;
  icon?: string | null;
}

export interface HassArea {
  area_id: string;
  name: string;
  floor_id?: string | null;
  icon?: string | null;
  // The thermometer and the hygrometer somebody chose for this area.
  temperature_entity_id?: string | null;
  humidity_entity_id?: string | null;
}

export interface HassDevice {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  area_id?: string | null;
  // 'service' for what is not a thing: an add-on, a cloud account, the sun.
  entry_type?: string | null;
  // A part of another device: an outlet of a power strip. New in 2026. It stands where
  // the other one stands unless it has an area of its own.
  parent_device_id?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  disabled_by?: string | null;
}

export interface HassRegistries {
  floors?: Record<string, HassFloor>;
  areas?: Record<string, HassArea>;
  devices?: Record<string, HassDevice>;
  entities?: Record<string, HassEntityRegistryEntry>;
}

// A websocket command for hass.callWS, for example
// { type: 'todo/item/list', entity_id: 'todo.shopping' }.
export interface HassWsMessage {
  type: string;
  [key: string]: unknown;
}

// The part of hass.connection Realm uses (home-assistant-js-websocket).
// Unlike `hass` itself this object stays the same for the life of the page.
// Notes to self:
// - resubscribe: false makes the caller responsible for subscribing again
//   after a dropped link. src/hass/live/link.ts says why Realm wants that, and
//   src/state/sync/hassLink.ts does the same for the dashboard.
// - 'ready' fires on every (re)connect, 'disconnected' on every drop.
// - It writes the id of the message into the message object it is given.
export interface HassConnection {
  connected?: boolean;
  subscribeMessage: (
    callback: (message: unknown) => void,
    message: HassWsMessage,
    options?: { resubscribe?: boolean },
  ) => Promise<() => unknown>;
  addEventListener?: (event: 'ready' | 'disconnected', listener: () => void) => void;
  removeEventListener?: (event: 'ready' | 'disconnected', listener: () => void) => void;
}

// HA's own formatter for a state: translated, with the unit for numbers.
// On hass from HA 2023.9. Pass `state` to format a value other than the
// entity's current one (a history row, an option in a list).
export type HassFormatEntityState = (stateObj: HassEntity, state?: string) => string;

export interface Hass {
  states: Record<string, HassEntity>;
  user?: HassUser;
  themes?: HassThemes;
  language?: string;
  locale?: HassLocale;
  config?: HassConfig;
  callService: (
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: ServiceTarget,
  ) => Promise<unknown>;
  callApi: <T = unknown>(method: string, path: string, parameters?: Record<string, unknown>) => Promise<T>;
  connection: HassConnection;
}

// The part of HA's `hass` object Realm reads, with every field optional.
// Notes to self:
// - Optional because the panel also runs with no HA at all (npm run dev) and
//   on HA versions that predate a field. Feature-detect before every use.
// - main.tsx is the only place that touches this object. It copies what the
//   app needs into HassStore; tiles never see `hass` (it is replaced on every
//   state change, so anything holding it would re-render constantly).
// - locale, entities and formatEntityState feed the formatters in src/format
//   (through HassStore.setEnv and the useHassEnv hook).
// - floors, areas, devices and entities are what the editor knows the house by
//   (HassStore.setRegistries, src/house).
// - callWS and connection are for what is not in a state: the live data sources
//   (src/hass/live/link.ts) and the dashboard itself (src/state/sync). user helps
//   there (who may edit), and so does config (is HA still starting), which also has
//   the clock of the house.
// - dockedSidebar and kioskMode decide whether the top bar shows a menu button
//   (src/hass/haSidebar.ts).
export interface HassLike extends HassRegistries {
  states?: Record<string, HassEntity>;
  callService?: (
    domain: string,
    service: string,
    data?: object,
    target?: object,
    // Left out, Home Assistant's page shows a message of its own when it is refused.
    notifyOnError?: boolean,
  ) => Promise<unknown> | void;
  callApi?: <T = unknown>(method: string, path: string, parameters?: Record<string, unknown>) => Promise<T>;
  // The texts an integration brings along, such as why it refuses something.
  loadBackendTranslation?: (
    category: string,
    integration: string,
  ) => Promise<(key: string, placeholders?: Record<string, string>) => string>;
  locale?: HassLocale;
  formatEntityState?: HassFormatEntityState;
  callWS?: <T = unknown>(msg: HassWsMessage) => Promise<T>;
  connection?: HassConnection;
  user?: Pick<HassUser, 'is_admin'>;
  config?: Partial<Pick<HassConfig, 'time_zone' | 'state' | 'components'>>;
  // Home Assistant's own sidebar: 'docked' | 'always_hidden' | 'auto'.
  dockedSidebar?: string;
  kioskMode?: boolean;
}

export interface Route {
  prefix: string;
  path: string;
}

export interface PanelInfo {
  component_name: string;
  config: Record<string, unknown>;
  title: string;
  icon: string;
  url_path: string;
}
