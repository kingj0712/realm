# CLAUDE.md

Notes-to-future-Claude for this repo. **Read `WIKI.md` first** — it has the tile catalog, **vision & goals (section 1.5)**, recent-round changelog, open questions, and conventions. This file is the quickstart. See also: `\\homeassistant.local\config\CLAUDE.md` for broader HA context.

**Vision (one-line):** Realm should be the easiest HA dashboard to customize and the most fun to use. Today's biggest priority is the _fork-and-customize_ pivot — making Realm useful out of the box for anyone, not just the author. Pull from WIKI section 1.5's "Active backlog" when planning new rounds; every change should clearly serve one of the four pillars (easy nav / intuitive / customizable / fun).

## What this is

Realm is a custom React-based dashboard for a Home Assistant install. HA registers it as a `panel_custom` at sidebar slug `/realm` (icon `mdi:chess-rook`). Aesthetic: full SCADA — dense industrial HMI, neutral near-black surfaces, SCADA palette for state semantics, Barlow Semi Condensed + IBM Plex Mono typography, plus personality tiles (tank fills, animated flows, gauges, sliders). Intentionally separate from Lovelace and from the older `scada-panel` React app at `/scada`.

## How it deploys

Source lives here on the Windows dev machine. Build emits a single ES module to `dist/realm.js`. Deploy script copies that to `\\homeassistant.local\config\www\realm\realm.js`, which HA serves at `/local/realm/realm.js`, which `panel_custom:` in HA's `configuration.yaml` references.

Commands:

- `npm run dev` — Vite dev server, panel renders in a browser tab without HA. Uses the mock store.
- `npm run build` — type-check + Vite library build → `dist/realm.js` (single ES module, CSS inlined).
- `npm run deploy` — build, then copy to the HA share. Idempotent.
- `npm run deploy:only` — skip build, just copy the existing `dist/realm.js`.
- `npm run build:integration`: build, then copy the bundle into `custom_components/realm/frontend/` (git-ignored).
- `npm run deploy:integration`: the same, then copy the whole integration to the HA share. See the next section.

After the first deploy, HA needs a full restart (not just YAML reload) for `panel_custom` to register. Subsequent bundle updates only need a hard browser refresh — in devtools, tick **Disable cache** then refresh, or use an incognito tab. Plain Ctrl+Shift+R doesn't always invalidate the ES module cache for `panel_custom` modules.

## The Home Assistant integration (`custom_components/realm/`)

Stores the dashboard for every device and serves the panel, instead of `www/` plus `panel_custom:`. The contract with the panel is `docs/design/dashboard-storage.md`: change that first, then both sides.

- `storage.py`: every rule (revisions, conflicts, limits, snapshots) in `RealmStorage`, which knows nothing about Home Assistant. `HomeAssistantDisk` below it wraps `Store` and reads each save back, because `Store` logs a failed write and returns as if it worked.
- `websocket_api.py`: the five commands. Thin. Commands and the static path are registered once per run in `async_setup`, because Home Assistant cannot take them back. So `RealmStorage` lives as long as the run and only closes when the entry is unloaded.
- `brand/`: the icon Home Assistant shows for Realm (`mdi:chess-rook` in `--accent` on `--surface`). It looks for exactly these file names.
- `panel.py`: the bundle, read once per setup and sent from memory under its own hash, the sidebar entry, the YAML panel check and its repair. The panel stays registered across a reload, see `async_unload_entry`: without it every open screen is sent away.
- `strings.json` and `translations/en.json` must be the same text, and the version in `manifest.json` the one in `package.json`. A test checks both.
- A GitHub release builds and attaches `realm.zip` (`.github/workflows/release.yml`), which is what HACS installs. The tag has to be the version.

Three kinds of tests, and what each is for:

