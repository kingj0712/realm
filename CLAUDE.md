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

After the first deploy, HA needs a full restart (not just YAML reload) for `panel_custom` to register. Subsequent bundle updates only need a hard browser refresh — in devtools, tick **Disable cache** then refresh, or use an incognito tab. Plain Ctrl+Shift+R doesn't always invalidate the ES module cache for `panel_custom` modules.

## Architecture (current state, v0.14.4 / phase 14)

- **Entry point:** `src/main.tsx` defines the `<realm-panel>` custom element. Attaches a Shadow DOM, injects tokens.css + components.css + react-grid-layout.css + react-resizable.css (all `?inline`-imported), and renders React inside. Also loads Google Fonts (Barlow Semi Condensed + IBM Plex Mono) via a `<link>` injected into document head once. When Home Assistant assigns the `hass` property, live states overlay the demo pool.
- **App tree:** `App.tsx` to `HassProvider` to `HashRouter` to `Shell` to `Overview` or `ComponentsDemo`. Dashboard state is not in React context; it lives in the zustand store in `src/state/` (see below).
- **Layout system:** Each Overview tab uses **react-grid-layout v2** for fixed-position drag/resize. Tiles have explicit `(x, y, w, h)` coordinates. `compactor: noCompactor` so gaps are preserved. Row height is **20px**. **Cell grid:** templates and registry defaults are written in size classes (`SIZE` in `src/edit/types.ts`): a cell is 3 columns x 4 rows, pane heights are 4/8/12 rows (104/216/328px), widths 3/6/12, section headers 12x2, and a section is 1 to 3 full-width bands with no holes (enforced by `src/edit/sampleLayouts.test.ts`). Design references: `docs/design/pane-evaluation.md` (rules R1 to R22, change list C1 to C34) and `docs/design/visual-language.md`. In edit mode the whole tile drags (its action buttons and the bottom-right resize handle excluded), and positions are committed only on drop, see `src/layout/DashboardGrid.tsx`. The 12-column layout is the only one saved; narrower screens are reflowed from it at render time (`src/layout/grid.ts`: lg 1024+ is 12 cols, md 900+ is 8, sm 480+ is 6, xs is 4; container widths) and never written back. Pane bodies (`.tile__body`) center content with auto margins so overflow is only ever cut at the bottom; list panes top-align and drop rows that do not fit.
- **Dashboard store:** `src/state/` holds the saved document (`tabs[]` + `activeTabId`) inside an undo/redo history, plus snapshots and editor UI state (edit mode, selection). `dashboardStore.ts` has every action; `model.ts` has the document shape, migration, validation and repair (pure, unit-tested); `history.ts` is the undo stack (rapid edits to one field fold into one step); `storage.ts` is the persistence interface (localStorage today, HA integration later). Components read it with narrow selectors (`useDashboard(s => ...)`, `useActiveTab()`, `useDashboardActions()`); event handlers read `getDashboardStore().getState()`. The store knows nothing about tile types: callers build a `NewTileSpec` via `edit/tileCommands.ts`.
- **Tab system:** each tab has its own `items` array and optional `alarmEntities` list. State persists to `localStorage` under `realm:layout:overview` (an unreadable saved document is copied to `realm:layout:overview:unreadable:<ts>` before the default replaces it). Switching tabs is navigation, not an undo step. **LAYOUT_VERSION = 5** as of round 10 — v4 layouts forward-migrate cleanly (same shape, version rename); v3 wraps into one tab. Fresh installs ship with **two tabs**: Welcome (active) + **Showcase** (renamed from "Demo" in round 14.1). The Welcome tab is zero-entity first-run guidance; the Showcase tab is a curated polished dashboard example with named sections, attention first (House Status, Environment, Household, Comfort, Energy, Homestead, Systems). The exhaustive tile catalog lives on the `/components` page, NOT in either default tab.
- **Live/demo store:** `src/hass/MockHass.ts` seeds ~100 demo entities + a service handler that mutates demo state on calls. `HassStore.syncFromLive()` overlays HA's live `hass.states` on top of that pool, with live winning on entity-id collisions. Service calls route to HA when the target entity is live, and to the mock handler when the target is demo-only. Live history uses HA's `history/period` API when `hass.callApi` is available; demo entities keep generated history.
- **History:** one raw (time, state) series per entity in `src/hass/HistoryCache.ts`, resampled into time buckets on read (`historySeries.ts`). Reads never fetch; subscribing (which the hooks do) starts one shared load, state changes append, and live series top up every 10 minutes. Hooks: `useHistory(entityId, points, windowMs)` (values), `useHistoryPoints` (`{ t, v }`), `useStateHistory` (on/off and zone segments). Window defaults to 24h. Live requests are built in `liveHistory.ts`; note `hass.callApi` sends its third argument as a body, so GET filters must go in the query string.
- **Formatting:** the shared helpers for numbers, times and state words live in `src/format/`; new code uses them and does not format by hand. `value.ts` decides decimals (`decimalsFor`: HA display precision, then device class and unit, then a magnitude rule that is fixed per entity) and writes numbers in the HA number format; `time.ts` has the clock format (`formatClock`, from `hass.locale.time_format`), relative ages, and `parseHaDate` for date-only strings; `stateText.ts` turns states into words by domain and device class (`stateText(entity)` returns `{ text, status }`; `stateText(domain, state)` returns the word alone, for a bare enum with no entity behind it such as a forecast condition or one hvac mode in a list); `color.ts` converts between `hs_color` and `rgb_color` for lights. Tiles get the locale, the entity registry and HA's formatter from `useHassEnv()` and pass them in. Strings are authored in natural case; uppercase is CSS. Value, Status, Alarm, Clock and SpeedTest are fully on these so far. Weather and the thermostat use `stateText` for their words, Calendar, Countdown and TrashSchedule use `parseHaDate`, Appliance uses `isZeroDuration`, ColorPicker uses `color.ts`. Everything else in those tiles, and every other tile, still formats by hand.
- **Missing states:** a pane with nothing to show renders `<MissingTile>` (or `<MissingState>` for just the body). Seven kinds, worded in `src/format/missing.ts`: no-entity, not-found, offline, no-data, empty-collection, needs-setup, demo. `useEntityDisplay(entityId)` returns the first four as `missing`; check it before any on/off or threshold mapping.
- **Subscription model:** `useEntity(id)` is a `useSyncExternalStore` selector hook. Per-entity subscription means only the components watching THIS entity re-render when its state changes. Never read `hass.states` directly in render.
- **Detail modals:** Most info tiles (Tank/Gauge/Donut/Bar/Value/Sparkline/HistoryBars/Weather/Camera) now open `<EntityDetailModal>` on click outside edit mode. Default body is a 60-pt history plot + attributes table; Weather and Camera pass `children` for a custom extended view (forecast / full image). Pattern at `src/components/EntityDetailModal.tsx` — to add a modal to a new tile, copy the 3-line pattern from one of the wired tiles.
- **Keyboard shortcuts** (`src/edit/useEditorShortcuts.ts`): `E` toggle edit mode, `/` open palette (autofocuses its search), `Esc` deselect. In edit mode: `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` or `Ctrl+Y` redo, `Delete`/`Backspace` delete the selected tile (toast offers Undo), `Ctrl/Cmd+D` duplicate, arrows move the selected tile one cell, `Shift`+arrows resize it (both refuse to push into a neighbor). Skipped whenever the user is typing in any input/textarea/contenteditable, with shadow-DOM traversal so it works under `panel_custom` too.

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
  - `SnapshotsModal.tsx` — named local snapshots (round 14)
  - `StarterFromLiveModal.tsx`, `starterFromLive.ts` — BUILD FROM HA flow (round 14)
  - `defaultLayouts.ts` — thin re-export of `welcomeLayout`; the real layouts live in `sampleLayouts.ts`
