// Three roles, intentionally distinct:
//   1. welcomeLayout: first-run guidance only, zero entity dependencies.
//      Pure HeaderTiles. New installs land here so the dashboard never opens
//      to a wall of "unavailable" tiles.
//   2. showcaseLayout: curated example of what a finished Realm dashboard
//      looks like. Seven named sections. Loads as the "Showcase" tab on fresh
//      installs and via the TEMPLATES picker.
//   3. The Components page (`/components`): exhaustive catalog of every
//      tile variant. NOT this file. Lives in `src/pages/ComponentsDemo.tsx`.
//
// Smart Home Starter and Homestead Ops are middle ground samples that load
// via the TEMPLATES picker only.
//
// The three curated templates are written in the layout grammar of
// docs/design/pane-evaluation.md (rules R16 to R22, section 5.2). See the
// "Layout grammar" block further down before editing one.
// sampleLayouts.test.ts fails if a template breaks the grammar.

import { SIZE, type LayoutItem, type SizeClass } from './types';
import { TILE_BY_TYPE } from './tileRegistry';
import { uid } from '../hass/uid';

// Free-form spec for pack(). Only the Welcome layout still uses it: its
// HeaderTile "cards" are not in the grammar (they get rebuilt as real cards
// later), so they keep their hand-picked w and h.
interface TileSpec {
  type: string;
  w?: number;
  h?: number;
  props?: Record<string, unknown>;
}

// Pack a list of tiles into the 12-col grid in reading order, wrapping rows.
// Each row's Y is anchored to the tallest tile in that row to avoid overlap.
function pack(specs: TileSpec[], cols = 12): LayoutItem[] {
  const items: LayoutItem[] = [];
  let x = 0,
    y = 0,
    rowMaxH = 0;
  for (const spec of specs) {
    const meta = TILE_BY_TYPE[spec.type];
    if (!meta) continue;
    const w = Math.min(cols, spec.w ?? meta.defaultColSpan);
    const h = spec.h ?? meta.defaultRowSpan ?? 7;
    if (x + w > cols) {
      x = 0;
      y += rowMaxH;
      rowMaxH = 0;
    }
    items.push({
      id: uid(),
      type: spec.type,
      x,
      y,
      w,
      h,
      props: { ...meta.defaultProps, ...(spec.props ?? {}) },
    });
    x += w;
    rowMaxH = Math.max(rowMaxH, h);
  }
  return items;
}

// Catalog entry for SampleBrowser. `build` returns fresh LayoutItems each
// call (with fresh uids) so the user can load the same sample twice.
export interface SampleLayout {
  id: string;
  name: string;
  description: string;
  build: () => LayoutItem[];
}

// First-run welcome layout: zero entity dependencies, all HeaderTiles, so a
// brand-new install looks intentional regardless of what HA entities exist.
export function welcomeLayout(): LayoutItem[] {
  return pack([
    {
      type: 'HeaderTile',
      w: 12,
      h: 4,
      props: {
        text: 'REALM',
        subtitle: 'A custom dashboard for Home Assistant — tiles, tabs, alarms, all yours.',
        accent: 'info',
      },
    },
    {
      type: 'HeaderTile',
      w: 12,
      h: 2,
      props: {
        text: 'GET STARTED',
        subtitle: 'Click the pencil in the top-right (or press E) to enter EDIT MODE.',
      },
    },
    {
      type: 'HeaderTile',
      w: 4,
      h: 5,
      props: {
        text: '+ ADD TILE',
        subtitle:
          'Searchable palette with 60+ widget types — values, gauges, plots, controls, scenes, and more.',
        accent: 'ok',
      },
    },
    {
      type: 'HeaderTile',
      w: 4,
      h: 5,
      props: {
        text: 'TEMPLATES',
        subtitle: 'Load a starter layout (Smart Home, Homestead, full Showcase) into a brand-new tab.',
        accent: 'info',
      },
    },
    {
      type: 'HeaderTile',
      w: 4,
      h: 5,
      props: {
        text: '+ NEW TAB',
        subtitle: 'Build multiple dashboards. Per-tab alarm chips appear only when something fires.',
        accent: 'warn',
      },
    },
    {
      type: 'HeaderTile',
      w: 12,
      h: 2,
      props: {
        text: 'EVERYTHING SAVES AUTOMATICALLY',
        subtitle: 'Hit DONE to exit edit mode. RESET clears just the active tab if you want to start over.',
      },
    },
  ]);
}