- `tests_integration/` (pytest): the Python side alone. See below.
- `tests/` (`npm run test:e2e`): the panel, with a pretend Home Assistant where it needs one (`tests/fakeHa.ts`). Runs everywhere, in CI too.
- `tests_ha/` (`npm run test:ha`): both halves in a real Home Assistant in Docker, with a real frontend around the panel. Run it after touching `src/state/sync/`, `src/main.tsx`, the top bar, `custom_components/` or anything that depends on how Home Assistant behaves. The first run found five bugs that everything else was green on: they were all about being a guest in Home Assistant's page (`E`, the menu on a phone, the notch, the address, a reload that sent every screen away). Raise `IMAGE` in `tests_ha/config.ts` when there is a new Home Assistant. Both suites use the same page object, `tests/realmScreen.ts`. When something is only wrong in the real one, repeat it in `tests/inside-ha.spec.ts`.

The Python tests need Linux, so on Windows run them in Docker. From PowerShell, in the repo:

```powershell
docker run --rm --name realm-pytest -v "${PWD}:/repo:ro" -v realm-pip-cache:/root/.cache/pip -w /repo python:3.14-slim sh -c "pip install -q --root-user-action=ignore -r tests_integration/requirements.txt && ruff check --no-cache custom_components tests_integration && ruff format --no-cache --check custom_components tests_integration && python -B -m pytest -p no:cacheprovider"
```

The same with `requirements-oldest.txt` (and without the two `ruff` commands) runs them on the oldest Home Assistant that `hacs.json` promises. CI runs both, plus hassfest.

## Architecture (current state, v0.14.4 / phase 14)

