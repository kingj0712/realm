# Realm — Internal Wiki

A living reference for the project owner and future Claude sessions. Capture decisions, tile capabilities, future ideas, and rationale here so we never re-litigate the same questions. Treat the **Future Ideas** and **Open Questions** sections as durable scratchpads — append to them as new ideas land.

Companion docs: `CLAUDE.md` (build/deploy quickstart for Claude sessions), `\\homeassistant.local\config\CLAUDE.md` (broader HA context).

---

## 1. What Realm Is

Realm is a custom React-based Home Assistant dashboard registered as a `panel_custom` at sidebar slug `/realm`. It's intentionally separate from Lovelace and from the existing `scada-panel` React app. The visual language is full SCADA: dense industrial HMI, dark neutral surfaces, SCADA palette for state semantics, Barlow Semi Condensed + IBM Plex Mono typography. Tiles emphasize personality (tank visuals, animated flow, gauges, charts) over flat data tables.

The app starts as a single-pane-of-glass overview and is intended to grow into:

- Interactive floorplans (SVG, sourced from SweetHome3D exports)
- Per-room and per-equipment deep-dive pages
- History plots and analytics
- Eventually replacing the older scada-panel entirely

---

## 1.5 Vision & Goals

Realm should be **the easiest HA dashboard to customize and the most fun to use**. Today it leans personal (the author's entities, the author's layout). The direction we're moving toward:

### Pillars (use these to evaluate every change)

1. **Easy to navigate.** Every action discoverable in ≤2 clicks from the active page. Tab bar always visible. Edit toggle obvious. No hidden menus or right-click-only essentials.
2. **Intuitive.** Gestures and patterns match what users expect — iOS-home-screen for drag, Notion-block for tile config, browser-tab for tab management. Click-in-view-mode = activate the tile. Click-in-edit-mode = configure it. Same actions always live in the same place.
3. **Extremely customizable.** Every pane has all its settings in plain words, and every look that fits its device. Themes, templates, an order of its own on a phone. Power users can go deep; new users get sensible defaults.
4. **Fun.** Animations serve the data (tank fills, drum spins, alarm pulses, dashed flow lines) — not gratuitous, but never afraid of personality. Satisfying micro-interactions. Tiles that delight: more weird/specific tile types as inspiration strikes.

### Active backlog — pull from here when planning rounds

**Path to fork-and-customize (anyone can use this, not just the author):**
- [x] **First run**: a new installation has an empty tab that shows three ways to start. The instructions of the old Welcome tab are gone. `src/edit/start/StartPage.tsx`. Every pane there is, is on the `/components` page.
- [x] **Generic defaults** — done in round 12. Demo people now use `person.user_1` / `person.user_2` style IDs instead of author-specific examples.
- [x] **Templates**: Smart Home Starter, Homestead Ops and Showcase (`src/edit/sampleLayouts.ts`), with the devices of the house in them and a live picture before one is made. `src/edit/start/Templates.tsx`.
- [x] **Deploy target configuration** — done in v0.9.1: `REALM_DEPLOY_TARGET` env var overrides the hardcoded HA share path.
- [x] **Replace devices**: what a tab is about that this house does not have, with the best thing here beside each, as one undo step. `src/edit/start/ReplaceDevices.tsx`.
- [x] **Build from my home**: floors, rooms and devices of Home Assistant as a finished dashboard, every part of which can be ticked off before it is made. `src/edit/start/BuildHome.tsx`, the rules in `src/edit/sections/`.
- [x] **Onboarding flow**: the three ways to start are it. No wizard and no tour.
- [ ] **Setup docs** — a tutorial walking from `git clone` → live HA panel in 10 minutes.

**Navigation polish:**
- [x] Keyboard shortcuts: everything edit mode can do, in the list behind `?`. The single keys can be turned off per device.
- [x] Inline tab rename instead of `window.prompt` — done in round 10.
- [x] Deep-dive routes scaffolded — `/entity/:entityId` and `/room/:roomId` routes ship in round 14 with title/state/attributes/history. Tiles still open modals by default; switching modal-vs-route on tile click is incremental work.
- [ ] Tab drag-reorder.

**Intuitive UX:**
- [x] No `window.prompt` and no `confirm`: a deleted tab or pane has an Undo, and Reset, Import and Restore ask in a window of Realm's own that names what goes.
- [x] **Visual feedback for service calls** — done in round 14. `HassStore.subscribeServiceEvents()` emits success/error/no-handler events; `ToastHost` renders a SCADA-styled toast stack via `ModalPortal`. Bottom-right on desktop, bottom-center on mobile.
- [x] **One bad pane does not take the page down** (`TileErrorBoundary`): it says what is wrong in its place and tries again by itself.
- [x] **Confirm before consequential actions**, done in round 14. Since the pane migration it hangs on the command and not on the tile (`src/components/pane/guard.ts`): unlock, open a garage or a gate, disarm and start ask in every pane, everything else acts at once, and `ask` (Always, Never) on Button, Blinds and Curtain overrides it. Uses a shadow-root-friendly `ConfirmModal` rather than `window.confirm`.
- [x] **One vocabulary for a pane with nothing to show**: seven kinds, in every pane (`src/format/missing.ts`).
- [ ] Loading skeleton instead of empty tile while history fetches.
- [x] Drag preview that follows cursor with size badge: round 16.

**Customizability:**
- [x] **An order of its own on a phone**: round 16. The list of edit mode on a narrow screen writes `LayoutItem.layouts.sm` and `.xs`, and the order survives edits made on a larger one. Sizes are not set per screen, and nobody has asked for it.
- [ ] Theme picker — surface palette and accent color, not just the SCADA defaults. See section 12.
- [ ] Custom row height / column count per tab.
- [x] Export and Import a dashboard as a file, behind More.
- [x] **Named snapshots**, behind More: save, restore, rename, delete, export. Stored where the dashboard is stored. Realm makes one by itself before the first change of an edit.
- [x] **One dashboard on every device**: stored in Home Assistant through the Realm integration, with conflicts, offline edits and view-only users handled. See Persistence.
- [x] **Choosing a device**: the house itself, room by room, with a search over names, rooms and ids and what each thing says now. What suits the place best comes first. Round 16.2.
- [ ] User-defined tile templates (save a configured tile as a reusable preset).
- [ ] Custom CSS hook for power users.

**Fun:**
- [ ] More personality tiles — coop status with chicken icons, beehive with bee animation, rain-radar tile with falling raindrops.
- [ ] Satisfying drag/drop sound effects (off by default, toggleable).
- [ ] Tile reveal animation when entering edit mode.
- [ ] Easter egg tile types (Pong-Tile? Aquarium-Tile that shows fake fish?).
- [ ] Confetti animation when an alarm clears.
- [ ] Status-color "weather effects" on the dashboard background (subtle gradient shift when an alarm is active).

---

## 2. Architecture Overview