// ---- Layout grammar ----------------------------------------------------------
//
// Notes to self, the short version of docs/design/pane-evaluation.md 5.2:
//   - A template is a list of sections. A section is one header plus 1 to 3
//     bands. A band is a full-width row of columns, all the same height.
//   - A column holds one pane, or a stack of panes whose heights add up to the
//     band height (S + S = M, S + M = XL).
//   - Sizes are classes (SIZE in types.ts): S 3x4, M 3x8, L 6x8, XL 6x12.
//     Quarter and half widths only, so column edges sit at 3, 6 and 9 in every
//     section and the layout reflows to 8 and 6 columns without holes.
//   - Give a pane the smallest class its content fills. Do not stretch a small
//     pane to match a tall neighbor: stack two S panes in that column instead.
//   - A wide pane (L or XL) goes at the left edge of its band, or the band is a
//     matched pair of two.
//   - Section order: things that need attention first, then glanceable state,
//     controls, trends, infrastructure. At most 7 sections.
//   - Headers stay neutral (accent 'default'). Status color belongs to panes.
//
// x and y are never typed by hand: layOut() walks the bands and derives them,
// so panes cannot overlap. A column that is too short still leaves a hole,
// and widths that do not add up to 12 leave a gap: the unit test catches both.

interface PaneSpec {
  type: string;
  size: SizeClass;
  props?: Record<string, unknown>;
}

// One column of a band: a single pane, or a stack listed top to bottom.
type ColumnSpec = PaneSpec | PaneSpec[];

interface SectionSpec {
  title: string;
  // Each band is its columns, left to right.
  bands: ColumnSpec[][];
}

// A pane at a size class. props merge over the registry defaults.
function pane(type: string, size: SizeClass, props?: Record<string, unknown>): PaneSpec {
  return { type, size, props };
}

// Panes sharing one column, top to bottom. Only here so a band reads like the
// band tables in the design doc ("A over B").
function stack(...panes: PaneSpec[]): PaneSpec[] {
  return panes;
}

function section(title: string, ...bands: ColumnSpec[][]): SectionSpec {
  return { title, bands };
}

function place(spec: PaneSpec, x: number, y: number): LayoutItem {
  const meta = TILE_BY_TYPE[spec.type];
  return {
    id: uid(),
    type: spec.type,
    x,
    y,
    w: SIZE[spec.size].w,
    h: SIZE[spec.size].h,
    // Deep copy so a template pane never shares nested default arrays with
    // the registry. A JSON round trip rather than structuredClone: this runs
    // on the very first load of a fresh install, tile props are JSON by rule,
    // and old wall tablets (Safari before 15.4) have no structuredClone.
    props: JSON.parse(JSON.stringify({ ...(meta?.defaultProps ?? {}), ...(spec.props ?? {}) })),
  };
}

// Sections to LayoutItems. Columns are placed left to right, stacks top to
// bottom, and the next band starts under the tallest column. It does not check
// the grammar: sampleLayouts.test.ts does.
function layOut(sections: SectionSpec[]): LayoutItem[] {
  const items: LayoutItem[] = [];
  let y = 0;
  for (const { title, bands } of sections) {
    items.push(place(pane('HeaderTile', 'HEADER', { text: title }), 0, y));
    y += SIZE.HEADER.h;
    for (const band of bands) {
      let x = 0;
      let bandHeight = 0;
      for (const column of band) {
        const panes = Array.isArray(column) ? column : [column];
        let columnY = y;
        for (const spec of panes) {
          items.push(place(spec, x, columnY));
          columnY += SIZE[spec.size].h;
        }
        x += SIZE[panes[0].size].w;
        bandHeight = Math.max(bandHeight, columnY - y);
      }
      y += bandHeight;
    }
  }
  return items;
}