- **Entry point:** `src/main.tsx` defines the `<realm-panel>` custom element. Attaches a Shadow DOM, injects tokens.css + components.css + pane.css + react-grid-layout.css + react-resizable.css (all `?inline`-imported), and renders React inside. Also loads Google Fonts (Barlow Semi Condensed + IBM Plex Mono) via a `<link>` injected into document head once. When Home Assistant assigns the `hass` property, live states overlay the demo pool.
- **App tree:** `App.tsx` to `HassProvider` to `HashRouter` to `Shell` to `Overview` or `ComponentsDemo`. Dashboard state is not in React context; it lives in the zustand store in `src/state/` (see below).
- **Layout system:** Each Overview tab uses **react-grid-layout v2** for fixed-position drag/resize. Tiles have explicit `(x, y, w, h)` coordinates. `compactor: noCompactor` so gaps are preserved. Row height is **20px**. **Cell grid:** templates and registry defaults are written in size classes (`SIZE` in `src/edit/types.ts`): a cell is 3 columns x 4 rows, pane heights are 4/8/12 rows (104/216/328px), widths 3/6/12, section headers 12x2, and a section is 1 to 3 full-width bands with no holes (enforced by `src/edit/sampleLayouts.test.ts`). Design references: `docs/design/pane-evaluation.md` (rules R1 to R22, change list C1 to C34) and `docs/design/visual-language.md`. In edit mode the whole tile drags (its action buttons and the bottom-right resize handle excluded), and positions are committed only on drop, see `src/layout/DashboardGrid.tsx`. The 12-column layout is the only one saved; narrower screens are reflowed from it at render time (`src/layout/grid.ts`: lg 1024+ is 12 cols, md 900+ is 8, sm 480+ is 6, xs is 4; container widths) and never written back. Every pane body starts right under its header and spare height collects at the bottom; only the ring, the compass and the sun arc center. List panes drop rows that do not fit.
- **Pane size:** every tile sits in a `<Pane>` (`src/layout/PaneContext.tsx`): the grid, the Components page and the entity detail modal (a tile outside one is laid out as M). One shared ResizeObserver measures them (`observeSize.ts`), `paneSizeFor()` (`paneSize.ts`, pure) turns px into a class (S, M, T, W, L, XL, plus height short/regular/tall and width narrow/regular/wide), and the wrapper carries it as `data-pane`, `data-pane-h`, `data-pane-w` for CSS. In a tile: `usePaneSize()` for the class, `usePaneValue((box) => ...)` for a px question. Both re-render only when the answer changes. A pane can be dragged to any number of rows, so there are 160 and 188px panes between S (104) and M (216): the height arithmetic is in `src/components/pane/fit.ts`, and what does not fit is left out, never squeezed (a trend under 28px, the numbers of a range strip, a third row of figures). The grid computes the first size itself, so nothing is drawn at a guess. How it looks goes in CSS off the attributes, what is shown goes through the hooks. Never read the saved `w`/`h`: it is not the size on screen.
- **Pane primitives:** `src/components/pane/` (import from its `index.ts`) + `src/styles/pane.css`. `BaseTile` takes slots: `primary`, `context`, `flex`, `attrs`, `micro`, `graphic`, `visual`, `footer`, and in the header `word`, `meta`, `tag`, `advisory`, `quality`. It decides which slots a size shows; CSS grid areas place them. See "Migrating a tile to slots" below.
- **Dashboard store:** `src/state/` holds the saved document (`tabs[]` + `activeTabId`) inside an undo/redo history, plus snapshots and editor UI state (edit mode, selection). `dashboardStore.ts` has every action; `model.ts` has the document shape, migration, validation and repair (pure, unit-tested); `history.ts` is the undo stack (rapid edits to one field fold into one step); `storage.ts` is the persistence interface. Components read it with narrow selectors (`useDashboard(s => ...)`, `useActiveTab()`, `useDashboardActions()`); event handlers read `getDashboardStore().getState()`. The store knows nothing about tile types: callers build a `NewTileSpec` via `edit/tileCommands.ts`.
- **Where the dashboard is saved:** in Home Assistant when the Realm integration is set up there, shared by every device; otherwise in this browser. The contract is `docs/design/dashboard-storage.md`, **read it before touching `src/state/sync/`**. `engine.ts` is the pure sync engine: it keeps a few facts (`known`, `current`, `theirs`, ...), every event changes some and calls `settle()`, and the phase is derived, so add a fact rather than a state. `content.ts` decides whether two documents are the same (the open tab does not count, it belongs to the device), `deviceCache.ts` is the `realm:ha:*` part of localStorage, `hassLink.ts` the adapter for `hass.connection` and `hass.callWS`, `dashboardSync.ts` the glue: the store still only knows `DashboardStorage`, and `storage` there routes each write to the browser or to the engine. React reads it with `useSyncState(s => ...)` and `useCanEdit()`. All wording is in `src/edit/storageCopy.ts`.
  - The slim bar (`StorageBar`) has three places: hanging from the toolbar while editing, over the bottom of the page otherwise, and in the flow only for the offer to move this browser's dashboard. Anything that can turn up while somebody is looking may not move the panes.
  - The toolbar's status line is about 245px and cuts off the end. New words go through `saveStatus`, where the test in `tests/storage.spec.ts` that measures all of them at every width finds them.
  - The store may not be created before it is known where to load from. `DashboardGate` holds an empty frame until then, so nothing outside it may call `useDashboard` or `getDashboardStore`.
  - Edit controls ask `useIsEditing()` (edit mode and the right to edit), not the bare `isEditing` flag.
  - Changed a template or default props? `defaults.test.ts` fails and prints the line to add to `SHIPPED_DEFAULTS`. Keep the old lines.
  - Tests: `engine.test.ts` plays out races by hand, `dashboardSync.test.ts` runs whole devices in random order, `tests/storage.spec.ts` drives two browsers. All use the server in `tests/fakeRealmServer.ts`: keep it as strict as the real one.