### Source & deploy
- **Source repo:** local Windows checkout (path varies per machine — author's is `C:\Users\kingj\dev\realm\`).
- **Build:** Vite library mode → single ES module bundle (`dist/realm.js`).
- **Deploy:** `npm run deploy` copies the bundle into `\\homeassistant.local\config\www\realm\realm.js` over SMB.
- **HA serves it** at `/local/realm/realm.js`, which `panel_custom:` in `configuration.yaml` references.
- After the very first deploy, HA needs a full restart for `panel_custom` to register. Subsequent bundle updates only need a hard browser refresh (devtools → Disable cache, or incognito tab).

### Runtime composition
- `src/main.tsx` defines `<realm-panel>` as a custom element, attaches Shadow DOM, injects fonts + tokens CSS + component CSS, mounts React into a div inside the shadow root.
- React 19 + React Router 7 (HashRouter — HA owns the URL above `/realm`).
- Routes: `/` (Overview — config-driven, editable) and `/components` (static demo of every tile variant).

### State layers
- **`HassProvider` + `useEntity(id)`** — `useSyncExternalStore`-backed selector hook. Subscribing per-entity avoids full-tree re-renders when HA state mutates constantly.
- **Live/demo store (`createMockStore()`)** powers everything. The demo pool keeps local dev and the Components page interactive. In Home Assistant, `HassStore.syncFromLive()` overlays live entities on top, live wins on collisions, a pane that still points at a sample says Demo and nothing else, and service calls route to HA only when the target entity is live. A `setHistoryProvider` still returns cached random-walk series for sparklines/plots.
- **Dashboard store (`src/state/`)**: owns the dashboard document with undo and redo, the snapshots, the edit mode flag and the selected tile. It saves through an interface and does not know where to: see Persistence below.

### Design tokens
- `src/styles/tokens.css` is the locked variables file (surfaces, type scale, status colors, status background tints for pills, spacing, radii).
- `src/styles/components.css` holds the pane frame, the app chrome, the editor and the windows. `src/styles/pane.css` holds the slots, the shared pane pieces and the controls, `src/styles/panes/*.css` the tiles, one file per group.
- All injected into the Shadow DOM via `?inline` imports in `main.tsx`.
- Fonts: Barlow Semi Condensed + IBM Plex Mono + Barlow, loaded once via a `<link>` injected into `document.head` (Shadow DOM children inherit document-level font registrations).

### Why Shadow DOM?
- Isolates Realm's styling from HA's chrome and from user-installed themes. We fully own the surface inside the panel. The HA theme (`realm_dark.yaml`) governs only the surrounding HA chrome (sidebar, header) so the two read coherently side by side.

---

## 3. Tile Catalog

All 60+ tile types (60 in the registry today plus the `EntityDetailModal` infrastructure entry). Each tile is a React component that subscribes to its own entities via `useEntity`. Edit-mode adds a serializable config schema in `src/edit/tileRegistry.tsx`. The exhaustive live demo lives at `/components`; the Showcase tab is a curated subset.

### Templates: what each one is for

"From a template" (on an empty tab, and behind More in edit mode) offers three pages, each with a different purpose. None is exhaustive; each is a starting point for a particular dashboard mood. In a real house every pane looks for a device that fits it, and what finds none is left out.

| Template | Purpose |
|----------|---------|
| **Smart Home Starter** | Compact practical home layout. Four sections: House Status / Home / Comfort / Systems, one band of four columns each. Only things most houses have. About 40% of the Showcase; good base for a typical install. |
| **Homestead Ops** | Utilities / property / homestead operations. SCADA-leaning, dense, dominated by status telemetry rather than lifestyle cards: water alarms, tanks and generator with a row of small levels, the weekly brief and the weather, irrigation, hive and chores, trends, network gear. |
| **Showcase** | Polished example of what a finished Realm dashboard can look like. Seven sections (House Status / Environment / Household / Comfort / Energy / Homestead / Systems), 43 panes; not meant for daily use as-is, but for inspiration and as a reference for tile sizing/composition. |
| **/components page** (not a template) | Exhaustive catalog of every tile variant in six groups, at the size a dashboard would give it. Use it to discover tile types when building a layout from scratch. |

| Tile | Category | Purpose / Visual |
|------|----------|------------------|
| **ValueTile** | Info | One number with its unit. Under it the 24 h high and low, or a strip with its limits; a trend beside it, or under it in a taller pane. Limits (`warn`/`alarm`) mark the pane, never the number. |
| **StatusTile** | Info | One on/off thing as a word (Open, Clear) behind a square that says whether that is a problem, since when, and its day. The words and what they mean are configurable (`states`). |
| **AlarmTile** | Info | Smoke, leak, high water. Quiet while clear. Active, the pane is red and its mark blinks for one minute. |
| **ToggleTile** | Control | A light or a switch: the lamp switches it, the rest of the pane opens the details. Since when, and how often in the last day. |
| **ButtonTile** | Control | A state and the one thing to do about it. The verb follows the state (Open, Close, Stop, Unlock, Press) unless the pane sets its own words or service. |
| **SetpointTile** | Control | A small thermostat: the room as the hero, the target between two buttons, the mode where there is height for it. Two targets in Heat/Cool. |
| **SliderTile** | Control | A dimmable light: lamp, level, slider (`light.turn_on` with `brightness_pct` on release), four levels in a tall pane. |
| **ColorPickerTile** | Control | Brightness as the hero, the lamp in the light's color, and a card of whites and colors as big as the pane has room for. Hue, strength and white as sliders are in the details. |
| **TankTile** | Visualization | A tank with its level, the marks where it warns and alarms, days left when the use of the last weeks says so, and the trend. The window has the month, and when it will be low and empty. |
| **GaugeTile** | Visualization | A dial with its range, limits and normal band, the number in its middle, high and low at its foot. |
| **DonutTile** | Visualization | A percentage as a ring, drawn like the gauge. A trend and figures beside it in wide panes. |
| **BarTile** | Visualization | A number over a filled strip with its limits and the ends of its scale; its day under that from M up. |
| **SparklineTile** | Visualization | A number and its line. In a short pane the line gets all the width the number leaves. |
| **PlotTile** | Visualization | The last 24 hours (or `hours`) with a time axis, round numbers, limits as lines and a readout under the pointer (ECharts). A sparkline in a short pane, over the same stretch. |
| **HistoryBarsTile** | Visualization | Today so far as the number, beside what is usual by this time, and a bar per day with the average as a line. For a meter that never starts over as well: what it shows is the last of the figures, and always in the window. A net meter has a line at zero, a reading a stretch from the lowest to the highest of each day. The window has the days with their numbers, today by the hour, and all decimals. From a list attribute (last value is today), else from Home Assistant's own history: as far back as `bars` says for a sensor with a `state_class`, ten days for any other. Limits are those of a day. |
| **HeatmapTile** | Visualization | The same as a calendar of four weeks, a row per week, today bottom right. Bars while there is less than a week. |
| **WeatherTile** | Info | Temperature, drawn sky, whether it will rain today, high and low, then as many forecast days as fit: columns, or bars that float at their high and low (hours, when the service knows only a day or two). The forecast comes from Home Assistant by subscription: daily, else twice daily, else days made of hours. Without any of them it lists its figures. The window has the next 24 hours, temperature over the chance of rain, when there is an hourly forecast. |
| **CameraTile** | Info | The picture is the pane, never cropped. Where the pane has another shape than the picture, the name and state stand under or beside it. Recording is a dot and a word. `placeholderLabel` tags a demo picture as DEMO. |
| **MediaPlayerTile** | Control | Title, artist, cover, progress (drag to seek), transport and volume. Without a cover a record whose arm is as far in as the song is. Off and idle are states of their own. |
| **EnergyFlowTile** | Visualization | Home use now and the mix it comes from, with a pipe per source. Thickness is power, dashes and arrow run its way, and a word says importing, exporting, charging. |
| **ClockTile** | Info | The time, as big as the pane allows, the date, a day bar from sunrise to sunset when `sun.sun` exists, and a month in tall and wide panes. Seconds are optional. |
| **AreaListTile** | Group | Rooms as a table: readings, sensors and switches in columns that line up, with a trend per room where there is width. Cells are typed (`value` / `binary` / `toggle`). What is on is the hero. |
| **MultiMetricTile** | Group | A few readings that belong together (boiler supply, return, delta-T, pressure): a table with the day of each one, big numbers beside each other in a short wide pane, a chart each when there are one or two. Per-metric limits mark the row. |
| **StatusListTile** | Group | Doors, lights, pumps: how many are open or on as the hero, which ones and for how long as rows, their day as strips in bigger panes. |
| **PresenceListTile** | Group | Who is home. Faces in a short pane, cards in a wide one, else a row per person with where, since when and their day. |
| **CalendarTile** | Info | What is next as the headline, then the coming four weeks, a line each with its day and time. Something that goes on for days (a school holiday, a trip) comes after the rest of today, says until when, and is the headline only when there is nothing else until the end of tomorrow. A short pane says how much more there is today. The window has all of it in the same order. |
| **TodoListTile** | Info | What is left, to tick off (`todo.update_item`). Reads the real list of any `todo.*` entity and follows it: a task added on a phone is there at once. The late ones are never the ones cut, their notes are in the window. A list that cannot be changed has no boxes. |
| **PersonTile** | Info | One person: picture or initials, home, away or the zone, since when, and their day or week at home. |
| **SceneButtonTile** | Control | One button that runs the scene, and when it last ran. From M up it lists what the scene sets (`entity_id`) and how that stands now. |
| **NotificationFeedTile** | Info | What happened, without a template sensor: the notifications of Home Assistant (Dismiss is in the window), and what the detectors, doors, garage doors, locks and alarm panels of the house did. `entityIds` picks others, `entityId` a sensor with a list of its own in `items`. What still goes on is the headline ("Ongoing since 4:19 PM"), then the most serious event of the last 24 hours. The rest follows newest first, days are group labels, the serious ones carry the mark, hollow when they are over, and the last day is a strip with a tick per event. What repeats is one line with a count. The pane itself never alarms: the leak has a pane of its own for that. |
| **WindCompassTile** | Visualization | A compass with the speed in its middle and a marker where the wind comes from. Beaufort word, gusts (`gustEntityId`), the high of the day. |
| **SunMoonTile** | Visualization | The sun on its arc with the daylight left inside it, sunrise and sunset, and the moon drawn in its phase. |
| **NetworkTile** | Info | Internet status with down/up speed and ping, a mirrored trend with download/upload sensors, or the outages without. |
| **ServerStatsTile** | Info | CPU, RAM and disk of a host: three figures over three meters, and the day of CPU and RAM. |
| **VacuumTile** | Control | What the robot is doing, a drawing with the battery as its ring, when it cleaned this week, and the buttons that make sense in its state. |
| **BeehiveTile** | Homestead | Weight with its gain over a week and the trend, brood temperature against its range (`brood`, or `{}` to check nothing in winter), humidity. |
| **IrrigationTile** | Homestead | Sprinkler zones with a switch each: what runs, for how much longer (optional `timerEntityId`: a timer, an end time or minutes left), when the others last ran, and their week. |
| **TrashScheduleTile** | Homestead | Days to the next pickup, which bin, the date, and the weeks ahead in taller panes. |
| **GeneratorTile** | Homestead | State word, fuel as a tank or a meter (warns under 25%), when it last ran, engine hours, and whether it did its weekly test. |
| **MailboxTile** | Homestead | Packages and letters, when they came, and the earlier deliveries of the week from M up. |
| **TimerTile** | Info | A kitchen timer: the time left as the hero, a dial whose full turn is the whole time, start, pause, resume, cancel. |
| **HVACScheduleTile** | Info | The setpoint now, until when, and the day as steps with a line at now. Reads our own `schedule` attribute, one number per step. |
| **ClimateThermostatTile** | Control | The full thermostat: room, target, mode, fan, humidity. With `temperatureHistoryEntityId` it draws the day with the target in it, without one a dial. Booleans (`showModeButtons`, `showFanButtons`, `showPresetButtons`, `showHumidity`, `showAction`) say what the pane shows; the details always have everything. Drawn by `climatePane.tsx`, as SetpointTile is. |
| **AirPurifierTile** | Control | PM2.5 and its word (US EPA breakpoints of 2024) as the hero, the lamp is the power, a slider the speed, then presets, the day's trend, PM1, PM10 and the filter. |
| **LightFanTile** | Control | A ceiling fan with a light: two halves, each with a lamp, a level, a day (or week) of history and a slider. Presets and direction are in the details. |
| **CurtainTile** | Control | A drawn window whose curtains stand where the real ones do, position slider, Open, Stop, Close. Shares `coverPane.tsx` with Blinds. |
| **NASTile** | Info | How full the NAS is, as a ring with what is free inside it, plus throughput and users. Wider panes draw the last 30 days and say when it will be full, which is the line in the ring where it does not know its size in TB. Warns from 85%. |
| **SpeedTestTile** | Info | The last speed test and its age, with a Run test button (configurable service). With download/upload/ping sensors it draws the results of a week. |
| **StarlinkTile** | Info | Throughput, ping, uptime and how much of the sky is blocked (a warning past 5%). A trend with download/upload sensors. |
| **UDMTile** | Info | UniFi gateway: throughput, WAN state, clients, uptime, optional CPU and memory sensors. |
| **VehicleTile** | Control | Charge or fuel as the hero, range, the car drawn with what is left in it, doors and climate in words. Buttons only for what is wired. Unlock and Start ask first. Start needs `startEntityId` (button, script or switch). |
| **LaundryTile** | Info | Washer and dryer as the doors of two front loaders: the program on the rim, the time left, and a drum that turns while they run. Optional done-at sensors, and `washerExtras` / `dryerExtras` arrays of `{label, entityId}` for more rows. One machine is fine. |
| **SankeyTile** | Visualization | Hand-rolled Sankey: sources → consumers on one shared scale, proportional ribbon widths, with an Unmetered node for whatever the two sides do not account for. A negative reading moves the node to the other column (grid export, battery charging), and W / kW / MW are converted to the first node's unit. |
| **CountdownTile** | Info | Days to a date, then Tomorrow, Today, hours and minutes, with the day marked in a few weeks of calendar. Optional repeat (daily/weekly/monthly/yearly). |
| **WeatherRadarTile** | Visualization | A frame for an embedded map (Windy, RainViewer). Without a URL it says what to do. |
| **ApplianceTile** | Info | One machine. Time left on a progress ring, an oven on its way to a target, fridge and freezer temperatures, or idle with its last days. Optional done-at and power sensors. |
| **HomelabTile** | Info | A block per host with CPU, RAM and disk meters and its day, in the richest form in which all of them fit. A host with a status sensor that is down goes first. |
| **BlindsTile** | Control | A drawn window whose blind hangs where the real one does, slats tilted if it reports a tilt. Position slider, Open, Stop, Close; the tilt is in the details. |
| **WeeklyDigestTile** | Info | Pulls weekly digest text from a configurable endpoint. Default URL is empty so the tile shows a SAMPLE digest until you point it at your own service. Server must allow CORS from the HA origin. |
| **EntityDetailModal** | (infra) | The detail window: the last day of a number or the week of a word, the attributes, and whatever controls and other sensors the pane has. Pattern: `useState(false)`, `onClick` on BaseTile, the window behind the condition. |
| **HeaderTile** | Misc | Section header text (no BaseTile chrome). Configurable text and optional subtitle. The rule is neutral: the old `accent` prop still loads from saved layouts but no longer colors anything. Drop above a group of tiles to label that section. Defaults to full width × 40px. |

---

## 4. Edit Mode

### How to use
1. Open Realm. The Overview is the only page that can be edited (Components is a catalog).
2. Press **Edit** at the right end of the top bar, or `E`. The bar turns blue-green and says EDITING, **Done** stands where Edit was, and the commands are in a dock at the bottom: Undo, Redo, **Add pane**, **More**, `?`. Nothing on the page moves.
3. **Rearrange:** drag a pane by any part of it. A label on it says what happens when you let go: the size of the place, Swap with another pane, or New row (over a section header or between two bands). `Esc` puts it back. With a finger, rest on the pane for a moment first.
4. **A section** goes along with its header: drag the header, or select it and use its bar.
5. **Resize:** drag the corner, or the right or bottom edge of the selected pane. It snaps to the sizes that pane is good at; hold `Alt` for any size.
6. **Without dragging:** press a pane. Its bar has Move (arrows, Swap with..., To section, To tab), Size, Duplicate and More. The keyboard does all of it too, see `?`.
7. **Several panes:** `Shift` and a press, or draw a box from beside the panes, also from the margin of the page. `Ctrl+C` and `Ctrl+V` also work between tabs.
8. **Add a pane:** Add pane, or `/`. The panel has your home as a tree: rooms, devices, what is on them. Drag a row onto the page, or press its plus.
    - A **device** comes with everything of it in its place, a **room** as a finished section, a **sensor** as the pane that suits it.
    - Dropped on a pane that can show it, the pane takes it over ("Use here"). Over a small gap it takes a smaller size.
    - What was just added stands at the foot of the panel with other looks to press, so you can go on dragging.
    - The **Gallery** is the other way round: choose a look, then what it should show.
9. **Change a pane:** press it. The panel has what it shows, its looks as live pictures, limits on a ruler, the other sensors in it, name and icon, size, and what else is on the same device. A look you leave gives everything back when you return to it, and no other pane moves for one.
10. **Delete:** `Del`, or More on the bar. A toast offers Undo.
11. **On a phone or a small tablet** edit mode is a list with arrows. It changes the order on that kind of screen only; the layout on a larger one stays.
12. **Behind More:** Build from my home, From a template, Replace devices (for a dashboard from another house), Alarms of this tab, Snapshots, Export and Import.
13. **Reset** (behind More) goes back to the tabs Realm comes with. Reset, Import and restoring a snapshot say what goes, save a snapshot first ("Before reset", "Before import", "Before restore"), and a toast offers Undo. Realm also saves one by itself before your first change ("Before edit", the last five are kept).

### Layout schema
```ts
interface LayoutItem {
  id: string;       // unique
  type: string;     // tile registry key, e.g. 'TankTile'
  x: number;        // grid column
  y: number;        // grid row
  w: number;        // width in columns
  h: number;        // height in 20px rows
  props: Record<string, unknown>;  // tile-specific config, all JSON-serializable
}
```

The `icon` prop is stored as a string name (e.g. `"mdiBarrel"`); the tile registry resolves it to a React element when rendering. This keeps the whole layout JSON-serializable.

### Persistence
- **With the Realm integration set up in Home Assistant**, the dashboard and its snapshots are stored there. Every device shows the same one, a change on one appears on the others, and Home Assistant's backups include it. Only administrators can change it.
- **Without it**, everything stays in this browser, in localStorage under `realm:layout:overview` and `realm:layout:snapshots`, as it always has. Realm says nothing about it.
- The open tab belongs to the device and is never shared.
- **Moving over:** with a dashboard in this browser and none in Home Assistant yet, a bar at the top offers "Save in Home Assistant". Without a connection it waits for one, and when it is refused the bar comes back. The browser keeps its copy, and so does every other browser that had one: Snapshots lists it under "Only in this browser", and a bar says so until somebody closes it.
- **While editing**, the dock says Saved, Saving or Not saved yet, with the reason. Without a connection the edits wait on the device, also through a reload. After Done, a bar at the bottom says when the last changes are still not saved.
- **Two devices changed it at the same time:** Realm says what is different and asks which version to use. The other one becomes a snapshot.
- The schema is versioned (`LAYOUT_VERSION`). A version this build cannot read is never written over: in the browser it is set aside first, from Home Assistant the screen turns view only and asks for a reload.
- How it works, and why: `docs/design/dashboard-storage.md`.

### Responsive grid
- Breakpoints are container widths (`BREAKPOINTS` in `src/layout/grid.ts`), so inside HA the sidebar comes off first.
- Phone (under 480px): 4 columns.
- Large phone / portrait tablet (480 to 899px): 6 columns.
- Landscape tablet / small laptop (900 to 1023px): 8 columns.
- Desktop (1024px and up): 12 columns.
- Only the 12-column layout is saved. Narrower layouts are reflowed from it at render time: a tile with `w: 3` renders half width at 4 and 6 columns and 2 of 8 at 8 columns; `w: 6` renders full width at 4 and 6 columns and 4 of 8 at 8 columns.
- An order given in edit mode on a narrow screen is saved for that breakpoint only (`layouts.sm`, `layouts.xs`), and survives edits made on a larger one.
- Panes stay where they are put. Nothing moves up into a gap, and nothing moves while another pane is dragged.

---

## 5. Live/Demo Data Approach

The demo store (`src/hass/MockHass.ts`) ships with ~100 seed entities covering every tile type. It also implements service handlers for the operations tiles actually call: `light.turn_on/turn_off/toggle`, `switch.turn_on/turn_off/toggle`, `climate.set_temperature`, `cover.*`, `media_player.*`, `scene.turn_on`, `todo.update_item`, `vacuum.start/stop/return_to_base`, `timer.start/pause/cancel`.

History (for sparklines, plots, history bars) is generated by `src/hass/demoHistory.ts`, the one demo generator: a mean-reverting walk built backward from the entity's current state, so the line ends on the reading without a jump, and kept inside sensible limits by `historyLimits()` (0 to 100 for a percentage, 0 to 360 for a bearing, never below zero for power; temperatures and readings that are already negative are left open). It is seeded from the entity_id, so it is the same picture on every read and every reload. On/off style entities get a generated on/off timeline the same way.

Demo timestamps are relative to page load, never fixed dates: use `rel(minutes)`, `relDate(days)` and `relAt(days, 'HH:MM')` from `MockHass.ts` for anything dated (countdown, timer, calendar, notifications, forecast and so on). Things that belong to a time of day are pinned to the clock instead (the dentist at 15:00, the mail at 13:30, the Good Morning scene at 7:00). `sun.sun` is set from the local clock once, at page load, and does not move until a reload; the HVAC schedule's NOW marker follows the local clock. `last_changed` is staggered per entity (the `CHANGED_MINS_AGO` table for entities with a story, a stable id-derived age for the rest), so "since" text is believable.

When Realm runs inside Home Assistant:
- `main.tsx` receives HA's injected `hass` object and calls `HassStore.syncFromLive(value.states)`.
- Live entities overlay demo entities by entity_id, so real HA wins on collisions. A demo-only entity is shown as a sample from then on (tag Demo, no value, no alarm), except on the Components page. An entity that HA no longer has is dropped.
- `HassStore.callService()` routes actions to HA only when the target entity is live. Demo-only targets keep using the local mock handler.
- Tiles do not need to know whether an entity is live or demo: `useEntityDisplay` and `useEntity` decide it for them.

Live entities use HA's REST `history/period` API when `hass.callApi` is available (`src/hass/liveHistory.ts`), and for numeric windows of more than three days the hourly long-term statistics with the last day of raw history behind them (`src/hass/live/statistics.ts`). The recorder deletes raw history after ten days and keeps the statistics for good, but it only makes them for a sensor with a `state_class`: give a template sensor one (`state_class: measurement`, or `total_increasing` for a meter) and its bars, map and month reach back from then on. Demo-only entities keep generated history.

Forecasts, calendars, to-do lists, notifications and events come over the websocket (`src/hass/live/`, contract in `docs/design/live-data.md`). A sample has the same data in its attributes, and the same hooks read it there.

How history is held (`src/hass/HistoryCache.ts`, pure helpers in `src/hass/historySeries.ts`):
- One raw series of (time, state) points per entity. Every chart is resampled from it into time buckets, so the point count is not part of the cache.
- Reads never fetch. Mounting a history hook subscribes, and subscribing starts the one shared load.
- A state change appends a point. Live series are topped up from HA every 10 minutes to catch anything the state stream missed.
- After every load the entity's current state is put on the end of the series (the recorder writes in batches, so the newest change can be missing from the answer), which is what keeps a trend ending on the number its tile shows.
- A failed fetch is retried after 1, 2, 4 and 8 minutes, then every 10, with one console warning per run of failures. A series no tile has shown for 10 minutes is dropped at its next state change.
- Buckets sit on a UTC grid. That is fine for sub-day buckets; a day of the house is `useHistoryDays`. `useHistory` returns plain values with empty buckets left out, so index-based tiles close gaps up; use `useHistoryPoints` for anything drawn against time.
- Hooks: `useHistory(entityId, points, windowMs)` for plain values, `useHistoryPoints` for `{ t, v }` with timestamps, `useStateHistory(entityId, windowMs)` for on/off and zone segments. The window defaults to 24h.

How text is written (`src/format/`). Value, Status, Alarm, Clock and SpeedTest are fully on it so far. Weather and the thermostat use `stateText` for their words, Calendar, Countdown and TrashSchedule use `parseHaDate`, Appliance uses `isZeroDuration` and ColorPicker uses `color.ts`. Everything else still formats by hand:
- `value.ts`: one decimals resolver. Order: the pane's own `precision`, HA's display precision (`hass.entities`), the device class and unit table, then a magnitude rule decided once per entity so digits do not jitter when a reading crosses 100. Numbers follow the Number format of the HA profile. Units print exactly as HA sends them.
- `time.ts`: one clock format per dashboard from `hass.locale.time_format` (the browser's when there is no HA), relative ages ("12 min ago"), `formatWhen` ("Yesterday 10:30"), durations, and `parseHaDate`, which keeps a date-only string like `2026-05-16` on its own day in every time zone and reads a time without a zone on the clock of the house.
- `zone.ts`: the clock of the house (`hass.config.time_zone`) and the one the panes print in (the browser's, or the house's when the HA profile says server).
- `stateText.ts`: state words by domain and device class (a door says Open or Closed, a moisture sensor Leak or Dry), with HA's own formatter for other languages. Two call forms: `stateText(entity)` returns `{ text, status }`; `stateText(domain, state)` returns the word alone, for a bare enum with no entity behind it (a forecast condition, one hvac mode in a list).
- `color.ts`: `hsToRgb` and `rgbToHs` in HA's units, for light swatches and the demo light service.
- `main.tsx` copies `hass.locale`, `hass.entities` and `hass.formatEntityState` into the store (`HassStore.setEnv`); tiles read them with `useHassEnv()`.

Missing and empty panes (`src/components/MissingState.tsx`, wording in `src/format/missing.ts`): seven kinds (no-entity, not-found, offline, no-data, empty-collection, needs-setup, demo), one line top-left under the header, a dashed ghost, and an action cue that shows in edit mode only. The `useEntityDisplay(entityId)` hook (a wrapper over `getEntityDisplayState()`) returns the entity-backed kinds as `missing`. An offline entity that guards something (smoke, leak, door, lock) is a warning; any other is stale. The `UNMAPPED` / `UNAVAILABLE` vocabulary from round 14 is still used by Tank, Gauge and Bar until they move.

---

## 6. Deploy Workflow

```
cd C:\Users\kingj\dev\realm
npm run dev          # local Vite dev server (renders panel in browser without HA)
npm run build        # tsc --noEmit + Vite library build → dist/realm.js
npm run deploy       # build + node scripts/deploy.mjs (copies bundle to /config/www/realm/)
npm run deploy:only  # skip build, just copy existing dist/
```

After deploy, hard-refresh Realm in the browser. If you've changed `panel_custom:` (added/removed entries), HA needs a full restart.

If the HA theme needs reloading: Developer Tools → YAML → Themes.

---

## 7. Watch-Outs / Gotchas

- **Non-secure context:** HA accessed at `http://homeassistant.local:8123` is non-secure. `crypto.randomUUID()`, `crypto.subtle.*`, and other secure-context-only Web Crypto APIs are unavailable. Use `src/hass/uid.ts` (Math.random fallback) for any non-cryptographic uniqueness needs.
- **Vite library mode + NODE_ENV:** Library mode doesn't substitute `process.env.NODE_ENV` automatically. `vite.config.ts` does this via `define`. If you ever see `process is not defined` in console, check this.
- **HA MDC text-field vars:** Older `input-*` theme vars don't reach HA's MD3 text fields. `realm_dark.yaml` sets both old and `--mdc-text-field-*` / `--mdc-select-*` / `--mdc-dialog-*` vars.
- **Hooks rules:** `useEntity(undefined)` would violate rules of hooks if guarded conditionally. Always call with a string (use `entityId ?? ''` for optionals — store handles missing entities by returning null).
- **Bundle cache:** Hard refresh doesn't always bypass cached ES module imports for `panel_custom`. Use devtools → Disable cache, or incognito, when iterating.
- **scada-panel Google Fonts bug:** The older scada-panel JS at `/local/scada-panel/scada-panel.js` does an ES `import` of a Google Fonts CSS URL, which always fails MIME-type check. Shows in console regardless of which panel is open. Pre-existing, not Realm's problem.

---

## 8. Themes

Two themes coexist in `\\homeassistant.local\config\themes\`:

- **`scada_dark.yaml`** — paired with the older scada-panel React app. Navy `#05101e` surfaces.
- **`realm_dark.yaml`** — paired with Realm. Neutral near-black `#0d0f12` surfaces. SCADA state palette and Barlow Condensed / Share Tech Mono fonts preserved.

Switch in **Settings → Profile → Theme**. Eventually `scada_dark` may be retired when scada-panel is sunset.

---

## 9. Future Ideas (append freely)

Tile concepts not yet built. Add to this list as they come up.

- **PlotTile v2** — multi-series, zoomable, with crosshair tooltip. Probably needs ECharts or uPlot.
- **MapTile** — leaflet map for device_tracker / GPS entities.
- **FloorplanTile** — SVG floor plan with overlaid live entity hotspots.
- **CompassTile (generic)** — bearing-only compass for vehicles, etc.
- **CounterTile** — generic up-only counter with optional trend arrow.
- **RingProgressTile** — like Donut but for arbitrary 0-N progress (not %).
- **DualGaugeTile** — two arcs (e.g. supply + return temp) on one tile.
- **PhaseDiagramTile** — V/A/PF for electrical phases.
- **WaterFlowTile** — flow-rate dial for well/cistern.
- **GreenhouseTile** — temp/humidity/CO2/vent in one composite.
- **CoopTile** — chicken coop: temp + door state + egg count + light.
- **SoilZoneTile** — moisture/temp/EC per garden zone.
- **TideTile** — coastal tide info (for users near a coast).
- **BirdCamTile** — game cam with recent capture thumbnails.
- **Sankey/EnergySankey** — energy in/out flow with proportional links.
- **TopologyTile** — network topology with live status dots.
- **VoiceTile** — last command + transcript.
- **MarkdownTile** — free-form notes/markdown.
- **IframeTile** — embed external dashboards.
- **NextEventTile** — single biggest upcoming calendar event hero.
- **FrostWarningTile** — overnight low + frost advisory.
- **AirQualityTile** — AQI rose with PM2.5/PM10/VOC.
- **TideCalendarTile** — moon phase + tide schedule combo.
- **HouseEnergyToday** — kWh used today + cost.
- **SchedulerTile** — visual editor for automations/schedules.

### Bigger features

- **Multiple dashboards / pages** — beyond Overview, support per-room and per-equipment deep-dives (route + layout per slug).
- **Floorplans** — Sweet Home 3D SVG exports, with entity hotspots, become its own route at `/realm#/floorplan/:floor`.
- **Real-time graphs** — proper history view at `/realm#/plot` with date pickers, comparison series.
- **Notifications inbox** — central feed of HA events with snooze/dismiss.
- **Tile-level conditional visibility** — hide a tile when an entity is unavailable, or only show alarms when active.
- **Tile groups / Panels** — a Panel container that wraps tiles in a category-colored top-border frame (like the SCADA Lovelace card's stack-in-card pattern). Useful for grouping related tiles visually.
- **Tile linking** — clicking a tile navigates to its deep-dive page (per-entity history view).
- **Mobile-tuned tile variants** — some tiles want different visuals on small screens (e.g. PlotTile collapses to sparkline below 600px).

---

## 9.0 Recent rounds — quick changelog

Most recent first. Sections 9.1–9.5 below have round-specific detail.

| Round | Headline shipped |
|-------|------------------|
| **16.2** (current) | **From a device to a pane.** The panel of edit mode starts from the house and no longer from a list of 60 types: rooms, devices and what is on them, with what each says now. Drag a sensor, a device or a room onto the page, or press its plus. A device comes with everything of it in place, a room is a finished section, and a small gap gets a small pane. The other looks are live pictures of the pane itself, and the devices stay where they belong when you switch. Limits are numbers on a ruler. The Gallery has every look there is. Settings are in words, there is no JSON. All windows of edit mode have one frame and one set of buttons, boxes and menus. `src/edit/panel/`, contract in `docs/design/editor.md` section 7. |
| **16.1** | **A dashboard of your house in two presses.** An empty tab asks how you want to start and shows three ways as live pictures. Build from my home reads floors, rooms and devices from Home Assistant and makes a page for the whole house, a tab per floor and a section per room, and you see and change all of it before it is made. Templates come with your devices in them and say what they did not find. The Showcase can be filled in one press. Replace devices has the best device beside each one that is missing. `src/edit/start/`, contract in `docs/design/editor.md` section 6. |
| **16** | **A canvas you can take hold of.** Edit mode no longer moves the page: a tinted bar with Done in the place of Edit, and a dock at the bottom. Panes are dragged, swapped, resized and put into new rows with a label that says what will happen, sections go along with their header, and every bit of it also works by a press, with the keyboard and with a finger. Phones get a list with an order of their own. Several panes at once, copy and paste, a snapshot before every edit. `src/edit/canvas/`, contract in `docs/design/editor.md`. |
| **15.1** | **The data a real install keeps to itself.** Five panes were full in the demo and thin at home, because Home Assistant does not put their data in a state. Now Realm asks for it: the forecast and the next 24 hours, four weeks of a calendar, the tasks of a to-do list, notifications and what the doors and detectors did, and months of history from the long-term statistics (bars, calendar map, 30 day trends, days left of a tank). One question for all panes that want the same, nothing empties when the connection drops, and nothing is said that is taken back a moment later. The bars and the map are about today, beside what is usual by now, also for a meter that never starts over or is offline every night. The feed knows whether an alarm is over. Everything asked for in the same moment is one request: in a test house a page with ten long trends waited 0.4 s where it had been 14 to 20. Contract: `docs/design/live-data.md`. |
| **15** | **Panes that know their size.** Every pane is measured and gets a class (S, M, T, W, L, XL), and all 60 tiles are built from the same slots: a hero, one line that adds something true, one block that grows, figures, controls at the bottom edge. Bigger panes show more, smaller ones drop whole parts, nothing is squeezed. Shared controls (lamp, button, segmented, slider, stepper, switch) with one timeline from request to report. Status color only for what is wrong. Real history everywhere: since when, high and low, days left, the week of a door. Templates re-cut to the sizes the panes deserve, the Components page grouped and at dashboard sizes. Design references: `docs/design/visual-language.md` and `docs/design/pane-evaluation.md`; how to build a tile is in `CLAUDE.md`. |
| **14.6** | **Homestead Ops template polish + template purpose docs**. `homesteadOpsLayout` rewritten to five aligned sections (OPERATIONS / POWER & WATER / LAND & ANIMALS / TRENDS / SYSTEMS), 21 tiles + 5 headers. WeatherRadar dropped from above-the-fold (placeholder dominated without a real iframe URL — users can add it back from the palette). OPERATIONS now leads with Weather + a `WeeklyDigest` SAMPLE brief + a stacked Wind/Humidity column. POWER & WATER replaces the lonely EnergyFlow with a stacked alarm pair (sump high water + water leak). LAND & ANIMALS pairs Irrigation + Beehive with a stacked Mailbox + TrashSchedule column so neither tile floats alone. SYSTEMS section added (Network/SpeedTest/NAS/Homelab at h=8, matching Showcase). New WIKI section 3 sub-block explaining what each template is for: Welcome / Smart Home Starter / Homestead Ops / Showcase / Components page. |
| **14.5** | **Template polish pass**. `smartHomeStarterLayout` rewritten with explicit x/y/w/h to match Showcase's quality bar: five aligned sections (HOME / CLIMATE / SECURITY / CONTROLS / SYSTEMS), no ragged rows from `pack()`, no orphan tiles. Right columns stack two compact tiles where a single tall tile would have left dead space (HOME: SunMoon h=7 + Clock h=4; CLIMATE: UPS Bar h=6 + Outdoor Value h=6; SECURITY: Smoke h=5 + Water h=6). `homesteadOpsLayout` got the same treatment over four sections (OPERATIONS / POWER & WATER / LAND & ANIMALS / TRENDS). Showcase untouched. Comment on the H/T/buildItem helpers updated to reflect that all three curated layouts use them. |
| **14.4** | **Stabilization / docs / QA pass**. Playwright smoke suite covers app shell, fresh-install tabs, Components route, edit-mode entry (pencil + `E`), the grouped banner clusters, and Palette/Templates/Snapshots/Remap/Build-From-HA modals. `tests/smoke.spec.ts` + `playwright.config.ts` with a dedicated dev-server port (4173) so it doesn't collide with interactive `npm run dev` on 5173. CI gained an `e2e` job. Edit-mode banner regrouped into ADD / CONFIGURE / BACKUP / DANGER / DONE clusters so ten actions read calmly; mobile wraps cleanly. Public-demo defaults genericized: `WeatherRadarTile` ships with empty `iframeUrl` and a non-Casco description; `WeeklyDigestTile` default URL is empty and the SAMPLE digest text is generic-flavored. Docs caught up: README current-state line, WIKI tile-count + open-questions cleanup, CLAUDE.md round-13→round-14 callouts, MockHass.ts stale phase-6 TODO removed. New WIKI sections 10.8 (Repo Health / QA), 10.9 (Visual QA Checklist), 10.10 (Dependency upgrade triage). |
| **14.3** | **Showcase visual QA pass**. Comfort section: dropped LightFan (two buttons swimming in h=13) and swapped in HVACScheduleTile, whose 24-hour timeline now flex-fills its body instead of staying at a fixed 70px. Security right column: cameras widened to w=5 each, garage ButtonTile dropped to h=4 + BlindsTile stacked at h=7 so neither tile is a single control in a 258px box. Systems row: h=6→8 so NAS donut and Homelab per-host bars stop cramping. Household + Homestead bands: h=11→10 to remove looseness from Vehicle, Beehive, Generator. CameraTile viewport now uses `flex:1 + max-height:100% + min-height:0` so the 16:9 aspect ratio defers to the tile height when needed (no bottom clip at w=5). |
| **14.2** | **Showcase clipping fixes**: `.tile__body` now allows flex/SVG children to shrink (`min-height:0; overflow:hidden`). ClockTile time text scales via `clamp()` + container queries instead of overflowing at small h. EnergyFlowTile + SankeyTile SVGs use `preserveAspectRatio="xMidYMid meet"` and fill 100% of available height. Tank/Gauge/Donut SVGs become `height:100%` with max-size caps. Showcase layout heights bumped per the sizing band rules (WeatherTile 9→11, EnergyFlow/Sankey 10→12, Climate 10→13, Camera 9→11, etc.). CameraTile gains a `placeholderLabel` prop that renders a designed test-pattern with a DEMO badge instead of NO SIGNAL. WeeklyDigestTile gains a `demo: true` prop that renders a styled SAMPLE digest without fetching (no console noise). Registry defaults updated for Tank/Gauge/Donut/Camera/Climate/AirPurifier/Vehicle/Laundry so new instances aren't created too short. Sizing rules documented in WIKI section 10.7. |
| **14.1** | **Showcase tab redesign**: replaced the "tile dump" Demo tab with a curated, sectioned Showcase. Eight named sections (Environment, House Status, Energy, Comfort, Security, Systems, Household, Homestead), ~25 tiles total, explicit x/y/w/h so heights cluster per section and there are no blank vertical gaps. Renamed the default tab from "Demo" to "Showcase" (fresh installs only — existing users keep their tab name). `sampleLayouts.ts` now has a top-of-file comment laying out the three distinct roles: Welcome (first-run instructions), Showcase (curated dashboard), `/components` page (exhaustive catalog). |
| **14** | **Fork-and-customize pivot**: edit-mode **REMAP** modal scans active-tab tile props for demo entity IDs and bulk-swaps to user-picked LIVE entities (`src/edit/RemapEntitiesModal.tsx` + `entityRemap.ts`). **BUILD FROM HA** offers a preview-before-add starter tab from live entities by domain. **SNAPSHOTS** modal manages named localStorage rollbacks alongside file EXPORT/IMPORT. **Service-call toasts** centralize feedback through a `HassStore.subscribeServiceEvents` emitter and a shadow-root `ToastHost`. **Per-tile error boundaries** prevent one bad tile from blanking the dashboard. **Standardized missing-entity states** (`UNMAPPED` vs `UNAVAILABLE` vs `NO ENTITY`). **Per-breakpoint layout types** + migration (UI for editing per breakpoint still pending). **Confirm before action** for ButtonTile + VehicleTile remote start, via a SCADA-styled `ConfirmModal`. **EntityPicker** gains domain + LIVE/DEMO chips. **Composite tile modals** for ClimateThermostat, Laundry, Vehicle, Sankey, Homelab. **Deep-dive routes** `/entity/:entityId` and `/room/:roomId` scaffolded. |
| **13.1** | **Modal regression fix**: hardened the modal portal by creating the shadow-root modal layer directly in `main.tsx`, and fixed `useHistory()` so async live-history loading does not churn modal renders. |
| **13** | **Live history + layout snapshots**: `HassStore` now supports async live history separately from generated demo history. `main.tsx` installs a live history provider using HA's `history/period` API when `hass.callApi` exists. Detail charts for live numeric entities can show real recent history. Edit mode now has EXPORT / IMPORT JSON buttons for full dashboard snapshots, with import validation and version normalization. |
| **12** | **Stabilization / forkability pass**: removed duplicate `EntityDetailModal` component and stale `@dnd-kit` dependencies, tightened modal stacking with a dedicated shadow-root modal layer, labeled EntityPicker rows as LIVE/DEMO and made them easier to read, preserved demo-only service behavior while live HA is connected, genericized demo person entities, added detail modals for Calendar/Appliance/MultiMetric/AreaList, and synced docs to the round-11 live HA state. |
| **11** | **Live HA entities**: `main.tsx` now consumes the `hass` property HA passes to the panel. `HassStore.syncFromLive()` overlays real entities on top of the mock store (live wins on entity-id collision; mock fills gaps). Service calls proxy to the live `hass.callService()` for live entities. Mock store remains for dev and demo-only tiles. **Modal portal**: all modals (`TileModal`, `Palette`, `SampleBrowser`, `AlarmsConfig`) render via `createPortal` into a sibling `<div id="realm-modal-root">` at shadow-root level so RGL's grid-item transforms can't trap them. **RGL `preventCollision: true`** on the noCompactor so dragging onto an occupied cell snaps back instead of cascading other tiles down. **Duplicate-tile button** moved to a right-side action cluster next to delete (was floating awkwardly between drag handle and X). **Entity picker font** enlarged + switched to sans-serif. **Detail modals** added on Network/Alarm/Heatmap/SpeedTest/NAS. |
| **10** | **EntityDetailModal wired** on Tank/Gauge/Donut/Bar/Value/Sparkline/HistoryBars (click outside edit mode → modal with 60-pt history plot + attributes table). **Custom detail modals** for WeatherTile (extended forecast + full conditions) and CameraTile (full-image viewport + metadata). **Sample dashboard library** (Welcome, Smart Home Starter, Homestead Ops, Showcase) browsable via TEMPLATES button in edit banner; each loads as a new tab. **First-run Welcome** layout — pure HeaderTiles, zero entity dependencies, so a fresh install looks intentional. **Inline tab rename** replaces `window.prompt`. **EntityPicker** inside AlarmsConfig replaces `window.prompt`. **Keyboard shortcuts**: `E` toggle edit, `/` open palette (autofocuses search), `Esc` deselect. LAYOUT_VERSION 5 (v4 migrates forward cleanly). |
| **9** | Multi-tab system (per-tab layout + alarm config), alarm chips strip, duplicate tile, Inspector + Palette readability pass with text search, Blinds/Curtain position sliders, Thermostat `showX` checkboxes, Laundry `washerExtras`/`dryerExtras`, HeaderTile, switched to `noCompactor` (iOS-style fixed positions, gaps allowed). LAYOUT_VERSION 4. |
| **8** | Migrated Overview from @dnd-kit/sortable + custom-drag to **react-grid-layout v2**. Explicit `(x, y, w, h)` coordinates per tile. RGL handles drag (via `dragConfig.handle`) and resize (via `resizeConfig`). EditableTile.tsx deprecated; rendering inlined in `Overview.tsx`. LAYOUT_VERSION 3. |
| **7** | Drag-to-resize handle (bottom-right corner). Base row height dropped to 20px with per-tile `defaultRowSpan`. Inspector HEIGHT preset buttons (XS/SM/MD/LG/XL). Simplified `LightFanTile` to two on/off buttons. New `BlindsTile`. **PlotTile rewritten with ECharts** (interactive hover crosshair + value tooltip). New `WeeklyDigestTile` (fetches homestead-hq at `homestead-hq.local:3000`, needs CORS). `WeatherRadarTile` ships with an empty `iframeUrl` (user sets in inspector). LAYOUT_VERSION 2. |
| **6** | 14 new tiles (Climate/AirPurifier/LightFan/Curtain/NAS/SpeedTest/Starlink/UDM/Vehicle/Laundry/Sankey/Countdown/WeatherRadar/Appliance/Homelab). CameraTile auto-reads `entity.attributes.entity_picture` with configurable refresh. Drag pixel rounding, weather alignment + overflow fix, HA theme MDC vars for inputs. `TileModal` + `EntityDetailModal` infrastructure shipped (per-tile wiring still pending). |
| **5** | 20 new tiles (Calendar/Todo/Person/PresenceList/SceneButton/NotificationFeed/WindCompass/SunMoon/Heatmap/Network/ServerStats/Vacuum/Beehive/Irrigation/TrashSchedule/Generator/Mailbox/Timer/HVACSchedule/HistoryBars). Components demo page covers everything. |

## 9.4 Feedback follow-ups (round 6)

Items from this round's feedback:
- ✅ **Vertical alignment / messy grid** — overview grid now uses `grid-auto-rows: var(--row-height)` (110/120/130px at mobile/tablet/desktop). Each tile has a `defaultRowSpan` in its registry entry (1 for compact, 2 default, 3 for taller charts/lists). Inspector adds **HEIGHT** preset buttons (1-5 rows) so you can tune any individual tile.
- ✅ **LightFanTile simplified** — now two big on/off buttons (light + fan). Slider + speed picker removed; use `SliderTile` + dedicated fan tile if you want finer control.
- ✅ **BlindsTile** — new tile, animated blinds descend from the top of the window and scale via SVG matrix transform with CSS transition. Replaces `CurtainTile` in the default layout (CurtainTile is still in the palette for actual curtains).
- ✅ **ECharts PlotTile** — `PlotTile` now uses ECharts with interactive crosshair tooltip on hover. Bundle grew from ~175KB → ~385KB gzipped (echarts is the bulk). SVG renderer; works inside Shadow DOM.
- ✅ **WeeklyDigestTile** — new tile, fetches from `http://homestead-hq.local:3000/api/digest/weekly` by default. Accepts JSON (`content`/`text`/`body` field) or plain text. Refreshes every 60 min by default. **Note: homestead-hq must allow CORS** from the HA origin (`http://homeassistant.local:8123`) — add `Access-Control-Allow-Origin: *` or specific origin to its responses. Override `url` in the inspector if your endpoint path differs.
- ✅ **WeatherRadarTile iframe slot** — ships with empty `iframeUrl` (placeholder visible). Set your own embed URL (windy.com / rainviewer / NOAA) via the inspector.
- ✅ **Drag/drop improvements** — fractional transforms now rounded to integer pixels; transform transition removed from `.tile`; hover effects suppressed in edit mode.
- ✅ **CameraTile real feeds** — auto-reads `entity.attributes.entity_picture` when `snapshotUrl` is empty, with configurable `refreshSeconds` polling.
- 🟡 **Modal popups on individual tiles** — `EntityDetailModal` + `TileModal` pattern shipped (`src/components/EntityDetailModal.tsx`). **Wiring onto each tile is incremental work** — pattern per tile: `useState` + add `onClick` to `BaseTile` + conditional `<EntityDetailModal entityId=... title=... onClose=... />`. Wire incrementally as bandwidth allows.

## 9.5 Feedback follow-ups (round 5)

Items addressed this round:
- ✅ Readability — bumped `--type-label`/`--type-label-sm` sizes and lightened the faint slate scale.
- ✅ Weather tile alignment — hero now `justify-content: center`, forecast cells stack vertically and use `minmax(0, 1fr)` so they don't overflow narrow tiles.
- ✅ Drag/drop scaling/blur — transform values rounded to integer pixels; transform transition removed from `.tile`; hover effects disabled on tiles during edit mode.
- ✅ Real camera feeds — CameraTile now auto-reads `entity.attributes.entity_picture` when `snapshotUrl` is empty, with a configurable `refreshSeconds` polling loop.
- ✅ Detailed thermostat — `ClimateThermostatTile` shipped (use alongside or instead of `SetpointTile`).
- ✅ Curtain / animated cover — `CurtainTile`.
- ✅ Air purifier — `AirPurifierTile`.
- ✅ Light + fan combo — `LightFanTile`.
- ✅ Countdown — `CountdownTile` with repeat options.
- ✅ Vehicle — `VehicleTile`.
- ✅ Laundry with animations — `LaundryTile` (spinning drums via CSS).
- ✅ Power Sankey — `SankeyTile`.
- ✅ NAS / Starlink / UDM / SpeedTest — all four shipped.
- ✅ Weather radar — `WeatherRadarTile` (iframe slot + placeholder).
- ✅ Samsung appliances — `ApplianceTile` (generic; wires to any appliance entity).
- ✅ Homelab — `HomelabTile`.
- ✅ Ideal default Overview layout — `src/edit/defaultLayouts.ts` curates a thoughtful starting arrangement; user customizes from there.
- ✅ Components demo coverage — every tile (now 57) has a section on `/components`.
- 🟡 Modal popups on most tiles — `TileModal` infrastructure ships but wiring `onClick → modal` per-tile is the next pass (see section 10).
- 🟡 Interactive chart hover — deferred (see section 9).
- 🟡 homestead-hq digest — needs API endpoint + auth details before building.
- 🟡 Google Calendar — already works via the generic `CalendarTile` pointed at any `calendar.*` HA entity.

## 10. Open Questions / TODOs

Track decisions we've deferred and known issues.

- **Long history:** date-range controls. And the window of a bar pane or a calendar map, which shows the last day of the sensor and not the days of the pane.
- **scada-panel sunset:** When Realm has feature parity, retire `scada-panel`. Remove `panel_custom` entry, delete `/config/www/scada-panel/`, remove `scada_dark.yaml` (or keep as a personal backup).
- **PlotTile zoom/pan:** Currently no interactive zoom. Worth adding via uPlot once we have real history data.
- **The order of the tabs** cannot be changed in the editor. Build from my home makes one per floor, and people will want their own order. The comparison of two versions knows about it already.
- **Edit mode on a slow tablet:** opening it, or another tab, with fifty panes takes 0.4 s to the next picture on a machine four times slower. Most of that is the browser working out the styles and the layout of the page.
- **Edit mode on real devices:** touch was only tried with the emulated one of Chromium. The back button of a phone does not close the panel, because the address belongs to Home Assistant.
- **CameraTile real wiring:** Pass `entity.attributes.entity_picture` as `snapshotUrl` once real cameras are connected. May need to proxy through HA for auth.
- **Energy flow accuracy:** Mock assumes home = grid + solar + battery. Real flow needs proper sign conventions for selling-back-to-grid and battery discharge.
- **Layout schema migration:** v4 → v5 was a no-op rename (round 10) because the shape was identical. Future schema changes should ship a real migration rather than dropping local state.
- **Theme switching from inside Realm:** Currently the user switches in HA Profile. Could expose a quick toggle from Realm itself. Plan in section 10.6.
- **More tiles still want custom detail modals:** MultiMetric and AreaList are candidates next. SankeyTile, LaundryTile, ClimateThermostatTile, VehicleTile, HomelabTile shipped in round 14.

---

## 10.5 Layouts of narrow screens

Only the 12-column layout is saved; narrower ones are worked out from it (section 4, Responsive grid). What somebody orders on a phone or a small tablet is kept beside it in `LayoutItem.layouts.sm` and `.xs`. It is an order and not a layout: after every edit on a larger screen the places are worked out again and the order stays (`src/layout/phoneOrder.ts`).

## 10.6 Theme & density controls — planning (round 14 placeholder)

Adding density/theme support is a tokens-layer change first, components-layer change second. Outline:

- `:root` (or `.realm-density-comfortable`/`-compact`/`-large` on the shadow root container) toggles spacing/font-size tokens. `tokens.css` already centralizes these, so a single class flip rescales the whole UI.
- Accent color is one CSS variable away (`--accent`, currently SCADA cyan). Surfacing it as a user choice means writing the value to localStorage and applying it to `realm-root` via inline style.
- Chart palette: ECharts and the hand-rolled SVG bars both read from a small set of `--status-*` vars and per-tile color tokens. Centralize before exposing.
- Reduced motion: `prefers-reduced-motion` is respected (the block at the end of `components.css` stops the looping animations and keeps a still cue for each). A manual toggle on top is still to do.

Default stays dense SCADA. Large mode is for tablet/wall-panel deployments. Reduced motion should quiet animations without removing state cues (alarm pulses, charging dot, drum spin).

## 10.7 Tile sizing rules (round 15)

A cell is 3 columns by 4 rows. A tile gets a class from its size on screen, not from its saved width and height, and shows what that class has room for.

| Class | Grid | Pixels at 1440 | What it holds |
|-------|------|----------------|---------------|
| S | 3x4 | 336 x 104 | A number or a word, one line, a small trend or one row of controls. |
| M | 3x8 | 336 x 216 | The same with its chart, rows or graphic. The default for most tiles. |
| T | 3x12 | 336 x 328 | More rows, or a chart and figures. |
| W | 6x4 | 680 x 104 | The hero at the left, the chart or cells beside it. |
| L | 6x8 | 680 x 216 | Hero and figures at the left, the chart or the list at the right. |
| XL | 6x12 | 680 x 328 | Diagrams, pictures, long lists. |
| HEADER | 12x2 | 1368 x 48 | A section title. |

- Any other size works too: a pane of 6 or 7 rows is drawn as an M that leaves something out. Nothing may be cut off or overprinted at any size; `tests/panes.spec.ts` checks every tile at 26 sizes.
- Give a pane the smallest class its content fills. Two S panes stacked are exactly one M.
- Templates follow the band rules in `docs/design/pane-evaluation.md` section 5.2, and `src/edit/sampleLayouts.test.ts` checks them.

## 10.8 Repo health / QA

Three layers, run in this order before any deploy:

1. **Type check + build.** `npm run build` runs `tsc --noEmit` then Vite library build. Must pass before deploy. The CI workflow at `.github/workflows/build.yml` runs the same on every push and PR.
2. **Playwright tests.** `npm run test:e2e` spins up the Vite dev server and runs everything in `tests/` against the mock store: the app shell, edit mode (`smoke`, `layout`, `start`, `canvas`, `panel`, and `editor` for whole paths), what panes say (`format`, `history`, `pane`), the controls (`controls`), and every tile at every size (`panes`, with its list of panes in `tests/panes/`). `PANE_GROUP=charts npx playwright test panes.spec` runs one group (charts, environment, controls, lists, systems), and `E2E_BASE_URL=http://localhost:5173` uses a dev server that is already running. Each test clears `localStorage` before navigating so fresh-install defaults always apply. Run headed (`npm run test:e2e:headed`) when chasing a flaky selector.
3. **Manual visual QA pass.** See section 10.9 — short checklist for what to eyeball before tagging a release.

A deploy is considered successful when (a) build is clean, (b) Playwright passes, (c) the bundle copies to the HA share, and (d) a hard refresh shows the new version banner / tab layout. Bumping `package.json` version on every behavior-changing commit makes step (d) verifiable.

## 10.9 Visual QA checklist

Lightweight manual sanity check. Targeted at "is anything visibly broken before I push?" — not a regression suite. Run after each visible UX change.

**Resolutions to spot-check:**
- [ ] 1440 desktop — Showcase reads as intentional, no overflow at any section, no horizontal scrollbar.
- [ ] 2560 desktop — tiles scale up cleanly, large tiles (Weather, Camera, Sankey, EnergyFlow) don't develop dead space.
- [ ] Tablet (~1024px) — RGL crosses the 12→8 col breakpoint, sections still align.
- [ ] Phone (~480px): 6→4 col breakpoint, no clipping in windows; in edit mode the settings come from below with the pane above them.

**View-mode interaction:**
- [ ] Click an info tile (Tank/Gauge/Value/Weather/Camera) in Showcase — detail modal opens above the page, Esc closes it, no shadow-DOM clipping.
- [ ] Switch tabs: Home and Showcase both render, no flash of unmapped tiles.
- [ ] Trigger a service call (toggle a ToggleTile, scene button) — toast appears bottom-right, auto-dismisses.

**Edit mode:**
- [ ] Press `E` (or Edit): the bar is tinted, the dock is at the bottom, and no pane has moved.
- [ ] Add pane opens the panel beside the page, `?` and everything behind More a window over it, and the focus comes back from each.
- [ ] Drag a sensor, a device and a room out of the panel: the chip says what each becomes. Also onto a pane (Use here) and over a small gap (Small).
- [ ] Switch the look of the new pane and back: it is as it was. Set a limit: the ruler and the pane agree.
- [ ] Drag a pane to a free place, onto a pane of its size (swap), onto a header (new row) and onto a bigger pane (no room).
- [ ] Resize by the corner: it snaps, and the badge says to what.
- [ ] Drag a header: its section goes along.
- [ ] On a tablet: a swipe scrolls, a rest picks up. On a phone: the list, and the order is kept after Done.

**Flows:**
- [ ] Replace devices on Showcase: every row has a good suggestion or none, another one can be found by typing, one Undo takes all of it back.
- [ ] Build from my home: the picture follows every tick, a press leaves a pane out, Create makes what the line at the bottom says. Also on a phone, and in a house without rooms.
- [ ] Snapshots: save, restore, rename and delete each work, and a restored one is really there.
- [ ] Export downloads a file, and Import takes it back without a complaint.
- [ ] Reset dashboard: asks first, then there is an empty Home tab with the three ways to start (the demo has the Showcase as well).
- [ ] Shared dashboard, on two devices with the integration: an edit on one shows on the other, each keeps its own tab, and a reload never shows the start page first.

**Catch-alls:**
- [ ] No red console errors on Overview load.
- [ ] No pane says "Cannot be shown" unless deliberately broken.
- [ ] Escape takes one step at a time: the menu, the window, the settings, the house, the selection.

## 10.10 Dependency upgrade triage

Dependabot opens PRs whenever a watched package publishes. Don't blind-merge anything that could break a build or a visual regression we can't catch from CI alone. Bucket by risk:

**Safe-ish (CI is usually enough to validate):**
- GitHub Actions updates (`actions/checkout`, `actions/setup-node`). The build workflow exercises them on the next push. Merge one at a time and watch the next green run.
- Patch and minor `@types/*` updates. Type-only; either the build passes or it doesn't.

**Moderate (run Playwright locally before merging):**
- `@vitejs/plugin-react` minor bumps.
- React 19 patch releases.
- ECharts minor updates.

**Hold until smoke tests have grown coverage (don't merge in this pass):**
- Vite **major** (e.g. 6 → 7/8). Library-mode behavior and CSS injection have shifted between majors in the past; needs a manual deploy + browser sanity pass.
- TypeScript **major** (5 → 6). Type errors that surface from a major bump can be wide-ranging; absorb separately from any feature work.
- `@vitejs/plugin-react` **major**.
- React **major** (we're already on 19; any 20 bump is its own project).

**Policy:**
- Upgrade one dependency at a time. If multiple Dependabot PRs are open, merge the safest first, push to main, watch CI, then move to the next.
- For majors: branch locally, run `npm.cmd run build && npm.cmd run test:e2e && npm.cmd run deploy:only`, hard-refresh Realm against HA, manually verify the Visual QA Checklist (10.9). Only then merge.
- Never accept a Dependabot PR that touches a major and another major at once. Split it.

## 11. Conventions

- **Tokens-first.** Any new color, type style, spacing, or radius lands in `tokens.css` before any component references it. No ad-hoc values.
- **Entity subscription.** Always use `useEntity(id)` — never read from `hass.states` directly in render. The selector hook is what keeps render scope tight.
- **Optional entities.** Pass `entityId ?? ''` to `useEntity` when an entity prop is optional. The store handles unknown IDs by returning null. Never wrap `useEntity` in `if`/`?:`.
- **Tile composition.** Every tile renders inside `<BaseTile>` which owns the chrome (label, status, pill, icon, status accent border). Tile bodies are the differentiation.
- **No `hass` in props.** Tiles receive entityIds and ask the store via the hook. Avoids prop drilling and excessive re-renders.
- **Serializable props.** Any new prop of a pane that the panel should edit must be JSON-serializable, and needs a label in words in the schema (`tileRegistry.tsx`). The `icon` exception (ReactNode in tile API, string in config) is handled by the registry's render function, follow that pattern.
- **No em dashes in copy.** Project-wide preference. Use commas, parens, or sentence breaks.
- **No `crypto.randomUUID()`** unless we're sure we're in a secure context. Use `uid()` from `hass/uid.ts`.

---

*Last touched during the autonomous build that landed the 20-tile expansion + edit mode. Subsequent sessions: append to Future Ideas freely, update Open Questions as we resolve them, and treat the rest as authoritative — change those sections only if reality has shifted.*