// ---- Panes the templates share ----------------------------------------------
//
// Pane labels are written in natural case. The header prints them in capitals
// through CSS, and the same string is the title of the pane's modal and part of
// the "Deleted ..." toast, where capitals would shout.

function alarm(entityId: string, label: string, icon: string, activeText?: string): PaneSpec {
  return pane('AlarmTile', 'S', { entityId, label, icon, ...(activeText ? { activeText } : {}) });
}
const waterLeakAlarm = () => alarm('binary_sensor.water_leak_basement', 'Water leak', 'mdiWaterAlert');
const sumpHighAlarm = () => alarm('binary_sensor.sump_high_water', 'Sump pit', 'mdiWaterAlert', 'High water');
const smokeAlarm = () => alarm('binary_sensor.smoke_basement', 'Smoke', 'mdiSmokeDetectorVariant');

// Four doors keep the list at M honest: three rows or fewer would fit S.
function entryPoints(): PaneSpec {
  const door = (entityId: string, label: string) => ({ entityId, label, activeStatus: 'warn' });
  return pane('StatusListTile', 'M', {
    label: 'Entry points',
    icon: 'mdiDoor',
    entries: [
      door('binary_sensor.front_door', 'Front'),
      door('binary_sensor.back_door', 'Back'),
      door('binary_sensor.patio_door', 'Patio'),
      door('binary_sensor.garage_door', 'Garage'),
    ],
  });
}

// The gust sensor is set here and not in the registry: on a real station without one
// the demo's gusts would show up next to a real wind.
const windCompass = () => pane('WindCompassTile', 'M', { gustEntityId: 'sensor.wind_gust' });

// Its room sensor is here and not in the registry defaults: on a real thermostat the
// demo one would draw somebody else's room.
function thermostat(): PaneSpec {
  return pane('ClimateThermostatTile', 'M', {
    temperatureHistoryEntityId: 'sensor.main_floor_temperature',
  });
}

// Confirms before firing: moving a garage door is not a casual tap.
function garageDoorButton(): PaneSpec {
  return pane('ButtonTile', 'S', {
    entityId: 'cover.garage_door',
    icon: 'mdiGarage',
    confirmBeforeAction: true,
  });
}

// placeholderLabel has to match the pane's own label (the entity's friendly
// name), or the demo frame reads as a different camera than its header.
function camera(size: SizeClass, entityId: string, placeholderLabel: string): PaneSpec {
  return pane('CameraTile', size, { entityId, icon: 'mdiCamera', placeholderLabel });
}

function presence(): PaneSpec {
  // M has a row for each of three people under the count. S would be their faces.
  return pane('PresenceListTile', 'M', {
    label: 'Presence',
    icon: 'mdiAccountGroup',
    personIds: ['person.user_1', 'person.user_2', 'person.guest'],
  });
}

function outdoorTemp(): PaneSpec {
  return pane('ValueTile', 'S', {
    entityId: 'sensor.outdoor_temperature',
    precision: 0,
    icon: 'mdiThermometer',
    label: 'Outdoor temp',
  });
}

// "24h" is true on a live install (history is always fetched for 24h); 96
// points is one per 15 minutes.
function outdoorTempTrend(): PaneSpec {
  return pane('PlotTile', 'M', {
    entityId: 'sensor.outdoor_temperature',
    label: 'Temp trend',
    precision: 0,
    points: 96,
    timeRange: '24h',
  });
}

const propaneTank = () =>
  pane('TankTile', 'M', { entityId: 'sensor.propane_level', icon: 'mdiBarrel', capacity: '500 GAL' });

// The demo connection with its speed sensors. Only here for the same reason as
// the boiler's band below: a new pane must not show the demo's speeds for
// somebody's real router.
const internet = () =>
  pane('NetworkTile', 'M', {
    downloadEntityId: 'sensor.wan_download',
    uploadEntityId: 'sensor.wan_upload',
    pingEntityId: 'sensor.wan_ping',
  });