- **Tab system:** each tab has its own `items` array and optional `alarmEntities` list. Without the integration, state persists to `localStorage` under `realm:layout:overview` (an unreadable saved document is copied to `realm:layout:overview:unreadable:<ts>` before the default replaces it). With it, that key is what this browser had before the move and is never written again. Switching tabs is navigation, not an undo step. **LAYOUT_VERSION = 5** as of round 10 — v4 layouts forward-migrate cleanly (same shape, version rename); v3 wraps into one tab. Fresh installs ship with **two tabs**: Welcome (active) + **Showcase** (renamed from "Demo" in round 14.1). The Welcome tab is zero-entity first-run guidance; the Showcase tab is a curated polished dashboard example with named sections, attention first (House Status, Environment, Household, Comfort, Energy, Homestead, Systems). The exhaustive tile catalog lives on the `/components` page, NOT in either default tab.
- **Live/demo store:** `src/hass/MockHass.ts` seeds ~100 demo entities + a service handler that mutates demo state on calls. `HassStore.syncFromLive()` overlays HA's live `hass.states` on top of that pool, with live winning on entity-id collisions. Service calls route to HA when the target entity is live, and to the mock handler when the target is demo-only. Live history uses HA's `history/period` API when `hass.callApi` is available; demo entities keep generated history.
- **History:** one raw (time, state) series per entity in `src/hass/HistoryCache.ts`, resampled into time buckets on read (`historySeries.ts`). Reads never fetch; subscribing (which the hooks do) starts one shared load once everything mounting together has subscribed, so the widest window wins; state changes append, and live series top up every 10 minutes. Hooks: `useHistory(entityId, points, windowMs)` (values), `useHistoryPoints` (`{ t, v }`), `useStateHistory` (on/off and zone segments), `useHistorySummary(entityId, 'today' | ms)` (real high, low, average, first reading, and how much of the time is known; the points are bucket averages, so never take a high from them). Window defaults to 24h. Live requests are built in `liveHistory.ts`; note `hass.callApi` sends its third argument as a body, so GET filters must go in the query string.
- **Formatting:** the shared helpers for numbers, times and state words live in `src/format/`; new code uses them and does not format by hand. `value.ts` decides decimals (`decimalsFor`: HA display precision, then device class and unit, then a magnitude rule that is fixed per entity) and writes numbers in the HA number format; `time.ts` has the clock format (`formatClock`, from `hass.locale.time_format`), relative ages, and `parseHaDate` for date-only strings; `stateText.ts` turns states into words by domain and device class (`stateText(entity)` returns `{ text, status }`; `stateText(domain, state)` returns the word alone, for a bare enum with no entity behind it such as a forecast condition or one hvac mode in a list); `color.ts` converts between `hs_color` and `rgb_color` for lights; `rate.ts` converts between data rate units (print the unit the sensor reports, never an assumed Mbps). Tiles get the locale, the entity registry and HA's formatter from `useHassEnv()` and pass them in. Strings are authored in natural case; uppercase is CSS. Value, Status, Alarm, Tank, Gauge, Network, Clock and SpeedTest are fully on these so far. Weather and the thermostat use `stateText` for their words, Calendar, Countdown and TrashSchedule use `parseHaDate`, Appliance uses `isZeroDuration`, ColorPicker uses `color.ts`. Everything else in those tiles, and every other tile, still formats by hand.
- **Missing states:** a pane with nothing to show renders `<MissingTile>` (or `<MissingState>` for just the body). Seven kinds, worded in `src/format/missing.ts`: no-entity, not-found, offline, no-data, empty-collection, needs-setup, demo. `useEntityDisplay(entityId)` returns the first four as `missing`; check it before any on/off or threshold mapping.
- **Subscription model:** `useEntity(id)` is a `useSyncExternalStore` selector hook. Per-entity subscription means only the components watching THIS entity re-render when its state changes. Never read `hass.states` directly in render.
- **Detail modals:** Most info tiles (Tank/Gauge/Donut/Bar/Value/Sparkline/HistoryBars/Weather/Camera) now open `<EntityDetailModal>` on click outside edit mode. Default body is a 60-pt history plot + attributes table; Weather and Camera pass `children` for a custom extended view (forecast / full image). Pattern at `src/components/EntityDetailModal.tsx` — to add a modal to a new tile, copy the 3-line pattern from one of the wired tiles.
- **Inside Home Assistant's page:** HA folds its sidebar away on a phone and leaves the menu button to the panel, so the top bar has one then (`src/hass/haSidebar.ts`, fed by the `narrow` property in `main.tsx`). HA changes the address without telling the router (`useFollowAddress` in `Shell.tsx`). HA pads the panel around a notch, which `.shell` takes back (`--notch-*` in components.css). During a restart, and on some updates, HA throws the `<realm-panel>` element away and makes a new one: everything that has to survive belongs to the page (the store, `dashboardSync`), not to the element.
- **Keyboard shortcuts** (`src/edit/useEditorShortcuts.ts`): on `document`, not `window`, because HA has an `E` of its own there. `E` toggle edit mode, `/` open palette (autofocuses its search), `Esc` deselect. In edit mode: `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` or `Ctrl+Y` redo, `Delete`/`Backspace` delete the selected tile (toast offers Undo), `Ctrl/Cmd+D` duplicate, arrows move the selected tile one cell, `Shift`+arrows resize it (both refuse to push into a neighbor). Skipped whenever the user is typing in any input/textarea/contenteditable, with shadow-DOM traversal so it works under `panel_custom` too.