- **Detail modal:** `src/components/EntityDetailModal.tsx` — generic body is `PlotTile` + attributes; accepts `children` to override (used by WeatherTile + CameraTile for custom extended views).
- **Routes:** `src/pages/Overview.tsx` (config-driven, editable, RGL-backed) and `src/pages/ComponentsDemo.tsx` (static reference for every tile variant).
- **Tokens + component CSS:** `src/styles/tokens.css` + `src/styles/components.css`, both `?inline`-imported into Shadow DOM.

## Conventions

- **Tokens-first:** any new color, type style, spacing, or radius goes into `tokens.css` first; components reference via `var(--name)`. No ad-hoc hex/px values in component styles.
- **No `hass` in props.** Tiles take entity-id strings and subscribe via `useEntity` / `useHistory`. Never pass `hass` or its state through context (it mutates constantly).
- **Optional-entity hooks:** when an entity prop is optional, pass `entityId ?? ''` to `useEntity` so the hook is always called the same number of times. Never wrap `useEntity` in a conditional.
- **Serializable tile props:** any prop the Inspector should edit must be JSON-serializable. The `icon` prop is the only intentional exception — it's stored as a string mdi name and resolved to JSX by the registry render fn.
- **Tile composition:** Most tiles render inside `<BaseTile>` which owns label/status/pill/icon chrome. The exception is `HeaderTile`, which renders raw text + accent underline.
- **No em dashes** in code comments (per project preference). Use commas, parens, or sentence breaks.
- **`crypto.randomUUID()` is unsafe over plain HTTP** — HA on LAN is non-secure context. Use `uid()` from `src/hass/uid.ts` (Math.random fallback).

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
- **SNAPSHOTS**: `src/edit/SnapshotsModal.tsx`. localStorage key `realm:layout:snapshots`. Store actions `saveSnapshot/restoreSnapshot/renameSnapshot/deleteSnapshot`; export is `serialize(snapshot.state)`. A restore is one undo step.
- **Toasts**: `src/components/ToastHost.tsx`, store side in `HassStore.subscribeServiceEvents`. Every `callService` emits one `{ type: 'success'|'error'|'no-handler', domain, service, entityIds, source, message? }` event. App messages that aren't service calls go through `pushToast()` in `src/components/toasts.ts`, optionally with an action button (the delete Undo uses this).
- **TileErrorBoundary**: `src/components/TileErrorBoundary.tsx`. Wraps each tile render in `Overview.tsx`. Edit mode adds Edit Props / Delete actions.
- **getEntityDisplayState**: `src/hass/entityDisplayState.ts`, wrapped for tiles by the `useEntityDisplay(entityId)` hook. Use it instead of inlining `if (!entity)` blocks: `const display = useEntityDisplay(entityId); if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />`, then read `display.entity`. The older `kind`, `pill`, `text` fields are still there for Tank, Gauge and Bar, which have not moved yet.
- **ConfirmModal**: `src/components/ConfirmModal.tsx`. Shadow-root-friendly replacement for `window.confirm`. Wired into ButtonTile via `confirmBeforeAction`/`confirmMessage` props; VehicleTile remote start always confirms.
- **Per-breakpoint layouts**: optional `LayoutItem.layouts?: Partial<Record<'lg'|'md'|'sm'|'xs', {x,y,w,h}>>`. `Overview` falls back to canonical x/y/w/h when a breakpoint slot is missing.
- **Deep-dive routes**: `src/pages/EntityDetail.tsx` (`/entity/:entityId`) and `src/pages/RoomDetail.tsx` (`/room/:roomId`). Tiles still open modals on click; switching modal-vs-route is a future slice.