// The same for the speed test, whose sensors hold the results of the last week.
const speedtest = () =>
  pane('SpeedTestTile', 'M', {
    downloadEntityId: 'sensor.speedtest_download',
    uploadEntityId: 'sensor.speedtest_upload',
    pingEntityId: 'sensor.speedtest_ping',
  });

// The demo homelab with everything its hosts report. The registry default has
// processor and memory alone, for a host that has nothing else.
const homelab = () =>
  pane('HomelabTile', 'M', {
    hosts: [
      {
        name: 'HA',
        cpuEntityId: 'sensor.ha_cpu',
        memoryEntityId: 'sensor.ha_memory',
        diskEntityId: 'sensor.ha_disk',
        uptimeEntityId: 'sensor.ha_uptime',
      },
      {
        name: 'NAS',
        cpuEntityId: 'sensor.nas_cpu',
        memoryEntityId: 'sensor.nas_memory',
        diskEntityId: 'sensor.nas_storage',
        uptimeEntityId: 'sensor.nas_uptime',
      },
      {
        name: 'Docker',
        cpuEntityId: 'sensor.docker_host_cpu',
        memoryEntityId: 'sensor.docker_host_memory',
        diskEntityId: 'sensor.docker_host_disk',
        uptimeEntityId: 'sensor.docker_host_uptime',
      },
    ],
  });

// The demo boiler with its normal band. Only here and not in the registry
// defaults: a new gauge pointed at another sensor must not inherit 12 to 18.
const boilerGauge = () =>
  pane('GaugeTile', 'M', {
    entityId: 'sensor.boiler_pressure',
    label: 'Boiler pressure',
    icon: 'mdiGauge',
    min: 0,
    max: 30,
    precision: 1,
    thresholds: { warn: { lt: 12, gt: 18 }, alarm: { lt: 8, gt: 25 } },
  });

// The registry default sends everything to one Home node, which is what the Energy
// pane beside it already shows. Here the house is split into its circuits.
const whereItGoes = () =>
  pane('SankeyTile', 'XL', {
    sources: [
      { entityId: 'sensor.solar_power', label: 'Solar' },
      { entityId: 'sensor.grid_power', label: 'Grid' },
      { entityId: 'sensor.battery_power', label: 'Battery' },
    ],
    consumers: [
      { entityId: 'sensor.kitchen_power', label: 'Kitchen' },
      { entityId: 'sensor.water_heater_power', label: 'Water heater' },
      { entityId: 'sensor.laundry_power', label: 'Laundry' },
      { entityId: 'sensor.lights_power', label: 'Lights' },
    ],
  });

// All four demo zones. Two zones would fit S; four need M.
function irrigation(): PaneSpec {
  return pane('IrrigationTile', 'M', {
    zones: [
      { entityId: 'switch.irrigation_zone_1', label: 'Lawn' },
      { entityId: 'switch.irrigation_zone_2', label: 'Garden' },
      { entityId: 'switch.irrigation_zone_3', label: 'Beds' },
      { entityId: 'switch.irrigation_zone_4', label: 'Orchard' },
    ],
    // Only here and not in the registry defaults: somebody's own zones must not
    // count down with the demo's timer.
    timerEntityId: 'timer.irrigation',
  });
}

// Same row in Showcase and Homestead Ops.
function systemsBand(): ColumnSpec[] {
  return [internet(), speedtest(), pane('NASTile', 'M'), homelab()];
}

// ---- Curated templates --------------------------------------------------------