## Where things live

- **Tile catalog + descriptions + recent-round changelog + future ideas + open questions:** `WIKI.md` — **read first**.
- **Tile components:** `src/components/tiles/*` (~60 tile types now).
- **Mock store + entities + service handlers:** `src/hass/MockHass.ts`.
- **Edit infrastructure:** `src/edit/*`
  - `tileCommands.ts` — registry-aware commands on top of the store: `addTileOfType`, `removeTileWithUndo`, `tileDisplayName`
  - `useEditorShortcuts.ts` — Overview keyboard shortcuts
  - `EditModeBanner.tsx` — sticky edit toolbar, grouped into Add (Tile / Templates / Build From HA), Configure (Remap / Alarms), Backup (Snapshots / Export / Import), Danger (Reset), and Done
  - `tileRegistry.tsx` — tile metadata + schema + render fns
  - `TabBar.tsx` — top-of-page tabs with inline rename (round 10)
  - `AlarmChips.tsx` — pulsing-red chip strip + per-tab alarm config; AlarmsConfig uses inline `EntityPicker` (round 10)
  - `Inspector.tsx` — side-panel property editor (large, readable as of round 9)
  - `Palette.tsx` — add-tile modal with text search (round 9)
  - `EntityPicker.tsx`, `IconPicker.tsx`, `RowEditor.tsx` — Inspector subcomponents (EntityPicker now also used by AlarmsConfig)
  - `SampleBrowser.tsx` — TEMPLATES picker modal (round 10)
  - `sampleLayouts.ts` — Welcome, Smart Home Starter, Homestead Ops, Showcase (round 10, redesigned in 14.1)
  - `RemapEntitiesModal.tsx`, `entityRemap.ts` — REMAP flow (round 14)
  - `SnapshotsModal.tsx`: named snapshots (round 14)
  - `SaveStatus.tsx`, `StorageBar.tsx`, `ConflictDialog.tsx`: where the dashboard is saved, and what to do about it
  - `compareDashboards.ts`: what differs between two versions, in words (for the conflict question)
  - `replaceDashboard.ts`: Reset and Import, with the question, the snapshot and the Undo toast
  - `StarterFromLiveModal.tsx`, `starterFromLive.ts` — BUILD FROM HA flow (round 14)
  - `defaultLayouts.ts` — thin re-export of `welcomeLayout`; the real layouts live in `sampleLayouts.ts`
- **Detail modal:** `src/components/EntityDetailModal.tsx` — generic body is `PlotTile` + attributes; accepts `children` to override (used by WeatherTile + CameraTile for custom extended views).
- **Routes:** `src/pages/Overview.tsx` (config-driven, editable, RGL-backed) and `src/pages/ComponentsDemo.tsx` (static reference for every tile variant).
- **Tokens + component CSS:** `src/styles/tokens.css`, `src/styles/components.css` (chrome and the tiles that are not migrated), `src/styles/pane.css` (slots and pane primitives), all `?inline`-imported into Shadow DOM.

## Conventions

