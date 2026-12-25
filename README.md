# Realm

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Version](https://img.shields.io/github/package-json/v/kingj0712/realm)](./package.json)
[![Build](https://github.com/kingj0712/realm/actions/workflows/build.yml/badge.svg)](https://github.com/kingj0712/realm/actions/workflows/build.yml)

A custom React-based dashboard for Home Assistant. Built as a `panel_custom` that lives alongside Lovelace, with a SCADA-leaning visual language: dense industrial HMI, near-black surfaces, Barlow Semi Condensed + IBM Plex Mono typography, and 60 tile types ranging from simple value displays to drawn equipment bound to live data (tanks that fill, blinds that hang where the real ones do, energy-flow and Sankey diagrams, washer drums that turn while the machine runs, plots with a readout under the pointer). Every pane knows its size: a bigger one shows more, a smaller one drops whole parts and never squeezes.

## Goals

The four pillars guiding every change:

1. **Easy to navigate** — every action discoverable in ≤2 clicks.
2. **Intuitive** — gestures match expectations (iOS-home-screen drag, Notion-block config, click-to-activate / click-to-configure).
3. **Extremely customizable**: settings in plain words for every pane, themes, per-breakpoint layouts, templates.
4. **Fun** — animations serve the data; personality tiles invited; tiles that delight.

> **Current state (v0.14.6):** Realm is actively evolving from "the author's personal dashboard" toward "fork-and-customize for anyone." A new installation asks **how you want to start** and shows three ways. **Build from my home** makes a page for the whole house, a tab per floor and a section per room out of what Home Assistant already knows, with a live picture of it before anything is made. **From a template** puts your devices into a finished page. Or you start with an empty one. The **Showcase**, an example of a finished dashboard, is one of the templates, and the `/components` page has every pane there is. **Replace devices** fits a dashboard from another house to yours, and **Snapshots** keep named versions to go back to. Roadmap in [`WIKI.md`](./WIKI.md) section 1.5.

## What's in here

- **Config-driven dashboard with explicit `(x, y, w, h)` tile placement** via [react-grid-layout v2](https://github.com/react-grid-layout/react-grid-layout). Drop tiles wherever, deliberate gaps allowed (iOS-home-screen style).
- **An editor that starts from your house**: Home Assistant already knows your floors, rooms and devices. Drag a sensor, a device or a whole room onto the page and it becomes a pane, a filled pane or a finished section. Do not like how it looks? Every look that fits is there as a live picture of that very pane. No entity ids, no YAML, no JSON.
- **Edit mode that does not move the page**: drag panes to a free place, onto each other to swap, or between two rows; resize them to the sizes they are good at; move whole sections by their header. Every drag also works by a press and by the keyboard, and phones get a list with an order of their own. Several tabs, undo, copy and paste, and a snapshot before every edit.
- **Per-tab alarm chips** — a pulsing strip at the top of each tab showing whichever entities you've designated as alarm-watch.
- **Live HA plus demo data store** that mirrors HA's `hass.states` shape. Inside Home Assistant, live entities overlay the demo pool and live service calls route to HA. In local dev, the same demo pool keeps every tile interactive.
- **Live history for live entities** in detail charts, with generated demo history still available for demo-only entities.
- **Command feedback on the pane itself**: what was asked for shows at once in the accent color, then a mark when the device reports it, or the reason it failed with a Retry. Moving a garage door, unlocking and starting a car ask first.
- **Replace devices**: fits a dashboard from another house to yours. What is not here gets the best device you have beside it, all in one list and one press.
- **One dashboard on every device**: with the integration it is stored in Home Assistant. Edits appear on the other screens by themselves, wait on the device while there is no connection, and when two people change it at once Realm asks which version to keep.
- **Named snapshots** and **file export/import**: snapshots are for a quick "save before I experiment" and are kept where the dashboard is kept. A file is for another Home Assistant.
- **One bad pane does not take the page down**: it says what is wrong in its own place and tries again by itself.
- **Deep-dive routes** at `/entity/:entityId` and `/room/:roomId` (scaffold; full per-entity history and controls land in a future round).
- **Shadow DOM isolation** — Realm fully owns its styling and doesn't leak into HA's chrome.
- **60+ tile types** covering most home-automation use cases. See `WIKI.md` section 3 for the full catalog.

## Architecture

| Layer         | Tech                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| UI            | React 19 + TypeScript + Vite                                                                           |
| Layout        | react-grid-layout v2 (iOS-style fixed positioning, `compactor: noCompactor`)                           |
| Charts        | ECharts for the big plot, hand-rolled SVG for everything else                                          |
| Subscriptions | `useSyncExternalStore` selector hooks per entity, so only components watching a state change re-render |
| Persistence   | Home Assistant's own storage, shared by every device; localStorage without the integration             |
| Hosting       | Built as a single ES module bundle, served by the Realm integration (or by HA from `/config/www`)      |

Read [`CLAUDE.md`](./CLAUDE.md) for the architectural quickstart and [`WIKI.md`](./WIKI.md) for the tile catalog, change log, and open questions.

## Install

Realm is a Home Assistant integration: it puts the panel in the sidebar and keeps the dashboard in Home Assistant, so it is the same on every device and part of your backups. It needs Home Assistant 2026.5 or newer.

**With HACS**

1. HACS, three dots, _Custom repositories_: add `https://github.com/kingj0712/realm` as an _Integration_.
2. Find Realm in HACS and download it. Restart Home Assistant.
3. _Settings_, _Devices & services_, _Add integration_, Realm.

**By hand**

1. Download `realm.zip` from the [latest release](https://github.com/kingj0712/realm/releases/latest) and unpack it into `/config/custom_components/realm`, so that `manifest.json` is directly in that folder. Restart Home Assistant.
2. _Settings_, _Devices & services_, _Add integration_, Realm.

Releases up to 0.14.6 are from before the integration and have no `realm.zip`. Coming from one of those, or going back to one: [`docs/UPGRADE.md`](./docs/UPGRADE.md).

Removing the integration does not delete the dashboard. It stays in `/config/.storage/realm`, and adding Realm again finds it.

### If Realm is in your configuration.yaml now

Install the integration next to it. Nothing you see changes yet: the panel from `configuration.yaml` stays the one in the sidebar, and _Settings_, _Repairs_ says which lines can go. When you are ready:

1. Delete the Realm lines under `panel_custom:` and restart Home Assistant. The panel keeps its address, `/realm`.
2. Delete `/config/www/realm`. The integration brings its own copy of the panel, and an update reaches every browser without clearing a cache.
3. Open Realm on the device whose dashboard you want to keep and press _Save in Home Assistant_ in the bar at the top. Every device then shows that one. Do this once. The dashboard of any other browser stays in that browser: _Edit_, _Snapshots_, _Only in this browser_.

From then on `npm run deploy` no longer changes what you see. Use `npm run deploy:integration`.

### Without the integration

The old way still works: a file in `/config/www` and a few lines of YAML. Each browser then keeps its own dashboard. Copy `dist/realm.js` to `/config/www/realm/` (`npm run deploy` does that) and add this to `configuration.yaml`:

```yaml
panel_custom:
  - name: realm-panel
    url_path: realm
    sidebar_title: Realm
    sidebar_icon: mdi:chess-rook
    module_url: /local/realm/realm.js
    embed_iframe: false
    require_admin: false
    trust_external_script: false
```

Then restart Home Assistant (a full restart, reloading YAML is not enough).

## Development

```bash
npm install
npm run dev                 # local Vite server with mock data (no HA needed)
npm run build               # type-check + library build → dist/realm.js
npm run build:integration   # the same, then into custom_components/realm/frontend
npm run test:e2e            # Playwright: the app, the editor, and every tile at every size
npm run test:ha             # the panel and the integration in a real Home Assistant, in Docker
npm run deploy              # build + copy to \\homeassistant.local\config\www\realm\
npm run deploy:integration  # build + copy to \\homeassistant.local\config\custom_components\realm\
```

Set an environment variable if your Home Assistant is somewhere else:

```powershell
# PowerShell
$env:REALM_DEPLOY_TARGET = '\\your-ha-host\config\www\realm'
$env:REALM_DEPLOY_INTEGRATION_TARGET = '\\your-ha-host\config\custom_components\realm'
```

```bash
# bash
export REALM_DEPLOY_TARGET='/path/to/ha/config/www/realm'
export REALM_DEPLOY_INTEGRATION_TARGET='/path/to/ha/config/custom_components/realm'
```

`npm run test:ha` starts the official Home Assistant image with its demo house, on `127.0.0.1:8124`, and removes the container afterwards. It takes about five minutes, more when the machine is busy, plus the first download of the image (3.7 GB). It needs Docker and Node 22 or newer, and is not part of the other test commands or of CI. `REALM_HA_KEEP=1` leaves the container running to click around in, and the next run carries on with it; `REALM_HA_SHOTS=<folder>` saves screenshots. The accounts and the other settings are in `tests_ha/config.ts`.

Restart Home Assistant after a change to the Python side. After a change to the panel alone, reload Realm on the integrations page and refresh the browser.

## Theming

Realm ships with a companion HA theme (`themes/realm_dark.yaml` in the author's HA config — not in this repo) that matches the near-black surface palette so the HA chrome around Realm doesn't clash. The themes directory is part of the HA config, not this React project.

## Status

Active development. The author posts incremental rounds of work. See `WIKI.md` section 9.0 for the changelog. The latest round (16) is a new editor: a canvas, a panel that starts from the house, and three ways to start. Round 15 rebuilt all 60 tiles on one set of size-aware panes and shared controls. Rounds 7 to 14: react-grid-layout v2, multi-tab system, alarm chips, Inspector readability pass, ECharts plots, detail modals, first-run Welcome layout, sample dashboard library, live HA entity overlay, modal portal fixes, live/demo entity picker labels, live HA history, layout export/import, and the round-14 fork-and-customize pivot (REMAP, BUILD FROM HA, SNAPSHOTS, service toasts, error boundaries, composite modals, command-safety confirmations, per-breakpoint layout scaffold, deep-dive routes).

## Keyboard shortcuts

- `E`: start and stop editing
- `/`: add a pane (the search over your home has the focus)
- `?`: all of them. Everything edit mode can do with the mouse it can do with the keyboard as well.

The ones that are a single key can be turned off per device, in the list behind `?`. None of them does anything while you type.

## Not done yet

- Adding or editing tasks and calendar events. Realm shows them, and ticks tasks off.
- Tile clicks navigating to `/entity/:entityId` deep-dive routes instead of modals (routes exist; switchover is incremental).
- Tab drag-to-reorder.
- Floorplans route.
- Theme picker (density / accent / palette / reduced motion — plan in `WIKI.md` section 10.6).

See `WIKI.md` section 10 for the full open-questions list.

## License

[MIT](./LICENSE) — feel free to fork, build on, or borrow ideas.

## Acknowledgements

Built with [Claude Code](https://claude.com/claude-code) as a co-author across many iterative rounds. The tile catalog grew incrementally: 5 tile types → 23 → 43 → 57 → ~60 as new use cases emerged.