// Smart-home essentials in four sections, about 40% of the Showcase and sized
// to be useful on most installs after a quick REMAP pass. One M band per
// section, so the whole page is four rows of four columns.
export function smartHomeStarterLayout(): LayoutItem[] {
  return layOut([
    // Attention first: the alarms sit top-left. The camera is M on purpose:
    // at 3 wide the frame is close to 16:9, and a starter page does not need
    // an XL hero feed.
    section('HOUSE STATUS', [
      stack(waterLeakAlarm(), smokeAlarm()),
      entryPoints(),
      camera('M', 'camera.front_porch', 'FRONT PORCH'),
      // BarTile defaults to the sump pit level.
      stack(garageDoorButton(), pane('BarTile', 'S')),
    ]),

    // Weather fits M with six days of forecast, so it is not a hero here.
    section('HOME', [
      pane('WeatherTile', 'M'),
      presence(),
      pane('SunMoonTile', 'M'),
      stack(pane('ClockTile', 'S'), outdoorTemp()),
    ]),

    // Room controls plus the boiler gauge (is the heat actually running).
    section('COMFORT', [thermostat(), pane('LightFanTile', 'M'), pane('BlindsTile', 'M'), boilerGauge()]),

    // The UPS ring is the fourth column: three quarter-width panes would leave
    // a hole, and none of the other three can fill a half-width pane yet.
    section('SYSTEMS', [internet(), speedtest(), pane('NASTile', 'M'), pane('DonutTile', 'M')]),
  ]);
}

// Property, utility and operations flavor: water alarms, tanks, generator,
// the weekly brief, irrigation, hive, chores, trend charts, network gear.
// Five sections, one M band each. WeatherRadar deliberately omitted: its
// placeholder dominates without a real iframe URL, and users can add it from
// the palette once they have an embed link.
export function homesteadOpsLayout(): LayoutItem[] {
  return layOut([
    // Attention first: both water alarms top-left, then the levels that run
    // out (fuel oil, propane, generator fuel, softener salt). The generator
    // stays S and shares its column: its content is two lines, and stretching
    // it to tank height just left a hole in the pane.
    section('POWER & WATER', [
      stack(sumpHighAlarm(), waterLeakAlarm()),
      pane('TankTile', 'M'),
      propaneTank(),
      stack(
        pane('GeneratorTile', 'S'),
        pane('BarTile', 'S', {
          entityId: 'sensor.softener_salt',
          label: 'Softener salt',
          icon: 'mdiShakerOutline',
          min: 0,
          max: 100,
          precision: 0,
          // Same low marks as the two tanks beside it.
          thresholds: { warn: { lt: 25 }, alarm: { lt: 10 } },
        }),
      ),
    ]),

    // The brief is the wide pane, so it takes the left edge. It shows an
    // excerpt and opens in full on click (the pane never scrolls).
    section('OPERATIONS', [
      pane('WeeklyDigestTile', 'L', { demo: true, label: 'Operations brief' }),
      pane('WeatherTile', 'M'),
      windCompass(),
    ]),

    // The hive gets its trend by stacking a sparkline under the vitals (the
    // BeehiveTile itself has nothing to show at M yet). Mailbox and Trash are
    // both S, so they share a column.
    section('LAND & ANIMALS', [
      irrigation(),
      stack(
        pane('BeehiveTile', 'S'),
        pane('SparklineTile', 'S', { entityId: 'sensor.beehive_weight', label: 'Hive weight' }),
      ),
      stack(pane('MailboxTile', 'S'), pane('TrashScheduleTile', 'S')),
      pane('TodoListTile', 'M', { label: 'Chores' }),
    ]),

    // Line chart as the wide pane, then the two narrower trends. The bars are
    // M because their fixed 60px chart is cut off at S. The Heatmap is gone:
    // it showed the same daily-energy numbers as the bars and does not fit any
    // class until its square cells are dropped.
    section('TRENDS', [pane('PlotTile', 'L'), pane('HistoryBarsTile', 'M'), outdoorTempTrend()]),

    section('SYSTEMS', systemsBand()),
  ]);
}