- **Tokens-first:** any new color, type style, spacing, or radius goes into `tokens.css` first; components reference via `var(--name)`. No ad-hoc hex/px values in component styles.
- **No `hass` in props.** Tiles take entity-id strings and subscribe via `useEntity` / `useHistory`. Never pass `hass` or its state through context (it mutates constantly).
- **Optional-entity hooks:** when an entity prop is optional, pass `entityId ?? ''` to `useEntity` so the hook is always called the same number of times. Never wrap `useEntity` in a conditional.
- **Serializable tile props:** any prop the Inspector should edit must be JSON-serializable. The `icon` prop is the only intentional exception — it's stored as a string mdi name and resolved to JSX by the registry render fn.
- **Tile composition:** Most tiles render inside `<BaseTile>` which owns label/status/pill/icon chrome. The exception is `HeaderTile`, which renders raw text + accent underline.
- **Status is quiet** (visual-language.md 6.2): `ok`, `info` and `idle` draw nothing on a pane, only the brightness of the state word differs. `warn` = look soon (amber tab, triangle). `alarm` = act now: water, smoke, CO, freezer, intruder (red tab, edge, tint, square, one minute of blink). Recording, running, heating, trash day and an expired countdown are activity or a notice (`info`, or `advisory`), never warn or alarm. Text never takes a status color. Instruments keep theirs.
- **Say nothing rather than something thin:** no high and low from an hour of history, no days left from an afternoon, no "0 times" or "100%" for hours the sensor was offline. Leave the slot out; do not print a dash or a zero. `dayStats`, `stateStats`, `uptimeStats` and `quietText` check this, so use them and not the raw summary or segments.
- **One window per pane:** every high, low, average and change is of the last 24 hours, the stretch the trend shows. Never "today" beside a 24 h trend, and never the same figure in two places.
- **No em dashes** in code comments (per project preference). Use commas, parens, or sentence breaks.
- **`crypto.randomUUID()` is unsafe over plain HTTP** — HA on LAN is non-secure context. Use `uid()` from `src/hass/uid.ts` (Math.random fallback).

## Migrating a tile to slots

`ValueTile` (a number), `StatusTile` (a word), `TankTile` (a graphic), `GaugeTile` (a dial) and `NetworkTile` (two numbers) are the references. Steps:

1. **Hooks first, then the missing check.** `useEntityDisplay`, `useHassEnv`, `usePaneSize`, history hooks (pass `''` when there is nothing to read), then `if (display.missing) return <MissingTile ... />`.
2. **Read the state** with `readingOf(entity, env, precision)` (`value`, `text`, `unit`, `format`, `formatLimit`; null when it is a word) or `stateText`.
3. **Status** from `evaluateThresholds` (no limits = `idle`). Pass `entityId`, so the one minute of blink belongs to the alarm. Pass `since={entity.last_changed}` too, but ONLY for an on/off entity: a number changes while it is in alarm, and every reading would start the minute again.
4. **`primary`**: `<Hero value unit>`, `<StateWord text words active lead>` after an `<Annunciator>` (looked at) or `<Lamp>` (pressed), or `<HeroParts>`. Size and fit are automatic.
5. **`context`**: one line. `<NumberContext>` picks it for a number: the strip, the 24 h high and low, or the change (`figures` says the pane lists the high and low itself, ask `useListsFigures()`). For a state word it is `useHeld(entity, segments, locale).line`, which sees through restarts; do not use `last_changed` for "how long". Otherwise `<ContextLine>` with a plain string; numbers in it brighten by themselves.
6. **`flex`**: the one block that grows: `<TrendSlot>`, `<MirrorTrend>`, `<StateHistory>`, `<ListSlot>` or the tile's own graphic. Pass it only when it has something to show (`hasTrend`; `hasStateHistory` and no `quietText`) and, if it needs more than 28px, when `useRoomFor(px)` says so.
7. **`attrs`**: `<Stats items>` with two to four `{ label, value, unit }`, the most important first. Shown at L, T, XL, and at M when there is no `flex`, as many as fit. Nothing in it may repeat the context line. **`micro`**: a small trend beside a short hero, after asking `useMicroFits`.
8. **CSS**: delete the tile's old block from components.css. New rules go in pane.css, sizes off `data-pane*`, values from tokens.
9. **Components page**: give its `<DemoGrid>` a `size`. A slotted tile has no height of its own.
10. **Look at it** at S 3x4, M 3x8, L 6x8, XL 6x12, at 3x6 and 3x7 (the heights in between), and 175px wide, and add the type to `SIX` in `tests/pane.spec.ts` (nothing cut off or overprinted at any size).

## Phases

- **Phase 1 to 13 (done):** scaffold + 60 tile types + iOS-style RGL grid + multi-tab system + alarm chips + edit-mode inspector/palette/duplicate/resize + ECharts plot + homestead-hq digest fetch + **detail modals wired on 18 tile types** + **Welcome + sample dashboard library** + **inline tab rename + EntityPicker for alarms + keyboard shortcuts** + **live HA entity overlay/service routing/history** + **layout export/import snapshots**.
- **Phase 14 (done — fork-and-customize pivot):** entity remapping helper (REMAP button), Build-from-HA starter (BUILD FROM HA button), named layout snapshots (SNAPSHOTS button), service-call toast feedback (`HassStore.subscribeServiceEvents` + `ToastHost`), per-tile error boundaries, custom modals for ClimateThermostat / Laundry / Vehicle / Sankey / Homelab, standardized missing-entity states (`UNMAPPED` vs `UNAVAILABLE`), command-safety `ConfirmModal` wired to ButtonTile and VehicleTile remote start, EntityPicker domain + LIVE/DEMO chips, per-breakpoint layout scaffold (`LayoutItem.layouts`), deep-dive routes `/entity/:entityId` and `/room/:roomId`.
- **Phase 15+ (next, in priority order):**
  1. Per-breakpoint editing UI (advanced toggle in Inspector + per-tile reset-to-canonical).
  2. Tile navigates to `/entity/:entityId` deep-dive instead of (or in addition to) opening a modal.
  3. Tab drag-reorder. `Cmd+D`/`Shift+D` duplicate-selected shortcut.
  4. Floorplans, `/realm#/floorplan/:floor` route with SVG exports from SweetHome3D + entity hotspots.
  5. Theme picker (density/accent/palette/reduced-motion) — plan in WIKI section 10.6.
  6. Tile flash on service-call success/error (round-14 toast covers the primary case; tile-level flash is the polish slice).
  7. Statistics/long-term history for live entities (today's history/period call is short-range only).

## Key flows added in Phase 14 (cheat sheet)

- **REMAP**: `src/edit/RemapEntitiesModal.tsx`, helpers in `src/edit/entityRemap.ts`. Walks active-tab tile props via `findEntityIds` + `replaceEntityIds` (structured recursion, never string-replace). Domain-restricts the per-row EntityPicker.
- **BUILD FROM HA**: `src/edit/StarterFromLiveModal.tsx`, builder in `src/edit/starterFromLive.ts`. Domain-by-domain scan, capped per domain, conservative tile-type picks. Preview-before-add (user can uncheck rows).
- **SNAPSHOTS**: `src/edit/SnapshotsModal.tsx`. Kept where the dashboard is kept: in Home Assistant, or under localStorage key `realm:layout:snapshots`. Store actions `saveSnapshot/restoreSnapshot/renameSnapshot/deleteSnapshot`; export is `serialize(snapshot.state)`. A restore is one undo step. "Only in this browser" lists what never made it to Home Assistant (`dashboardSync.browserCopies`).
- **Toasts**: `src/components/ToastHost.tsx`, store side in `HassStore.subscribeServiceEvents`. Every `callService` emits one `{ type: 'success'|'error'|'no-handler', domain, service, entityIds, source, message? }` event. App messages that aren't service calls go through `pushToast()` in `src/components/toasts.ts`, optionally with an action button (the delete Undo uses this).
- **TileErrorBoundary**: `src/components/TileErrorBoundary.tsx`. Wraps each tile render in `Overview.tsx`. Edit mode adds Edit Props / Delete actions.
- **getEntityDisplayState**: `src/hass/entityDisplayState.ts`, wrapped for tiles by the `useEntityDisplay(entityId)` hook. Use it instead of inlining `if (!entity)` blocks: `const display = useEntityDisplay(entityId); if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />`, then read `display.entity`. The older `kind`, `pill`, `text` fields are still there for Bar, which has not moved yet.
- **ConfirmModal**: `src/components/ConfirmModal.tsx`. Shadow-root-friendly replacement for `window.confirm`. Wired into ButtonTile via `confirmBeforeAction`/`confirmMessage` props; VehicleTile remote start always confirms.
- **Per-breakpoint layouts**: optional `LayoutItem.layouts?: Partial<Record<'lg'|'md'|'sm'|'xs', {x,y,w,h}>>`. `Overview` falls back to canonical x/y/w/h when a breakpoint slot is missing.
- **Deep-dive routes**: `src/pages/EntityDetail.tsx` (`/entity/:entityId`) and `src/pages/RoomDetail.tsx` (`/room/:roomId`). Tiles still open modals on click; switching modal-vs-route is a future slice.