// Showcase layout: curated example of what a finished Realm dashboard looks
// like. Not exhaustive: the Components page (`/components`) is the catalog of
// every tile variant. 7 sections, 10 bands, 39 panes, 102 rows.
//
// This follows the Showcase band table in docs/design/pane-evaluation.md 8.1
// (C1) pane for pane. Change the table and this function together.
export function showcaseLayout(): LayoutItem[] {
  return layOut([
    // Attention first, so the two active demo alarms are the first panes on
    // the page instead of sitting below the fold. The cameras are a matched
    // pair of XL panes.
    section(
      'HOUSE STATUS',
      [
        stack(waterLeakAlarm(), sumpHighAlarm()),
        entryPoints(),
        stack(smokeAlarm(), garageDoorButton()),
        pane('BlindsTile', 'M'),
      ],
      [camera('XL', 'camera.front_porch', 'FRONT PORCH'), camera('XL', 'camera.backyard', 'BACKYARD')],
    ),

    // Two M bands. Weather is L for hero weight (its content would also fit
    // M). The clock moved to Household: a wide clock was mostly empty.
    section(
      'ENVIRONMENT',
      [pane('WeatherTile', 'L'), presence(), pane('NotificationFeedTile', 'M')],
      [
        pane('SunMoonTile', 'M'),
        windCompass(),
        stack(
          outdoorTemp(),
          pane('ValueTile', 'S', {
            entityId: 'sensor.outdoor_humidity',
            precision: 0,
            icon: 'mdiWaterPercent',
            label: 'Humidity',
          }),
        ),
        outdoorTempTrend(),
      ],
    ),

    // Vehicle, Clock, Mailbox and Trash are all S, so they pair up in two
    // columns instead of each floating in a tall pane.
    section('HOUSEHOLD', [
      pane('CalendarTile', 'M'),
      pane('LaundryTile', 'M'),
      stack(pane('VehicleTile', 'S'), pane('ClockTile', 'S')),
      stack(pane('MailboxTile', 'S'), pane('TrashScheduleTile', 'S')),
    ]),

    // The schedule timeline is the one pane here that uses extra width.
    section('COMFORT', [pane('HVACScheduleTile', 'L'), thermostat(), pane('AirPurifierTile', 'M')]),

    // The two diagrams scale with their pane, so they get the XL pair. Tanks,
    // gauge and ring are capped at about 200px of drawing, which is M.
    section(
      'ENERGY',
      [pane('EnergyFlowTile', 'XL'), whereItGoes()],
      [pane('TankTile', 'M'), propaneTank(), boilerGauge(), pane('DonutTile', 'M')],
    ),

    // demo: true skips the fetch and renders the sample digest (no CORS noise
    // in the console). The pane shows an excerpt and opens in full on click.
    section('HOMESTEAD', [
      pane('WeeklyDigestTile', 'L', { demo: true }),
      irrigation(),
      stack(pane('BeehiveTile', 'S'), pane('GeneratorTile', 'S')),
    ]),

    section('SYSTEMS', systemsBand()),
  ]);
}

export const SAMPLE_LAYOUTS: SampleLayout[] = [
  {
    id: 'welcome',
    name: 'Welcome',
    description:
      'First-run intro screen. Zero entity dependencies — pure instruction tiles. Re-add any time you want a reminder of what each control does.',
    build: welcomeLayout,
  },
  {
    id: 'smart-home',
    name: 'Smart Home Starter',
    description:
      'Compact four-section dashboard for a typical install: House Status, Home, Comfort, Systems. Alarms and doors first, then weather and presence, room controls, and network gear. Fork from here for everyday rooms.',
    build: smartHomeStarterLayout,
  },
  {
    id: 'homestead',
    name: 'Homestead Ops',
    description:
      'Operations board for property, utility and homestead monitoring: water alarms, tanks and generator first, then the weekly brief and weather, irrigation, hive and chores, trend charts, and network gear.',
    build: homesteadOpsLayout,
  },
  {
    id: 'showcase',
    name: 'Showcase',
    description:
      'Curated example of a finished dashboard in seven sections: House Status, Environment, Household, Comfort, Energy, Homestead, Systems. The /components page is the exhaustive tile catalog.',
    build: showcaseLayout,
  },
];
