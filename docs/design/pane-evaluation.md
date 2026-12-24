# Realm pane evaluation: spacing, sizing and content

Reference document for pane work in Realm (React 19 + TypeScript, Vite, HA `panel_custom` in a Shadow DOM, react-grid-layout with 12 columns, row height 20px, margin 8px). Built from five verified global reviews and eight verified pane-group reviews. Every finding here was checked against code, metrics or screenshots by a second reviewer; refuted claims are listed in section 10 so they do not come back.

ID scheme (stable, cite these in commits and PRs):

- Principles: `R1` to `R22` (section 4)
- Global findings: `G-COMP-n` (composition and sizing), `G-TYPE-n` (type, color, status, icons), `G-DEV-n` (devices), `G-DATA-n` (content and data), `G-EDIT-n` (edit chrome and registry) (section 6)
- Per-pane findings: `P-<Type>-n`, for example `P-Value-1` (section 7)
- Changes: `C1` to `C34` (section 8); owner decisions: `D1` to `D12` (section 9)

Paths are relative to `C:/ClaudeProjects/realm` unless they start with `C:/`. Evidence images are under `C:/ClaudeProjects/realm-eval/eval/` (written `eval/...` below) or `C:/ClaudeProjects/realm-eval/` (written `scratchpad/...` below, which means that same folder). This evidence folder is outside the repo and is not versioned; the capture scripts move into the repo in C15.

Editor's resolutions are marked **Resolved:** with the reason. Where I was not sure, the text says so.

---

## 1. Verdict

- **Equal heights are not the real problem.** Nothing in react-grid-layout forces equal sizes. The templates chose equal heights per section (`src/edit/sampleLayouts.ts:324-335`) because the grid has no gravity (`noCompactor` with `preventCollision`, `src/layout/DashboardGrid.tsx:14`), so unequal heights leave visible holes. Keep equal heights within a band; that part of the design is sound.
- **Cause 1: panes draw a fixed-size block and center it.** About 47 of the 59 pane types render a fixed-height composition, and `.tile__body { justify-content: center }` (`src/styles/components.css:266-276`) turns any extra height into two equal empty bands. ValueTile shows 34px of content in panes from 104px to 328px tall; at 6x12 there are 140px above the number and 145px below it. When content is too big, the same rule clips the top (Weather loses the top of its icon at 3x5 and 6x6; Calendar hides its first event).
- **Cause 2: one member's inflated size claim sets every band height.** Weather sits at h11 and Thermostat at h13, but both fit h8 (216px). Every neighbor in those bands inherits 100 to 250px of dead space. Area-weighted empty-band share is 37% in Showcase, 46% in Smart Home Starter and 38% in Homestead Ops.
- **Cause 3: panes cannot know their size and have nothing to grow into.** The registry stores one default span; the only container query is ClockTile's (capped at 36px); Tank, Gauge and Donut stop at 200, 200 and 160px; richer data (forecast extras, vehicle attributes, trends) is modal-only; and the history plumbing would refetch 24h per pane on every state change if trends were added. A bigger pane can only get emptier.
- **"Incomplete" is also a truth problem.** Panes that are full still look wrong: a Humidity pane that only says "unmapped", a green "209D AGO", a red pulsing "RECORDING", "PARTLYCLOUDY", "KWH", offline leak sensors reading a green "CLEAR", and demo dates frozen in May 2026.
- **The fix is mostly layout data first, tile work second.** A cell grammar (cell = 3 columns x 4 rows; heights 4/8/12; widths 3/6/12) re-cuts Showcase from 118 to 102 rows, from 8 sections to 7, and from 37% to an estimated 22% empty share with layout data plus one demo sensor (C1, which also ships the WeeklyDigest excerpt or drops that pane; band table there). The rest is tile work on about 47 fixed-composition types, starting with six representative ones (Value, Presence, Vehicle, AirPurifier, Tank, Weather; C17): top-anchored slots, a scaling hero, lists that fill, lifted caps, and compact modes under 200px wide (C15 to C17).
- **Devices:** desktop at 1440 is the one case that works. A 768 portrait tablet gets 178px quarter panes that clip, 8-column reflow leaves 21 to 22% of the grid as holes, phones scroll 7642px, and a TV shows the laptop layout in a 1368px strip with 10 to 11px labels. Raising the md breakpoint to 900px and a fill-to-flush pass fix the tablet case cheaply (C4); TV and wall need explicit device profiles (C30).
- **What stays:** Palette hexes stay. Two optional color changes need your sign-off: D10 (upload series to violet) and D2 (one cyan fill for levels and utilization). Chart geometry changes are limited to removing size caps (same shapes, bigger) and correctness fixes: Sankey ribbon math, Heatmap color range, the wind bearing marker and the sun's position on its arc.
- **Where to start:** C1, C3 and C2, then C15 to C17 (section 8 top five).

---

## 2. How this was measured

### 2.1 Captures

All captures ran against the standalone dev server (`http://localhost:5180/`) with Playwright from the repo's `node_modules`. They show the panel without the HA sidebar, so the 1440 grid is 1368px wide. Inside HA with the sidebar expanded the same screen gives a 1152px grid (see 5.1).

| Script | What it produces | Usage |
|---|---|---|
| `C:/ClaudeProjects/realm-eval/capture.cjs` | Full-page screenshots of the three templates at 1440, 1024, 768 and 390; per-pane crops at 1440; `<template>-metrics.json` | `node capture.cjs <outDir>` |
| `C:/ClaudeProjects/realm-eval/capture-sizes.cjs` | Every registry type at five sizes, contact sheets, `size-metrics.json`, `registry.json` | `node capture-sizes.cjs <outDir>` |
| `C:/ClaudeProjects/realm-eval/capture-extra.cjs` | Showcase at 1920x1080 and 2560x1440 (full and fold), edit banner, inspector and palette at 1440 | `node capture-extra.cjs <outDir>` |

Rerun all three before and after each change to compare. They will move into the repo as the pane-fill harness (5.13, C15). Supporting tools from the device review: `scratchpad/devtools/reflow_sim.py` (mirrors `grid.ts:87-115` reflow, used for the hole counts) and `scratchpad/devtools/phone_est.py`.

### 2.2 The five capture sizes and how they map to this document's classes

The pane reviews were captured at five sizes. This document uses the grammar classes in section 5, which do not line up one-to-one with the capture names. Read capture labels through this table:

| Capture | Grid span | Pane px (1368 grid) | Body px (approx.) | Render class in this doc |
|---|---|---|---|---|
| S-3x5 | 3x5 | 336x132 | 309x94 | S (28px, one row, taller than grammar S) |
| M-3x9 | 3x9 | 336x244 | 309x206 | M |
| W-6x6 | 6x6 | 680x160 | 653x122 | L (regular height, wide) |
| L-6x12 | 6x12 | 680x328 | 653x290 | XL |
| default | registry default | varies | varies | varies |

Grammar S (3x4, 336x104, body about 309x68) was not captured directly. Fit claims made against S-3x5 were rechecked against the fit table (5.2), which uses measured content heights.

### 2.3 Metrics

From `eval/sizes/size-metrics.json` and `eval/app/<template>-metrics.json`:

- `fillW` / `fillH`: share of the pane spanned by content, header included.
- `emptyTop`: px above the first content. The header sits at about 9px, so this is always about 9 and carries no signal.
- `emptyBottom`: px of empty space under the last content. Negative means overflow.
- `maxInnerGap`: the largest vertical gap between content blocks. With a centered body this is the band above the content.
- `overflow`: unreliable as recorded. `.tile__body` has `overflow: hidden`, so clipped content reports `false` (the Tank "47.(" clip at 390 shows `overflow=false`).
- **Content height** = h - emptyTop - emptyBottom - maxInnerGap.
- **Empty-band share** (template level) = area-weighted (maxInnerGap + emptyBottom) / h across panes. Camera and Heatmap are treated as filled, because their measurement counted image and grid areas as empty (the original 44/53/43% figures include that artifact; the corrected figures are 37/46/38%).

### 2.4 Evidence files

- `eval/sizes/sheets/<Type>.png`: contact sheet of one type at all five sizes. `eval/sizes/<size>/<Type>.png`: single crops.
- `eval/app/{showcase,smart-home-starter,homestead-ops}-{1440,1024,768,390}.png`: full pages. `showcase-1920.png`, `showcase-2560.png` and their `-fold` versions: large displays.
- `eval/app/<template>-tiles/NN-<Type>.png`: each pane cropped in template context at 1440.
- `eval/app/edit-banner-1440.png`, `edit-inspector-1440.png`, `edit-palette-1440.png`: edit chrome.
- `scratchpad/devcrops/`: device-review crops (folds at 768, phone sections at 390).
- Pane-group crops: `eval/g4/`, `eval/g6crops/`, `eval/gfc/`, `eval/grp-energy/`, `scratchpad/grp-lists/`, `scratchpad/grp-single/`, `scratchpad/envgroup/`, `scratchpad/net-review/`.

---

## 3. Root causes

**RC1. Fixed compositions, vertically centered.** `.tile__body { flex: 1; display: flex; flex-direction: column; justify-content: center; overflow: hidden }` (`components.css:266-276`). Content height is constant across sizes for most types: ValueTile 34px at S-3x5, M-3x9, W-6x6 and L-6x12; Generator 66px; Beehive 44px; Network 84px; Thermostat 179px; Weather 180px. Spare height becomes two equal bands (ValueTile L-6x12: maxInnerGap 140, emptyBottom 145). Overflow spills out of both ends and the top is cut (Weather S-3x5 and W-6x6 lose the icon top; Calendar S-3x5 hides Thursday's Dentist above the first visible row). See G-COMP-1.

**RC2. No size grammar, so bands inherit the worst claim.** Showcase uses 9 heights {4,5,7,8,9,10,11,12,13}, 5 widths {2,3,4,5,6} and 7 inner column boundaries. Band heights come from the tallest member's claim, and those claims were never measured: Weather needs 198px (fits h8) but gets h11 (300px); Presence beside it is 67% empty. Registry defaults are hand-picked (`src/edit/tileRegistry.tsx`), and the editor presets mislabel pixels (`src/edit/types.ts:73-92`: "140px" renders 188px). See G-COMP-2, G-COMP-3.

**RC3. Panes cannot learn their size.** The only size-aware rule is ClockTile's own container (`components.css:1195-1199`, clamp capped at 36px, so Clock M-3x9 still has emptyBottom 86). Visuals carry hard caps: tank SVG `max-height: 200px` (around :468), gauge SVG 200px (around :650), donut 160px (:718-719). The registry stores only `defaultColSpan`/`defaultRowSpan` (`types.ts:65-68`). Reflow changes the real pane width per breakpoint (`grid.ts:87-115`) while keeping the desktop height, so the canonical w x h says little about the rendered size. See G-COMP-5, G-COMP-7.

**RC4. Nothing to grow into.** Panes have one layer of content. Data that would fill them is modal-only (VehicleTile odometer, fuel and tire pressure at `VehicleTile.tsx:191-193`; Weather visibility, dew point and UV at `WeatherTile.tsx:89-91`). History is a fixed 24h window, index-sampled, with no timestamps (`src/main.tsx:46-54, 89-110`), and the cache is cleared on every state change with a discarded double fetch (`src/hass/HassStore.ts:94, 191-205, 249`). Four panes read attributes that real HA entities do not have (Weather `forecast`, removed in HA 2024.3; Calendar; Todo; Notifications). See G-COMP-4, G-DATA-4, G-DATA-6.

**RC5. Reflow assumes the desktop shape.** md is a range (720 to 1023 container), so a 3-wide pane is 178px on a 768 portrait tablet and 175px on a phone, where Tank reads "47.(" and labels truncate to "NOTIFICA...". Thirds and 2/5-wide panes leave holes at 8 columns (21% of showcase cells). Inside HA, the sidebar pushes a 1280 laptop into the 8-column layout. See G-COMP-5, G-COMP-6, G-DEV-5.

**RC6. Semantic noise.** Status colors carry four meanings (health, activity, mode, category), so green is painted on panes that were never evaluated and red on normal events; pills mix states, counts, measurements, ages and raw enums; units are force-uppercased; demo data contradicts itself. A filled pane still reads "off". See G-TYPE-2, G-TYPE-3, G-TYPE-9, G-DATA-1 to G-DATA-3.

---

## 4. Pane design rules

Every pane change must follow these. Rules R1 to R15 are about a single pane; R16 to R22 are about composing panes on a page.

### Pane rules

**R1. Anatomy: four slots.** Header (icon, label, one pill or meta; fixed height, always at the top). Primary (the hero value or state, its unit, at most one sub line). Flex (trend, list rows, attribute grid, visual or forecast; the only slot that grows; rendered only when it has content). Footer (controls or meta; pinned to the bottom with `margin-top: auto`; min-height `--touch-min`). Placement of the primary: `top` (most panes), `side` (Tank: visual left, primary right) or `visual` (Gauge and ring: the hero is the chart's center value).

**R2. Alignment: anchor top-left.** Never vertically center a composition in a pane. Only symmetric graphics (gauge, ring, compass, sun arc) center inside their own flex slot. Unmigrated (legacy) bodies keep a centered look through auto margins until they migrate, so overflow is never cut at the top (5.5).

**R3. Fill: extra height goes to one flex slot.** Rows, chips and buttons never stretch. Lists show as many whole rows as fit and turn the last into "+N more"; never clip mid-row. Panes never scroll (long text gets an excerpt, a bottom fade and "Read more" into a modal).

**R4. Size classes and progressive disclosure.** Content comes in tiers: T1 (always: the value or state), T2 (regular height: age, delta, secondary metrics), T3 (tall: trend, history, extra rows). Wide adds a side-by-side composition, not bigger type. A type that has no truthful content for a class does not offer that class (it gets a size cap instead of filler). See 5.3 for the class matrix.

**R5. Compact mode under 200px wide.** When the measured pane width is under 200px (`data-pane-w="narrow"`): the pill collapses to a status dot, meta text hides, the label gets the full width, values fit to width instead of clipping, and secondary blocks drop. Each type must look right at 175px before it claims S or M.

**R6. Type scale per size.** One hero per pane, stepped by height class and fitted to width (5.6). Hierarchy: hero > secondary value > label = stat label > meta. Section headers never exceed `--fs-value-lg`. No HTML text below 11px (`--fs-micro`). No literal px font-size or em letter-spacing outside `src/styles/tokens.css`.

**R7. Status color semantics.** Health channel: `alarm`, `warn`, `stale` (left bar, pill tint, header icon). `ok` only when a rule was evaluated and passed: no bar, neutral icon, at most a green text pill. No rule means `idle`, never `ok`. Activity channel: `active` (renamed from `info`; on, running, recording, charging, playing, heating, cooling, home). Mode colors (`--mode-heat`, `--mode-cool`) only on the setpoint numeral and mode glyph, never on a bar or pill. Charts use `--series-*`. Edit mode uses `--edit`. Red only for conditions that need action now.

**R8. One pill, for attention.** At most one pill per pane, holding a humanized state word (Heating, Offline, Leak, Low, Running, Stale, Setup, Demo). A rollup that is itself an attention signal ("2 open" in warn) may be the pill. Plain counts, measurements and ages go to the meta slot (header, `--fs-micro`, muted, no box) or the body. The body never repeats the pill.

**R9. Iconography.** mdi paths only: from `ICON_LIBRARY` (`src/edit/iconLookup.ts:73-146`) for configurable header icons, or imported directly from `@mdi/js` for tile-internal glyphs. No color emoji, no Unicode glyphs (moon phases, locks, "▶", checkboxes). Header icon takes the label color, tinted only for alarm, warn and active. Distinct default icons per type.

**R10. Text, numbers and time come from shared helpers.** Strings are authored in natural case; uppercase is CSS only (Direction A). Units are rendered verbatim (kW stays kW). Decimals from one resolver (display_precision, then a unit table, then a magnitude rule fixed per entity). Times from one locale-aware module. State words from `stateText()`. Every bare percentage gets a noun ("Fuel 78%", "60% open"). Abbreviations only from the allowlist (CPU, RAM, UPS, NAS, PM1, PM2.5, PM10, AQI, units).

**R11. Empty and missing states are designed.** One `MissingState` component with seven kinds: no-entity, not-found, offline, no-data, empty-collection, needs-setup, demo. One line top-left under the header, at most one hint, the action only in edit mode. A ghost skeleton at 25 to 35% opacity with dashed outlines, no fill level, no ring arc, no digits (an empty tank outline must not read as "tank empty").

**R12. Truth before fill.** No clock, REC dot or animation unless the data is live. Demo data is labeled whenever real HA is connected, and never sets alarm or warn. Ages are shown when freshness is in doubt; staleness sets the pane status, opt-in per pane with a threshold.

**R13. Touch and input.** `--touch-min` is 32px for fine pointers and 44px under `@media (pointer: coarse)`, with 8px gaps. Hover rules live inside `@media (hover: hover)`. The whole pane is the click target only for single-control panes; panes with inner controls open details through a 44px details button. Keyboard Enter or Space on an inner control never opens the modal. Destructive or remote-physical actions (Unlock, garage Open, vehicle Start) confirm.

**R14. Motion.** Pulses only for true alarms. Under `prefers-reduced-motion: reduce`, the alarm becomes a static ring plus the left bar, and decorative loops (flow-dash, equalizer, spins, radar sweep) stop.

**R15. Density per device.** One canvas scale per device plus per-profile role tokens (desktop, wall, phone, tv), set on the host element. Floors in 5.11. Wall and TV profiles are set explicitly on the device, never inferred.

### Composition rules

**R16. One cell, three heights, three widths.** Cell = 3 columns x 4 rows. Heights 4, 8, 12 (plus 2 for section headers). Widths 3, 6, 12. Not in templates: widths 2, 4, 5, 8, 9 or other heights. (No size class is 9 wide; a 9-wide pane would need its own classes and compositions, which nothing in section 7 asks for.)

**R17. Sections are bands.** A section is one header (h2) plus 1 to 3 bands. A band spans all 12 columns, is h4, h8 or h12, and has no holes. Each column holds one pane, or a stack whose heights sum to the band height (S + S = M exactly: 104 + 8 + 104 = 216; S + M = h12 (the height of T and XL): 104 + 8 + 216 = 328).

**R18. Never stretch a pane past its fit class.** Stack smaller panes instead (two S, not one 3x8 Value). A capped pane is placed in a pair that fills the neighbor's height.

**R19. Heroes and gutters.** At most one hero (L or XL) per band, at x0, or a matched 6|6 pair. Column boundaries are page-wide at 3, 6 and 9, so gutters line up through every section.

**R20. Order and budget.** Order sections attention first, then glanceable state, controls, trends, infrastructure. At most 7 sections per tab. Wall and TV tabs fit one screen and end on a band boundary.

**R21. Neutral section headers.** Header accent is `default` (neutral rule). Status color appears on a header only through its rollup pill: the worst health status among panes whose canonical y falls between this header and the next.

**R22. Thirds are desktop-only.** A 4|4|4 or 4|8 band is allowed only with a hand-made md layout, and costs that maintenance. Default to quarters.

---

## 5. Size system and implementation spec

One system, used everywhere in this document: a **layout grammar** for authoring (5.2) and **render classes** measured in pixels for presentation (5.3). The grammar decides where panes go; the render class decides what a pane shows at the size it actually got.

**Resolved (grammar vs height steps).** The composition review proposed heights 4/8/12 with quarter widths; the architecture review proposed `H_STEPS = [4, 6, 8, 10, 12, 16]` with free widths, partly because all three templates use w=5. I chose the grammar. It gives exact stacking (S + S = M, S + M = h12), quarter, half and full widths (3, 6, 12) are the only widths that reflow to 8 and 6 columns without holes (G-COMP-6), and the templates are being re-cut anyway (C1, C2), so the w=5 argument goes away. Saved layouts with other sizes keep rendering unchanged (5.12), and free width stays available behind a modifier key (5.9).

### 5.1 Grid math

A row is 20px plus an 8px gap, so pane height = 28h - 8: h2 = 48, h4 = 104, h8 = 216, h12 = 328. Height does not depend on width. Pane width depends on the panel width, which inside HA depends on the sidebar:

| Case | Grid px | Breakpoint (after C4) | w3 renders | w6 renders |
|---|---|---|---|---|
| Standalone 1440, or HA kiosk (sidebar hidden) | 1368 | lg, 12 cols | 336 | 680 |
| HA on 1440, sidebar collapsed (about 56px) | 1352 | lg | 332 | 672 |
| HA on 1440, sidebar expanded (about 256px) | 1152 | lg | 282 | 572 |
| 1024 tablet landscape; HA on a 1280 laptop with sidebar | 992 | md, 8 cols | 242 | 492 |
| 768 tablet portrait | 736 | sm, 6 cols (md before C4) | 364 (half) | 736 (full) |
| 390 phone | 358 | xs, 4 cols | 175 (half) | 358 (full) |

The sidebar widths come from the HA frontend from memory; confirm them on the owner's install. Which of these is the real design target per device is still open (5.15).

### 5.2 Layout grammar (authoring)

Cell = 3 columns x 4 rows. Body = pane minus 1px borders, 8px vertical and 12px horizontal padding, and a header of about 13px plus a 4px gap (about 36px of chrome).

| Class | w x h | Cells | px at 1368 | Body (approx.) | Typical use |
|---|---|---|---|---|---|
| S | 3x4 | 1x1 | 336x104 | 309x68 | single value, alarm, toggle, button, clock, mailbox, trash, list of 3 or fewer |
| M | 3x8 | 1x2 | 336x216 | 309x180 | gauge, tank, compass, sun/moon, thermostat, weather, calendar, list of 8 or fewer |
| T | 3x12 | 1x3 | 336x328 | 309x292 | long feed or agenda (optional) |
| W | 6x4 | 2x1 | 680x104 | 653x68 | strip: trend strip, 3 to 4 readouts |
| L | 6x8 | 2x2 | 680x216 | 653x180 | weather hero, homelab, chart, area list |
| XL | 6x12 | 2x3 | 680x328 | 653x292 | camera, energy flow, sankey, plot, radar |
| BAND | 12x4 | 4x1 | 1368x104 | 1341x68 | KPI strip (MultiMetric) |
| BANNER | 12x8 | 4x2 | 1368x216 | 1341x180 | full-width chart or timeline (Plot, HistoryBars, HVACSchedule, Heatmap) |
| HEADER | 12x2 | | 1368x48 | | section title |

Direction option (D3): a taller cell, 3x5 (S 132px, M 272px, XL 412px), with identical rules. Keep the cell height in one constant (`CELL_H`, 5.8) so this is a one-line switch.

**Fit table.** Measured content height including the header, at 336px wide (`size-metrics.json`). Capacity: S 86px, M 198px, XL 310px. Re-measure at 175, 242 and 282px before treating an entry as final; chip and label rows wrap at those widths.

- **Fits S today:** Value, Status, Alarm, Toggle 34 | Beehive 44 | Person 47 | Button 50 | Slider, Scene 55 | Bar 59 | Presence (2 people, the registry default) 60; with 3 people (Showcase) it measures 91 and needs M | Setpoint 61 | Irrigation (2 zones) 62 | Trash, Vacuum 65 | Generator 66 | Vehicle, Sparkline, Appliance 67 | Countdown, UDM, ServerStats 68 | Mailbox 72 | Clock (scales; 58 at 3x4).
- **Corrected after S0 (measured in the browser at 3x4, `.tile__body` scrollHeight against its 66px clientHeight):** Starlink (81 above) and Network (84 above) do not fit S. Their bodies overflow by 7 and 8px, so the last line is cut; the text-rect measure this table uses misses line boxes and padding. HistoryBars overflows S by 15px (the base of the bars is cut). All three are M until they get a compact layout (C17, C19). Treat every other "fits S" entry within about 8px of capacity as unverified until the fill harness (5.14) measures scrollHeight.
- **S only with a compact mode, otherwise M:** SpeedTest 89 (3px over), NAS 96, AirPurifier 99 to 100, ColorPicker 101, MediaPlayer 107, NotificationFeed 110.
- **M:** Laundry 122, Timer 126, SunMoon 140, Curtain 142, Todo and LightFan 154, Calendar 160, Homelab 167, Wind 174, Donut 176 (capped), Thermostat 179 (5 demo modes; 6 or 7 modes wrap the chip row; fits only from 299px wide, see the note under the C1 band table), Weather 180 (full 3-day forecast fits M; L is a choice for hero weight).
- **S to M only until the caps are lifted:** Tank and Gauge (200px SVG cap), Donut (160px cap).
- **Elastic (any class via alternate compositions, see section 7 Sizes; default by importance):** EnergyFlow, Sankey (ribbon look L and XL only), Plot, HVACSchedule, Blinds, Camera, Heatmap, WeatherRadar (M, L, XL), HistoryBars (grows after C17).
- **WeeklyDigest** overflows at all five captured sizes, including 6x12 (XL). It needs an excerpt mode plus a modal.

### 5.3 Render classes (measured, for presentation)

A pane's render class comes from its **displayed** px size (after breakpoint reflow, with the real container width), divided by the canvas scale (5.11) so thresholds stay in base px:

| Axis | Classes |
|---|---|
| Height | short < 150px, regular 150 to 279px, tall >= 280px |
| Width | narrow < 200px (compact mode, R5), regular 200 to 479px, wide >= 480px |

| | narrow or regular width | wide |
|---|---|---|
| short | **S** (stacked: hero + one line) | **W** (strip: primary left, flex right) |
| regular | **M** (stacked: hero, flex, footer) | **L** (split: primary column, flex column) |
| tall | **T** (stacked, more rows) | **XL** (stacked, big flex) |

Narrow is a flag on top of the class (an S or M at 175px is "S narrow").

What each grammar class renders as:

| Grammar | 1368 | 1152 | 992 (md) | 736 (sm) | 358 (xs) |
|---|---|---|---|---|---|
| S 3x4 | S | S | S (242px) | S (364px) | S narrow (175px) |
| M 3x8 | M | M | M | M | M narrow |
| T 3x12 | T | T | T | T | T narrow |
| W 6x4 | W | W | W (492px) | W (736px) | S (358px) |
| L 6x8 | L | L | L | L | M (358px) |
| XL 6x12 | XL | XL | XL | XL | M (drops to h8 at xs, 5.10) |
| BAND 12x4 | W | W | W (992px) | W (736px) | S (358px) |
| BANNER 12x8 | L | L | L | L | M (358px) |

BAND and BANNER have no compositions of their own: they render the type's W and L plans stretched across 12 columns, so only types whose W or L plan is a strip, chart or timeline offer them (7.10).

**Resolved (thresholds).** Reviewers proposed narrow < 240 (architecture), < 200 (content, composition compact mode); wide >= 480 (architecture) or >= 420 (content); tall >= 260 (architecture) or >= 280 (content); plus a strip rule at aspect >= 2.5.
- Narrow 200: the measured clipping happens at 175 to 178px, while a 242px md pane renders Value and Alarm fine; 240 would push md quarters into compact mode for no reason.
- Wide 480: md W panes are 492px and must stay wide; at 420 a 445px sm half pane would turn into a strip.
- Tall 280: keeps M regular even with the taller cell option (M = 272px under D3).
- Strip by class, not aspect: grammar S (3x4) is 3.2:1 and would count as a strip at 2.5, and the 2.5 threshold flips 3x5 and 4x6 between the 1368 and 1152 grids. Using the class matrix gives one answer per pane.

### 5.4 How panes learn their size

**Decision.** DashboardGrid computes each pane's size with a pure function from the displayed layout and the measured container width, writes it as data attributes on `.grid-tile`, and provides it through React context. CSS layout switches key off the attributes. A `.pane` wrapper is a named size container, used only for continuous refinements (hero fit, chart center values) inside `@container pane` blocks with px fallbacks first.

**Resolved (mechanism).** Container queries alone fail on iPadOS 15 wall tablets (they need Safari 16; `safe center` needs Safari 17.6). A ResizeObserver in BaseTile (content review) works but re-renders on every resize frame and is unnecessary, because the px size is computable from layout and width. Stored w/h alone (composition review's `data-size`) is wrong after reflow and with the HA sidebar. Attributes from measured px work on every engine; container units are an enhancement. Trade-off: while a resize drag is in progress, RGL 2.4 draws the tile at the raw pointer size (only the placeholder snaps), and the attributes update on release. That is acceptable.

```ts
// src/layout/paneSize.ts
// Notes to self: pure math. Input is the DISPLAYED rect (after breakpoint reflow)
// and the measured grid width, so the class is right in HA with the sidebar open,
// on tablets and on phones. Canonical w/h is NOT the real size.
// Thresholds must match the attribute rules in components.css (paneSize.test.ts checks).
import { ROW_HEIGHT, GRID_MARGIN, type Rect } from './grid'; // move both here from DashboardGrid.tsx:16-17

export const PANE_BREAKS = {
  height: { regular: 150, tall: 280 }, // base px
  width: { regular: 200, wide: 480 },  // base px; under 200 = compact mode (R5)
} as const;

export type PaneH = 'short' | 'regular' | 'tall';
export type PaneW = 'narrow' | 'regular' | 'wide';
export type RenderClass = 'S' | 'M' | 'T' | 'W' | 'L' | 'XL';
export interface PaneSize {
  px: { w: number; h: number }; // device px, for logging and tests
  h: PaneH;
  w: PaneW;
  cls: RenderClass;
}

export const spanPx = (span: number, unit: number, gap: number) => span * unit + (span - 1) * gap;

// w and h in BASE px (already divided by the canvas scale).
export function classify(w: number, h: number): PaneSize {
  const b = PANE_BREAKS;
  const ph: PaneH = h >= b.height.tall ? 'tall' : h >= b.height.regular ? 'regular' : 'short';
  const pw: PaneW = w >= b.width.wide ? 'wide' : w >= b.width.regular ? 'regular' : 'narrow';
  const wide = pw === 'wide';
  const cls: RenderClass =
    ph === 'short' ? (wide ? 'W' : 'S') : ph === 'regular' ? (wide ? 'L' : 'M') : wide ? 'XL' : 'T';
  return { px: { w: Math.round(w), h: Math.round(h) }, h: ph, w: pw, cls };
}

// scale = canvas scale (5.11). rowHeight and margins are already multiplied by it,
// so divide back to base px before classifying.
export function paneSizeFor(rect: Rect, cols: number, containerWidth: number, scale = 1): PaneSize {
  const mx = Math.round(GRID_MARGIN[0] * scale);
  const my = Math.round(GRID_MARGIN[1] * scale);
  const rowH = Math.round(ROW_HEIGHT * scale);
  const colW = (containerWidth - mx * (cols - 1)) / cols; // containerPadding is [0, 0]
  const s = classify(spanPx(rect.w, colW, mx) / scale, spanPx(rect.h, rowH, my) / scale);
  return { ...s, px: { w: Math.round(spanPx(rect.w, colW, mx)), h: Math.round(spanPx(rect.h, rowH, my)) } };
}

// Same rule the CSS uses to hide .tile__flex (S has no room). Keep them in sync.
// null = not in a grid (modal, /components, /entity): auto height, flex allowed.
export const allowsFlex = (s: PaneSize | null) => !s || s.cls !== 'S';
```

```ts
// src/layout/PaneContext.ts
// null = not inside a dashboard grid (modal, /components, /entity).
export const PaneContext = createContext<PaneSize | null>(null);
export const usePaneSize = () => useContext(PaneContext);
```

```tsx
// src/layout/DashboardGrid.tsx (inside the component)
// Notes to self: `layout` is the displayed layout after reflow, not the canonical one.
const sizes = useMemo(
  () => new Map(layout.map((l) => [l.i, paneSizeFor(l, cols, width, scale)])),
  [layout, cols, width, scale],
);
// ...
const s = sizes.get(item.id)!;
<div key={item.id} className={cls} data-tile-id={item.id}
     data-pane={s.cls} data-pane-h={s.h} data-pane-w={s.w}>
  <PaneContext.Provider value={s}>
    <div className="pane">{renderTile(item)}</div>
  </PaneContext.Provider>
  {isEditing && /* overlay unchanged */}
</div>
```

The context is for data decisions only: whether to mount a trend (and fetch its history), how many forecast days to request. Presentation reads the attributes. The attributes survive RGL's `cloneElement`.

Selector updates required by the wrapper: the edit-mode and flash selectors at `components.css:6944-6948, 6968-6977, 7061` change from `.grid-tile > .tile` (and the `--editing`, `--selected`, `--flash` variants) to `.grid-tile .pane > .tile`. Check `TileErrorBoundary` output sits inside `.pane` too.

### 5.5 Pane anatomy (BaseTile) and CSS core

```tsx
// src/components/tiles/BaseTile.tsx (sketch)
export type PaneLayout = 'stack' | 'side';

interface BaseTileProps {
  label: string;
  status?: TileStatus;
  pill?: string;         // one state word (R8); rendered as a dot when narrow
  meta?: ReactNode;      // counts, measures, ages (R8); hidden when narrow
  icon?: ReactNode;
  onClick?: () => void;
  // Slot API. Migrated tiles pass primary (+ flex/footer). Unmigrated tiles keep
  // passing children, which render in the legacy body.
  primary?: ReactNode;
  // Pass flex ONLY when there is something to show (a trend needs 2+ points).
  // An empty slot still grows and recreates the empty band (G-COMP-8).
  flex?: ReactNode;
  footer?: ReactNode;
  layout?: PaneLayout;
  children?: ReactNode;
}

export const BaseTile: FC<BaseTileProps> = ({
  label, status = 'idle', pill, meta, icon, onClick, primary, flex, footer, layout = 'stack', children,
}) => {
  const slotted = primary !== undefined;
  const classes = ['tile', `tile--${status}`];
  if (onClick) classes.push('tile--clickable');
  if (slotted) classes.push('tile--slotted', `tile--${layout}`);
  if (slotted && !flex) classes.push('tile--solo');          // hero takes the room
  if (slotted && footer) classes.push('tile--has-footer');   // grid modes add a row only when needed
  // handleKey: add `if (e.target !== e.currentTarget) return;` (G-DEV-3)
  return (
    <div className={classes.join(' ')} /* role/tabIndex/onClick unchanged */>
      <div className="tile__header">{/* icon, label, meta, pill + dot (CSS shows one) */}</div>
      {slotted ? (
        <>
          <div className="tile__primary">{primary}</div>
          {flex && <div className="tile__flex">{flex}</div>}
          {footer && <div className="tile__footer">{footer}</div>}
        </>
      ) : (
        <div className="tile__body">{children}</div>
      )}
    </div>
  );
};
```

```css
/* components.css, replacing 119-132 and 266-276 */

/* Pane: one per grid cell, rendered by DashboardGrid inside .grid-tile. Named
   container, so nested containers never capture pane queries. Size containment
   is safe here because RGL gives .grid-tile explicit px. NOT safe on .tile or
   .tile__body: tiles also render in modals, /entity and /components with auto
   height and would collapse (G-COMP-7). */
.pane { container: pane / size; height: 100%; }

.tile {
  display: flex;
  flex-direction: column;
  gap: var(--pane-gap);
  padding: var(--pane-pad-y) var(--pane-pad-x);
  /* background, border, radius, status stripe and min-height unchanged */
}

/* Legacy body (unmigrated tiles). Notes to self: auto margins center the group
   when it fits and resolve to 0 when it overflows, so overflow is cut at the
   bottom, never the top. Works on iPadOS 15, unlike `safe center` (Safari 17.6).
   Do not start-align legacy bodies: that merges the two empty bands into one
   (about 280px under ValueTile at 6x12). Lists override with flex-start (R3). */
.tile__body {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  overflow: hidden;
}
.tile__body > :first-child { margin-top: auto; }
.tile__body > :last-child { margin-bottom: auto; }

.tile__primary { flex: none; min-width: 0; }

.tile__flex {
  flex: 1 1 0;          /* the only slot that grows */
  min-width: 0;
  min-height: 48px;     /* auto-height contexts (modal, /components) */
  display: flex;
  flex-direction: column;
}
.tile__flex:empty { display: none; }  /* safety net if a slot renders null */
.grid-tile .tile__flex { min-height: 0; } /* inside a real pane, let it shrink */

.tile__footer {
  flex: none;
  margin-top: auto;     /* pinned to the bottom even without a flex slot */
  display: flex;
  gap: var(--space-1);
}
.tile__footer :is(button, [role='button']) { min-height: var(--touch-min); }

/* Grid areas only take effect when a mode switches the tile to display: grid. */
.tile--slotted > .tile__header { grid-area: head; }
.tile--slotted > .tile__primary { grid-area: primary; }
.tile--slotted > .tile__flex { grid-area: flex; }
.tile--slotted > .tile__footer { grid-area: foot; }

/* Side layout (Tank): visual left, primary right. */
.tile--side {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'head head' 'flex primary';
  column-gap: var(--space-3);
}
.tile--side.tile--has-footer {
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas: 'head head' 'flex primary' 'foot foot';
}
.tile--side > .tile__primary {
  align-self: center;
  container-type: inline-size;   /* hero fit measures the column */
  --fit-inset: 0px;              /* the column has no pane padding */
}

/* Class steps. Base values are the compact (S) look, so modals, /components and
   old WebViews get compact. Selectors mirror PANE_BREAKS via data-pane-*. */
.tile {
  --pane-pad-y: var(--space-2);
  --pane-pad-x: var(--space-3);
  --pane-gap: var(--space-1);
  --hero-step: var(--hero-short);
  --fit-inset: calc(2 * var(--pane-pad-x));
}
.grid-tile[data-pane-h='regular'] .tile { --pane-gap: var(--space-2); --hero-step: var(--hero-regular); }
.grid-tile[data-pane-h='tall'] .tile {
  --pane-pad-y: var(--space-3); --pane-pad-x: var(--space-4);
  --pane-gap: var(--space-2); --hero-step: var(--hero-tall);
}

/* S: no room for a flex slot. JS mirrors this in allowsFlex(), so hidden slots never fetch. */
.grid-tile[data-pane='S'] .tile--slotted > .tile__flex { display: none; }

/* W strip: primary left, flex right, footer joins the row on the right. */
.grid-tile[data-pane='W'] .tile--slotted.tile--stack {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) auto;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'head head head' 'primary flex foot';
  column-gap: var(--space-4);
}
/* L split: primary column left, flex right, footer row at the bottom. */
.grid-tile[data-pane='L'] .tile--slotted.tile--stack {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'head head' 'primary flex';
  column-gap: var(--space-4);
}
.grid-tile[data-pane='L'] .tile--slotted.tile--stack.tile--has-footer {
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas: 'head head' 'primary flex' 'foot foot';
}

/* Narrow (< 200px): compact mode (R5). */
.tile__dot { display: none; }
.grid-tile[data-pane-w='narrow'] .tile__meta,
.grid-tile[data-pane-w='narrow'] .tile__pill { display: none; }
.grid-tile[data-pane-w='narrow'] .tile__dot { display: block; }
.tile__label { flex: 1 1 auto; min-width: 40%; } /* label wins over pill and meta */
```

The `2fr 3fr` split for L is my default, not a measured value; types can override it. The pill also drops `flex-shrink: 0` (`components.css:237`) so it can ellipsize before the label does.

### 5.6 Scaling rules, tokens and the hero

| Element | Rule | Why |
|---|---|---|
| Header (label, icon, pill), status stripe, borders | fixed | the row of headers is the grid's rhythm |
| List row height, chip and preset size | fixed | rows that stretch look emptier, not fuller |
| Control hit area | fixed per pointer: `--touch-min` 32px fine, 44px coarse | wall tablet |
| Padding, slot gap | stepped by height class | |
| Hero value | stepped by height class, fitted to width; solo hero grows with height | R6 |
| Visual (tank, gauge, ring, trend) | fills the flex slot; center text scales with a chart-local container | |
| Number of secondary items (forecast days, attributes, rows) | stepped by class | R4 |

**Resolved (containers for type).** The typography review put an inline-size container on `.tile` and a size container on `.grid-tile > .tile > .tile__body`. The architecture review put one size container on a `.pane` wrapper. I chose `.pane`: a body container cannot reach the header (the header is its sibling), and with layout switches on attributes, header compact mode no longer needs a container query.

**Resolved (hero sizes).** The typography review's continuous clamp (22 to 56px, fallback 30px) and the architecture review's steps (24/28/36/44px) are merged: stepped sizes per height class from attributes (every engine), refined by fit-to-width and a fluid solo hero inside `@container pane`. Step values: 30px (short; equal to `--fs-value-lg`, the typography fallback and inside the composition review's 28 to 32px for S in Direction A), 36px (regular), 44px (tall), max 56px. Direction B values: about 40/48/64, max 72px.

Tokens (`src/styles/tokens.css`; PR5 changes values, not names). `--canvas-scale` replaces both `--ui-scale` (typography review) and `--realm-scale` (device review): one variable.

```css
:host {
  /* Notes to self: rem does NOT work here, it resolves against HA's <html>.
     --canvas-scale is written by JS on the host element (5.11). Never override it
     on a descendant: the --fs-* tokens are computed on :host. */
  --canvas-scale: 1;

  /* Chrome sizes (do not grow with the pane) */
  --fs-micro:   calc(11px * var(--canvas-scale)); /* floor: meta, ages, chart labels */
  --fs-caption: calc(12px * var(--canvas-scale)); /* stat labels, chips */
  --fs-label:   calc(12px * var(--canvas-scale)); /* pane label. [B] 13px */
  --fs-body:    calc(14px * var(--canvas-scale)); /* notifications, calendar, digest */
  --fs-title:   calc(15px * var(--canvas-scale)); /* section headers. [B] 17px */

  /* Data sizes */
  --fs-value-sm: calc(15px * var(--canvas-scale));
  --fs-value:    calc(20px * var(--canvas-scale));
  --fs-value-lg: calc(30px * var(--canvas-scale)); /* primary in multi-part panes */
  --fs-hero-min: calc(22px * var(--canvas-scale)); /* 22, not 28: phone halves and Tank must fit */
  --fs-hero-max: calc(56px * var(--canvas-scale)); /* [B] 72px */
  --hero-short:   var(--fs-value-lg);                 /* S, W. [B] about 40px */
  --hero-regular: calc(36px * var(--canvas-scale));   /* M, L. [B] about 48px */
  --hero-tall:    calc(44px * var(--canvas-scale));   /* T, XL. [B] about 64px */
  --unit-gap: 0.2em;                                  /* 0 for % and bare degree */

  /* Faces. Share Tech Mono ships ONE weight: never ask it for 700 (G-TYPE-7). */
  --font-hero: var(--font-mono);  /* [B] var(--font-body); tabular-nums already on :host */
  --hero-weight: 400;             /* [B] 600; add Barlow 500 and 700 to the font request */

  /* Tracking: three values replace twelve */
  --track-none: 0;
  --track-caps: 0.06em;       /* [A] uppercase labels */
  --track-caps-wide: 0.14em;  /* [A] section headers, nav */

  --icon-inline: calc(14px * var(--canvas-scale));
  --icon-header: calc(16px * var(--canvas-scale));

  /* Text vs stroke grays, split so the contrast fix does not brighten the wind
     ring, sun arc and avatar borders (G-TYPE-6). */
  --text-faint: #808ca4;   /* 5.31 on low, 4.99 container, 4.61 high */
  --stroke-faint: #6b7791; /* today's faint; non-text only (3.47 to 4.27) */
  --on-surface-faint: var(--text-faint); /* migration alias, remove later */
  --on-surface-dim: #4a5468;             /* 2.36: NON-TEXT ONLY */

  /* Activity channel: TileStatus 'info' is renamed 'active'. Same hex. */
  --status-active: #0ea5e9;
  --status-active-bg: rgba(14, 165, 233, 0.12);
  --status-active-border: rgba(14, 165, 233, 0.3);
  --status-info: var(--status-active); /* migration alias */

  /* Mode colors: setpoint numeral and mode glyph ONLY, never bar or pill.
     heat is 11 deg of hue from warn and cool is the same hue as active. */
  --mode-heat: #fb923c;
  --mode-cool: #38bdf8;

  --edit: #f59e0b; /* edit mode gets its own name (same amber for now) */

  /* Series: aliases of today's hexes, charts look identical */
  --series-1: #22c55e;
  --series-grid: #0ea5e9;
  --series-solar: #f59e0b;
  --series-battery: #22c55e;
  --series-home: #22d3ee;
  --series-down: #0ea5e9;
  --series-up: #f59e0b;    /* owner's call (D10): #a78bfa */
  --series-light: #f59e0b;
  --series-sun: #f59e0b;

  --touch-min: 32px;
}
@media (pointer: coarse) {
  :host { --touch-min: 44px; }
}
```

Rebuild the `--type-*` shorthands from these. Keep `--type-display` for page titles; retire `--type-headline`.

The hero (`src/components/pane/Hero.tsx`):

```tsx
export const Hero: FC<{ value: string; unit?: string; sub?: ReactNode; tone?: TileStatus; word?: boolean }> =
  ({ value, unit, sub, tone, word }) => (
  <div className={word ? 'hero hero--word' : 'hero'}>
    <div className="hero__line">
      {/* --chars drives the fit-to-width rule. React sets custom properties without px. */}
      <span className={`hero__num hero__num--${tone ?? 'plain'}`} style={{ '--chars': value.length } as CSSProperties}>
        {value}
      </span>
      {unit && <span className="hero__unit">{unit}</span>}
    </div>
    {sub && <div className="hero__sub">{sub}</div>}
  </div>
);
```

```css
.hero__line { display: flex; align-items: baseline; gap: var(--unit-gap); min-width: 0; }
.hero__num {
  font-family: var(--font-hero);
  font-weight: var(--hero-weight);
  line-height: 1;
  white-space: nowrap;
  font-size: var(--hero-step);  /* every engine: stepped by data-pane-h */
}
.hero__unit {                    /* inside .hero__line so em means hero size */
  font-size: max(var(--fs-caption), 0.5em); /* [A] about 0.55em, [B] about 0.45em */
  color: var(--on-surface-muted);
  text-transform: none;          /* kW stays kW */
}
.hero__sub { font-size: var(--fs-caption); color: var(--on-surface-muted); margin-top: var(--space-1); }

/* Refinement where container queries exist (Chromium 105+, Safari 16+).
   Notes to self: cq units ONLY inside @container pane. Outside a pane they fall
   back to viewport units and blow up in modals. Mono digits are about 0.6em wide,
   so N chars need N * 0.6em; 28px is the unit allowance. If Direction B moves the
   hero to a proportional font, re-measure the 0.6 factor. */
@container pane (width > 0px) {
  .hero__num {   /* fit to width: shrink long values instead of clipping ('47.(' on phones) */
    font-size: clamp(var(--fs-hero-min),
      calc((100cqi - var(--fit-inset) - 28px) / (var(--chars, 4) * 0.6)),
      var(--hero-step));
  }
  .tile--solo .hero__num {   /* no flex content: grow with height, still bounded by fit */
    font-size: clamp(var(--fs-hero-min),
      min(calc((100cqi - var(--fit-inset) - 28px) / (var(--chars, 4) * 0.6)),
          calc((100cqh - 36px) * 0.5)),
      var(--fs-hero-max));
  }
  .hero--word .hero__num {   /* state words (Closed, Unavailable) may go below the hero floor */
    font-size: clamp(var(--fs-caption),
      calc((100cqi - var(--fit-inset)) / (var(--chars, 6) * 0.6)),
      var(--hero-step));
  }
}
```

Expected at 1368 (Direction A): S and W hero 30px; M and L 36px; T and XL 44px; a solo S hero about 34px; a solo M hero 56px; an S at 175px with "47.0" stays 30px (fit-to-width gives (175 - 24 - 28) / (4 x 0.6) = 51px, clamped to `--hero-step`; at that width it shrinks only values of 7+ characters; Tank's side column has its own container). Hero sizing fixes hierarchy, not fill: a 56px hero in XL still leaves about 234px below it without flex content (R2 puts all of it below; ClockTile shows the centered version today with emptyBottom 128).

Apply the hero to the single-value panes: Value, Status, Alarm, Toggle, Trash, Countdown, Clock. Multi-part panes (Weather, Thermostat, Mailbox, Beehive, Generator, UDM) use `--fs-value-lg` for their primary number and `--fs-value` for the rest. Gauge and ring looks size their value from the dial; Tank sizes it from its side column.

**Chart-local containers** (scoped to real panes). Remove `max-height: 200px` (`components.css:468, 650`) and `max-width`/`max-height: 160px` (`718-719`). Make the chart wrappers size containers only inside a pane: on /components the gauges, donuts and tanks sit in an auto-height grid (`ComponentsDemo.tsx:571-601`) and would collapse to zero.

```css
@container pane (width > 0px) {
  .gauge-tile, .donut-tile, .tank-tile { container-type: size; }
  .gauge-tile__value, .donut-tile__value { font-size: clamp(16px, 16cqmin, 56px); }
}
```

Gotchas: cq units cannot be bound to a named container; they resolve against the nearest container with the right axis, so do not add `container-type` between `.pane` and a hero unless you mean to. ClockTile's own container (`components.css:1195`) sizes against the clock body; when Clock migrates, recompute its 38cqh/14cqh factors against the pane (which includes the header), and fix the false fallback comment at `components.css:1184-1186` (a fallback must come first; a browser without cq units drops the whole cq declaration). `@property` is not applied from shadow-root stylesheets: never depend on registered custom properties. Verify `(width > 0px)` container range syntax once in WebKit if an iPad is in use.

### 5.7 Flex slots

Every type declares `grows`. Shared slot components live in `src/components/pane/`. **The tile decides whether it has flex content** and passes `flex` only when it does.

| Kind | Component | Behavior by class |
|---|---|---|
| trend | `<TrendSlot data tone/>` | area plus line filling the slot; min/max tick labels at T and XL |
| list | `<ListSlot rows rowPx render/>` | fixed-height rows; "+N more" when rows exceed what fits; a second line per row at T; two columns at L |
| attrs | `<AttrSlot items/>` | label/value grid: 2 items at M, 4 at T, 6 at L and XL |
| visual | the tile's own SVG in a chart-local container | fills the slot |
| forecast | the tile's own row | 3 days narrow, 5 regular, 7 wide (render 7, hide extras by class) |
| hero | none | `.tile--solo` fluid hero |
| none | none | type is capped (R4) |

```tsx
// src/components/pane/TrendSlot.tsx
// Pure renderer: the tile owns the data, so it can skip the slot entirely when
// there are fewer than 2 points. Reuses the existing sparkline classes (area +
// line, non-scaling stroke, components.css:787-831), which the owner likes.
// Path building is extracted from SparklineTile.tsx:65-82.
export const TrendSlot: FC<{ data: number[]; tone?: TileStatus }> = ({ data, tone = 'active' }) => {
  const d = toPaths(data, 100, 40);
  return (
    <svg className={`sparkline-tile__svg sparkline-tile__svg--${tone} trend`} viewBox="0 0 100 40"
         preserveAspectRatio="none" aria-hidden>
      <path className="sparkline-tile__area" d={d.area} />
      <path className="sparkline-tile__line" d={d.line} />
    </svg>
  );
};
// .trend { flex: 1; height: auto; min-height: 0; }  overrides the fixed 30px
```

```tsx
// src/components/pane/ListSlot.tsx
// Rows never stretch. The slot measures itself (one ResizeObserver per list, not
// per pane) and shows "+N more" instead of clipping mid-row.
// CSS: .list-slot { flex: 1; min-height: 0; overflow: hidden; }
// Without that the slot sizes to its own content and the measurement feeds back into itself.
export function ListSlot<T>({ rows, rowPx = 32, render }: { rows: T[]; rowPx?: number; render: (r: T) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const h = useElementHeight(ref); // new small hook
  const fit = h ? Math.max(1, Math.floor(h / rowPx)) : rows.length;
  const shown = rows.length > fit ? rows.slice(0, fit - 1) : rows;
  return (
    <div ref={ref} className="list-slot">
      {shown.map(render)}
      {rows.length > shown.length && <div className="list-slot__more">+{rows.length - shown.length} more</div>}
    </div>
  );
}
```

ValueTile as the reference migration:

```tsx
const pane = usePaneSize();
const wantTrend = isNumeric && allowsFlex(pane);
const trend = useHistory(wantTrend ? entityId : '', TREND_POINTS); // '' = no fetch; hook always called
return (
  <BaseTile label={friendly} status={status} icon={icon} onClick={() => setOpen(true)}
    primary={<Hero value={display} unit={unit} />}
    flex={wantTrend && trend.length >= 2 ? <TrendSlot data={trend} tone={status} /> : undefined} />
);
```

Check that `useHistory` and the store treat `''` as a no-op before relying on this; today they would call the provider with an empty id.

List row heights (Direction A; B adds 8px): desktop 28px read-only, 32px tappable; tablet and phone 32 and 44; TV 44 and 48 with a visible focus ring.

### 5.8 Registry metadata

```ts
// src/edit/types.ts
// Notes to self: rows per cell. Direction B option (D3): 5. Everything below derives from it.
export const CELL_H = 4;
export type SizeClass = 'S' | 'M' | 'T' | 'W' | 'L' | 'XL' | 'BAND' | 'BANNER' | 'HEADER';
export const SIZE: Record<SizeClass, { w: number; h: number }> = {
  S: { w: 3, h: CELL_H },  M: { w: 3, h: 2 * CELL_H },  T: { w: 3, h: 3 * CELL_H },
  W: { w: 6, h: CELL_H },  L: { w: 6, h: 2 * CELL_H },  XL: { w: 6, h: 3 * CELL_H },
  BAND: { w: 12, h: CELL_H }, BANNER: { w: 12, h: 2 * CELL_H }, HEADER: { w: 12, h: 2 },
};
export type FlexKind = 'trend' | 'list' | 'attrs' | 'visual' | 'forecast' | 'hero' | 'none';

export interface PaneSizeSpec {
  sizes: readonly SizeClass[]; // designed classes; the editor snap (5.9) and look switcher offer only these
  default: SizeClass;          // used by Add and by the PR4 entity-first drop
  grows: FlexKind;             // what fills the flex slot
  phone: 'half' | 'full';      // width when reflowed to 6 or 4 columns
  // Classes that are only truthful when an optional slot is bound (R4), e.g. Clock
  // W and L need the sun or weather block beside the time. Offered only while bound.
  sizesWhen?: readonly { slot: string; add: readonly SizeClass[] }[];
}

// Notes to self: once C19 merges types into looks, sizes belong to the LOOK, not
// the type (Generator's tank look is M, its default look S and W; Sankey's ribbon
// look is L and XL, its list and summary looks S and M). Single-look types keep
// only `size`; merged panes also fill `looks`, and the active look's spec wins.
export type LookId = string; // 'number' | 'trend' | 'arc' | 'ring' | 'tank' | 'bar' | ...

export interface TileMeta {
  // ...existing fields
  size: PaneSizeSpec;                         // the type's default look
  looks?: Readonly<Record<LookId, PaneSizeSpec>>;
  /** @deprecated read SIZE[size.default].w */ defaultColSpan?: number;
  /** @deprecated read SIZE[size.default].h */ defaultRowSpan?: number;
}

// What the editor offers for one pane: its look's classes plus any conditional ones
// whose slot is bound in the pane's props.
export function offeredSizes(spec: PaneSizeSpec, isBound: (slot: string) => boolean): SizeClass[] {
  const extra = (spec.sizesWhen ?? []).filter((c) => isBound(c.slot)).flatMap((c) => c.add);
  return [...new Set([...spec.sizes, ...extra])];
}
```

**Resolved (registry shape).** The architecture review's `min/default/max/hSteps` and the composition review's `sizes/defaultSize` are merged into a class list: min and max fall out of the list, HeaderTile is `sizes: ['HEADER']`, and the device review's per-type phone width becomes `phone`. The device review's `minPx` for band reflow waits for C31. A static `sizes` per type cannot express look- or slot-dependent classes (Value's trend look, Generator's tank look, Sankey's list looks, Clock's W and L), hence `looks` and `sizesWhen`. For Clock the simpler fix is to default its sun slot to `sun.sun` (part of HA's default_config, so present on nearly every install): W and L are then always valid, and `sizesWhen` only matters on an install without it. Classes marked "after Cn" in 7.10 join `sizes` when that change ships.

Switch the readers at `tileCommands.ts:17-18` and `sampleLayouts.ts:39-40, 510-511`. Fix the stale comments: `types.ts:66-67` ("2 grid rows"), `types.ts:84-90` (a row is 28px, so the presets are 76/132/188/272/384px), `types.ts:92` ("140px" is really 188px), `Inspector.tsx:175` ("rows of 20px"), `sampleLayouts.ts:335` (points to WIKI 11.5; the rules are in 10.7). Per-type `sizes`, `default`, `grows`, `phone`, look family and the interim default are in the registry spec table (7.10). Registry sanity test: `default` is in `sizes`, every class in `sizes` and `sizesWhen` exists in `SIZE`, and every look's spec passes the same checks.

A look switch (PR4) keeps the current class if the new look supports it, otherwise proposes a class change. On an entity-first drop, the target slot's class picks the look.

### 5.9 Editor snapping and resize

RGL 2.4 applies grid constraints (`gridBounds`, `minMaxSize`) first and per-item constraints last, so the snap must re-apply the right-edge bound itself. While resizing, the tile follows the pointer and the **placeholder** shows the snapped size; on release the tile jumps to it.

```ts
// src/layout/snap.ts
import type { LayoutConstraint } from 'react-grid-layout/core';
import { SIZE, type SizeClass } from '../edit/types';

// Grammar widths (R16). The resize snap below picks whole classes; W_STEPS is for
// Tidy sizes (5.12) and the template lint.
export const W_STEPS = [3, 6, 12] as const;

type Cls = { w: number; h: number };
// Width counts 4x: one width step (3 columns) changes the pane far more than one row.
const dist = (s: Cls, w: number, h: number) => Math.abs(s.w - w) * 4 + Math.abs(s.h - h);

// Notes to self: snap to a whole (w, h) PAIR from the type's classes. Snapping width
// and height separately offers their cross product: Clock [S, M, XL] could land on
// 3x12 (T) or 6x4 (W), Status [S, M, W] on 6x8 (L), anything with a 12-wide class on 9.
// Ties go to the larger area: never cut content to save a row.
export function nearestClass(opts: readonly Cls[], w: number, h: number): Cls | null {
  if (!opts.length) return null;
  return opts.reduce((best, s) => {
    const d = dist(s, w, h), bd = dist(best, w, h);
    return d < bd || (d === bd && s.w * s.h > best.w * best.h) ? s : best;
  });
}

// freeWidth(): true while Alt/Option is held. Track it in a ref from the resize
// start event (I'm not sure RGL 2.4 passes the event to constraints; a ref set in
// onResizeStart and cleared in onResizeStop avoids depending on that).
// `classes` = offeredSizes(...) for this pane (5.8), so look and slot rules apply.
export function snapToClasses(classes: readonly SizeClass[], freeWidth: () => boolean): LayoutConstraint {
  const all = classes.map((c) => SIZE[c]);
  const minW = Math.min(...all.map((s) => s.w)), maxW = Math.max(...all.map((s) => s.w));
  return {
    name: 'realm:snapToClasses',
    // Runs AFTER gridBounds, so re-apply the right edge. Only the 'se' handle is
    // enabled, so item.x is fixed during a resize.
    constrainSize: (item, w, h, _handle, { cols }) => {
      const room = cols - item.x;
      if (freeWidth()) {
        // Width stays free inside the type's range and the right edge; height comes
        // from the class whose width is nearest (then nearest height).
        const fw = Math.min(Math.max(w, Math.min(minW, room)), Math.min(maxW, room));
        const dw = Math.min(...all.map((s) => Math.abs(s.w - fw)));
        const s = nearestClass(all.filter((s) => Math.abs(s.w - fw) === dw), fw, h)!;
        return { w: fw, h: s.h };
      }
      const s = nearestClass(all.filter((s) => s.w <= room), w, h);
      // No class fits right of x (for example x = 10 with a 3-wide minimum): keep the
      // current size instead of inventing a 2-wide pane.
      return s ? { w: s.w, h: s.h } : { w: item.w, h: item.h };
    },
  };
}
```

DashboardGrid gets a `sizeSpec?: (item: GridItem) => readonly SizeClass[] | undefined` prop (the registry side resolves the active look and calls `offeredSizes`), following the existing `tileName` pattern, so the grid stays registry-agnostic. In edit mode, `displayLayout` adds `minW/minH/maxW/maxH` (react-resizable then clamps the raw drag) and `constraints: [snapToClasses(classes, ...)]` to each item. Show a size badge from `onResize` ("M, 3x8, 216px"). RGL does not clamp saved items on load, so off-grammar items render as saved until resized.

Editor follow-ups in the same PR:

- Inspector (`Inspector.tsx:160-188`): replace `COL_SPAN_PRESETS`/`ROW_SPAN_PRESETS` with class buttons for the type's `sizes`, labeled in plain words with px ("Small, 336 x 104"), never "rows of 20px".
- `resizeTileBy` (`dashboardStore.ts:342-347`): step to the next allowed class.
- Replace `MIN_W`/`MIN_H` (`dashboardStore.ts:34-35`) with the type's smallest class.
- Coarse rows option (`ROW_HEIGHT 48`, which renders every even fine height exactly and would make the steps the grid itself): revisit when PR4 rebuilds the editor. It needs a LAYOUT_VERSION 6 migration that halves y and h. Recommendation: snap now.

### 5.10 Reflow and breakpoints

```ts
// src/layout/grid.ts (edit the existing constants at grid.ts:33-38; shape illustrative)
// Container widths, not viewport. md starts at 900 (was 720), so a 768 portrait
// tablet (736 container) gets 6 columns: two-up S panes at 364px instead of
// 178px quarters that clip (G-COMP-5). lg stays at 1024 until minPx exists (C31).
export const BREAKPOINTS = { lg: 1024, md: 900, sm: 480, xs: 0 } as const;
export const COLS = { lg: 12, md: 8, sm: 6, xs: 4 } as const;
```

- **md (8 cols, 900 to 1023):** grammar widths map exactly in `scaleWidth` (3 to 2, 6 to 4, 12 to 8). Reflow keeps S-over-S stacks.
- **sm (6 cols, 480 to 899) and xs (4 cols):** `scaleWidth` already sends w3 to half width and w6+ to full width. Use the registry `phone` hint (passed as a callback, like `tileName`) to send `full` types full width even when canonical w3. New at xs: XL drops from 3 cells to 2 (`h = 2 * CELL_H`).
- **Fill-to-flush post-pass** (device review; simulated against all three templates: hole cells at 8 cols go from 271, 141 and 30 to 0, 0 and 0; page height unchanged). Run after `reflow()` whenever cols < 12. Known downside: it can create sparse full-width orphans; on grammar templates at md it does nothing, but it closes holes in user layouts.

```ts
// Run after reflow() whenever cols < 12. Widens each wrapped row so it ends
// flush at the right edge instead of leaving dead columns.
export function fillRows<T extends GridItem>(items: readonly T[], cols: number): T[] {
  const out = items.map((it) => ({ ...it }));
  const rows = new Map<string, T[]>(); // same top row + same height = one visual row
  for (const it of out) rows.set(`${it.y}:${it.h}`, [...(rows.get(`${it.y}:${it.h}`) ?? []), it]);
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x);
    // Only rows that are one contiguous run from column 0 (stacked side columns are skipped).
    if (row[0].x !== 0 || row.some((t, i) => i > 0 && t.x !== row[i - 1].x + row[i - 1].w)) continue;
    const end = row[row.length - 1].x + row[row.length - 1].w;
    const spare = { x: end, y: row[0].y, w: cols - end, h: row[0].h };
    if (spare.w <= 0 || out.some((o) => !row.includes(o) && collides(o, spare))) continue;
    for (let i = 0; i < spare.w; i++) row[i % row.length].w += 1; // hand out left to right
    let x = 0;
    for (const t of row) { t.x = x; x += t.w; }
  }
  return out;
}
```

**Resolved (breakpoints).** The device review proposed md from 600 and retiring the 6-column sm layout. I kept sm and raised md to 900 instead (composition review): at 768 portrait, six columns give 364px panes that hold their content, while eight give 178px panes that clip. Phone-specific heights from the device review (h3 chips, h5 to h12 per type) are not adopted: they break the 4/8/12 heights, and the grammar's S (104px) already suits phone chips; the device review's per-type half/full table is adopted as the `phone` field (reproduced in the 7.10 phone column). Band reflow with `minPx` and an lg guard at 960 wait for C31.

### 5.11 Device profiles, canvas scale and touch

| Profile | How chosen | Columns | Canvas scale | Chrome |
|---|---|---|---|---|
| desktop | default | by breakpoint | 1; above a 1680px viewport, clamp(1, containerW / 1368, 1.33) in view mode; max-width 1400px x scale | full; top bar aligned to the content column |
| wall | forced on the device only | by breakpoint, on effective width | 1.15 only while the effective width stays at or above 1024 (containerW / 1.15 >= 1024), else 1; wall role tokens always | kiosk (32px strip or hidden) plus a 44px HA menu button; optional fit-to-screen |
| phone | effective container under 600px | by breakpoint (sm or xs) | 1 plus phone role tokens | one-row top bar with a 44px HA menu button; collapsible sections |
| tv | forced on the device only | 12 always | innerWidth / 1024 (about 3m) or / 1200 (about 2m) | none; display-only, no scroll |

```ts
// src/layout/canvasScale.ts
// Notes to self: one number per device. JS multiplies ROW_HEIGHT and GRID_MARGIN
// by it and writes --canvas-scale and data-profile on the host element, so
// :host([data-profile='tv']) and every calc(Npx * var(--canvas-scale)) token see it.
// Not CSS zoom: RGL drag math under zoom is unverified, and legacy zoom (Chrome
// before 128) behaves differently on old wall-tablet WebViews.
export type Profile = 'desktop' | 'wall' | 'phone' | 'tv';

export function detectProfile(containerW: number): Profile {
  // Wall and TV are never inferred: a phone in landscape is pointer:coarse and
  // 812px wide, and a 2560 monitor looks like a TV to CSS.
  const forced = localStorage.getItem('realm.profile') as Profile | null;
  return forced ?? (containerW < 600 ? 'phone' : 'desktop');
}

export function canvasScale(p: Profile, viewportW: number, containerW: number, editing: boolean): number {
  if (editing) return 1;                       // until drag at scale is verified
  // 1024, not 960: at /960 the effective grid is about 928px, w6 = 6 x 70 + 5 x 8 = 460
  // base px, under the 480 wide threshold, so every 6-wide pane classified M or T and
  // the W strip and L split never rendered on a TV. At /1024 the grid is about 992
  // and w6 is 492, the md W case already tested. Measure innerWidth on the actual TV.
  if (p === 'tv') return viewportW / 1024;
  // Breakpoints read containerW / scale. A 1024x768 wall tablet (992 container) at
  // 1.15 would read 863 and drop to sm (6 columns, half-width panes), so scale only
  // when the effective width stays lg; the wall type floors come from the wall role
  // tokens, which do not move breakpoints.
  if (p === 'wall') return containerW / 1.15 >= 1024 ? 1.15 : 1;
  if (p === 'desktop' && viewportW > 1680) return Math.min(1.33, Math.max(1, containerW / 1368));
  return 1;
}
```

**Resolved (large displays).** The composition review removed the 1400px cap and scaled up to 2x by grid width; the device review scaled desktop only above 1680px to at most 1.33 and made TV an explicit profile. I chose the device review's version: a 2560 desk monitor viewed at arm's length does not need double-size type, and width cannot tell a 1080p TV from a 1920 laptop. The desktop upper bound is an owner call (D7). Breakpoints read the effective width (container / scale), except TV, which forces 12 columns. Ship canvas scaling together with the token migration (C24), or bigger panes look emptier.

Role-token floors per profile (base px, multiplied by the canvas scale; from the device review, desktop row updated to the typography tokens):

| Role | desktop | wall | phone | tv (effective px) |
|---|---|---|---|---|
| `--fs-label` | 12 | 13 (A: 14) | 12 | 17 (A: 18) |
| `--fs-micro` (pill, meta, chart labels) | 11 | 12 | 11 | 14 |
| `--fs-body`, list rows | 14 | 15 | 14 | 19 |
| `--fs-value` | 20 | 20 to 24 | 17 | 24 |
| hero (one per pane) | 30 to 56 | 48 to 60 | about 26 to 28 | 34 |

Basis: about 16 arcmin cap height for reading at distance (the device reviewer cited ANSI/HFES 100 from memory). Wall: 48px is about 13 arcmin and 60px about 16 at 1.5m on a 10in 1280-wide tablet. The wall device is not pinned: G-DEV-7 and 7.8 analyze a 1024x768 tablet, which runs at scale 1 under the rule above, so its wall floors render at their base values on a different screen size than this basis assumes (open check, 5.15). TV: on a 55in 1080p screen (about 0.63mm per device px) at /1024 (scale 1.875), a 16px effective label is 30 device px, about 19mm; with a cap height of about 0.7em (the ratio the original /960 math implies) that is about 15 arcmin at 3m, so the tv column is the /960 values rescaled by 1024/960 (17px label, about 16 arcmin). Tune on the real screens.

TV rules: author boards in effective px at about 12 x 16 rows; 6 to 9 panes per board; text panes at w6 or wider (at /1024 w3 is 242 effective px, the md S width, and w6 is 492, so 6-wide panes classify W, L or XL); controls render read-only; the status border scales (2px becomes 4px); add slow pixel shift or night dimming only if the panel is OLED.

Wall rules: kiosk chrome set explicitly; compact section headers; the first screen ends on a band boundary. Optional `fit: 'screen'` view flag: `rowHeight = floor((availH / scale - padTop - padBottom - (R - 1) * margin) / R)` with `R = bottomOf(layout)`, applied only when the result is 16 or more (clamp at 48).

Touch and input (direction-neutral):

```css
/* Coarse pointers get 44px hit boxes and 8px gaps. */
@media (pointer: coarse) {
  .thermo-tile__btn, .thermo-tile__adj, .air-tile__preset, .vehicle-tile__btn,
  .blinds-tile__btn, .curtain-tile__btn, .speedtest-tile__run, .button-tile__btn,
  .setpoint-tile__btn, .timer-tile__btn, .tile-modal__close { min-height: 44px; min-width: 44px; }
  .thermo-tile__btns, .air-tile__presets, .vehicle-tile__controls, .blinds-tile__controls { gap: 8px; }
  .blinds-tile__slider, .curtain-tile__slider { height: 44px; }
  .blinds-tile__slider::-webkit-slider-thumb,
  .curtain-tile__slider::-webkit-slider-thumb { width: 28px; height: 28px; margin-top: -11.5px; } /* (5px track - 28px) / 2 */
  .blinds-tile__slider::-moz-range-thumb,
  .curtain-tile__slider::-moz-range-thumb { width: 28px; height: 28px; }
  .tile--clickable:active { transform: none; } /* stop the whole pane nudging when an inner control is pressed */
}
/* Hover sticks after a tap on touch screens: move all 73 :hover rules inside this. */
@media (hover: hover) { /* .tile--clickable:hover { ... } etc. */ }
```

- Open details on coarse pointers with a dedicated 44px details button at the header's right edge, not the whole pane or the 14px header strip (`components.css:179-185`).
- Segmented rows (thermostat mode, fan, purifier presets) that cannot fit at 44px on one line collapse to one current-value button that opens a picker sheet.
- Modal: `max-height: 85dvh` with an `85vh` fallback; full-screen sheet under 600px.
- HA menu: add a `narrow` setter on RealmPanel (`src/main.tsx`, class at :61, beside the hass setter at :71); when narrow is true, and always in phone and wall profiles, show a 44px menu button that dispatches `new Event('hass-toggle-menu', { bubbles: true, composed: true })` (`composed` crosses the shadow root). The event name is from memory; verify on a phone and with HA's "Always hide the sidebar" option.

### 5.12 Migration of saved layouts

- **No automatic geometry rewrite on load.** The layout shape does not change, so no LAYOUT_VERSION bump. Off-grammar panes render whatever render class their px size maps to; data is untouched.
- **Opt-in "Tidy sizes"** in the edit banner, as a pure `proposeSizeFixes(items, specFor)` in `src/edit/sizeFit.ts` (kept out of `model.ts`, which is registry-free):
  1. Split the tab into sections at full-width HeaderTiles (all three templates are built this way).
  2. Snap each pane to the nearest class pair in its look's offered sizes (`nearestClass`, 5.9; ties to the larger), so widths land on 3, 6 or 12.
  3. Snap each stack (panes sharing a column range) so it still sums to the band height.
  4. Shift every pane below the section by the height delta. Use `repairLayout` (`grid.ts:123-160`) only as a final safety net: it re-slots collisions left to right and can move a pane into another column.
  5. Never shrink a pane that currently overflows (WeeklyDigest) or would leave its type's classes.
  6. Show a preview, take an automatic snapshot (existing SNAPSHOTS mechanism), apply as one undo step.
- Leave per-breakpoint `layouts` untouched until they are replaced by per-device overrides (C22).
- Re-cut the templates by hand (C1, C2). This affects new applications of a template only.
- Saved labels: migrate only labels that exactly equal a shipped default to natural case; never touch user-typed labels.

### 5.13 Data prerequisites (before flex slots go wide)

- Make `HassStore.getHistory` a pure cache read. Today a cache miss on a live entity starts a REST fetch whose promise is discarded (`HassStore.ts:191-205`), on every render until the load lands: at least two 24h pulls per pane per state change.
- One raw (timestamp, value) series per entity, resampled per request into **time** buckets. Today the cache key includes the point count (`HassStore.ts:35-37`) and sampling is by row index (`main.tsx:46-54`).
- On state change, append the point instead of clearing the cache (`HassStore.ts:94, 249`); refetch on a TTL of about 10 minutes. Share in-flight promises so three panes on one sensor make one call.
- Extend HassLike (`main.tsx:36-40`) with optional `connection`/`callWS`, `locale`, `config`, `entities` (display_precision, area_id), `areas` and `formatEntityState`. The demo store keeps working because each is optional. I believe `formatEntityState` and `entities` are on the hass object from HA 2023.9; feature-detect at runtime.
- Prefer websocket history (`history/history_during_period` with minimal_response and no_attributes, or `history/stream` for live appends) over REST `history/period`. Add `useStateHistory(entityId)` returning segments for on/off, person and zone timelines; the live provider drops non-numeric states today.
- Weather forecast through `weather/subscribe_forecast` (or `weather.get_forecasts` with a response). The `forecast` attribute read at `WeatherTile.tsx:92` was removed in HA 2024.3; the demo still seeds it (`MockHass.ts:213`).
- Calendar: REST `GET calendars/<entity_id>?start=...&end=...` through `callApi`. Todo: websocket `todo/item/subscribe` or `todo/item/list`. Notifications: `persistent_notification/subscribe`, or keep the custom sensor and say so in setup copy.
- Long-range content (7-day trends, Tank "days left", "last 3 trips") needs recorder statistics (`recorder/statistics_during_period`). Until then, T3 promises only 24h content.
- There may be a related bug at `main.tsx:95` (callApi GET parameters); flagged in passing by a reviewer, not verified in depth.

### 5.14 Regression metrics and tests

- **Unit (vitest):** `classify`/`paneSizeFor` (3x4 on a 1368 grid is S regular; on a 1152 grid still S; the 390 phone half is S narrow; a scaled canvas classifies the same as unscaled; "tv 1920: 6x8 classifies L"); `canvasScale` ("wall at a 992 container keeps 8 or 12 columns, never 6"; wall at a 1248 container gets 1.15 and stays lg); `nearestClass` and `snapToClasses` (ties to the larger area; right-edge clamp: x = 8, requested w 6 gives w 3, or w 4 in free-width mode; x = 10 with a 3-wide minimum keeps the current size; "classes [S, M, XL] dragged to 3x12 snap to M (distances S 8, M 4, XL 12), never T"; "classes [S, M, W] dragged to 6x8 snap to W (S 16, M 12, W 4), never L"; a type with a 12-wide class never lands on w9); `offeredSizes` (a `sizesWhen` class appears only while its slot is bound); `proposeSizeFixes` (sections stay aligned, no overlaps, panes keep their columns); registry sanity; CSS parity (parse `components.css` for the `data-pane` selectors and assert they match `PANE_BREAKS`); history (three concurrent loads make one provider call, getHistory never calls an async provider, appends work, resampling is by time).
- **Playwright `tests/pane-fill.spec.ts`**, reusing the shadow-root pattern from `tests/layout.spec.ts`:
  - Dev-only route `#/__panes?type=X`, registered with `lazy(() => import(...))` inside an `import.meta.env.DEV` branch so the library build drops it. It renders the real DashboardGrid (with `.pane`) with one type at each of its `sizes`.
  - Viewports 1400 (grid 1368), 1184 (grid 1152, HA with the sidebar open), 1024 (md), 768x1024 (sm, portrait tablet) and 390 (narrow). `reducedMotion: 'reduce'`, `page.clock.setFixedTime(...)`.
  - Profile projects (`localStorage` set in an init script before load): `tv` (1920x1080, `realm.profile=tv`), `wall-1024` (1024x768, `realm.profile=wall`, `hasTouch: true`), `wall-1280` (1280x800, `realm.profile=wall`, `hasTouch: true`). Without these, the TV and wall classification problems in 5.11 ship unseen.
  - A WebKit project for this spec only (iPad: container range syntax, auto-margin alignment).
  - `measurePanes()` per `.grid-tile`: visible leaf rects (text via `Range.getClientRects`, svg, img, canvas, buttons, bordered or filled boxes, excluding `.tile` itself); `emptyBottom`; `maxInnerGap`; `fillW`; `overflow` (any rect more than 1px outside the pane, or `scrollHeight > clientHeight + 1` on `.tile__body` or `.tile__flex`, which fixes today's false negatives); the hero's computed font-size.
- **Budgets** with `expect.soft` against `tests/pane-fill.budget.json`, per profile, type, class and width (a tv or wall budget never borrows desktop values). Migrated types: no overflow at any supported class; maxInnerGap <= max(16px, 10% of pane height); emptyBottom <= 16px when the type has a flex slot or footer; fillW >= 0.6 at W only when `grows` is not `none`. Unmigrated types start with their current values.
- **Ratchet:** `UPDATE_PANE_BUDGETS=1` writes measured values (rounded up by 4px) and refuses to loosen an existing budget unless `ALLOW_LOOSEN=1`. Each migrated tile tightens its row.
- **Template pass:** showcase, smart-home-starter and homestead-ops at 1400, 1184, 768 and 390, plus the `tv`, `wall-1024` and `wall-1280` projects, with no overflow; empty-band share budget per template and profile (Showcase estimate about 22% after C1, lower after C17). Record known overflows as budgets (WeeklyDigest, Weather, Heatmap, WeatherRadar). Starting budgets, measured after S0 on 2026-12-24 with `capture.cjs` at 1440 (desktop profile, formula of 2.3, panes only, Camera and Heatmap counted as filled): Showcase 22.4%, Smart Home Starter 35.4%, Homestead Ops 26.8%. Known overflows to record at 390 until C4: Laundry 17px, NAS 14px and Tank 6px sideways; none at 1440, 1184, 1024 or 768.
- Keep contact sheets as CI artifacts for human review; do not pixel-diff them (fonts and animations make that flaky). Move the three capture scripts into the repo next to the spec and point them at the harness route.

### 5.15 Order of work and open checks

| Step | Scope | Ships before PR5? | Direction-dependent? |
|---|---|---|---|
| S0 Layout data | Template re-cut, md 900, fillRows, legacy body anchoring, registry defaults (C1 to C5) | yes | no |
| S1 Anatomy foundation | `.pane` wrapper and selector updates; `paneSize.ts`, PaneContext, data attributes; BaseTile slot props (backward compatible); ROW_HEIGHT/GRID_MARGIN into `grid.ts`; the 5.6 token names with interim Direction A values; fill harness and budgets (C15) | yes | no (token values are interim) |
| S2 Supported sizes | `PaneSizeSpec` for all 60 types (59 measured + HeaderTile; values in 7.10); snapping; Inspector class buttons; keyboard steps; Tidy sizes (C18) | yes | no |
| S3 History plumbing | 5.13 (C16) | yes | no |
| S4 Flex slots | Hero, TrendSlot, ListSlot, AttrSlot; pane-scoped chart containers; remove caps; compact modes; migrate the representative tiles (Value, Presence, Vehicle, AirPurifier, Tank, Weather), then batches, tightening budgets each time (C17) | yes | mechanism no; ships with interim Direction A token values (C15), D12 changes values only |
| PR4 | entity-first editor uses `size.default` and `grows`; the look switcher picks which renderer fills primary + flex and where the primary sits | n/a | no |
| PR5 | token values, direction pass | n/a | yes |

Still to verify on the owner's hardware: the wall tablet's model, CSS viewport and WebView version (container queries need Chromium 105 or Safari 16; the viewport decides whether the wall scale applies, 5.11; this document analyzes 1024x768 in G-DEV-7 and 7.8 but bases legibility on a 10in 1280-wide screen); HA sidebar state per device (it decides the real grid width); HA 2024.3 or newer (forecast attribute absent); `hass-toggle-menu` behavior; TV `innerWidth` and viewing distance (picks /1024 or /1200).

---

## 6. Global findings

Severity: **high** = directly causes the owner's complaint or shows wrong information; **medium** = visible defect or a trap in the obvious fix; **low** = polish or follow-up. Duplicates across reviews are merged; the source areas are noted where a finding combines several.

### 6.1 Composition and sizing (G-COMP)

**G-COMP-1 (high) Fixed compositions are vertically centered, so spare height becomes two empty bands and overflow is cut at the top.**
Evidence: `components.css:266-276`. Content height is constant across sizes: ValueTile 34px at all four captures (L-6x12 maxInnerGap 140, emptyBottom 145; M-3x9 98/103), Generator 66px (L-6x12 gap 125, emptyBottom 128), PresenceList L-6x12 129/130, AirPurifier L-6x12 109/110. About 47 of 59 types match the pattern (emptyBottom > 30 with a gap within 15px of it). Weather S-3x5 and W-6x6 lose the top of the hero icon; Calendar S-3x5 hides its first event above the visible area.
Recommendation: Keep equal heights within a band. Fix in two layers: put every pane on a class it can fill (C1, C2), then make the fixed types size-aware with top-anchored slots and one flex region (C15, C17). Short term, switch the legacy body to auto-margin centering so overflow is cut at the bottom only (C3). Do not simply start-align legacy bodies: that merges the two bands into one band of about 280px under ValueTile at 6x12.

**G-COMP-2 (high) Band heights come from one member's inflated claim, and neighbors inherit the dead space.**
Evidence: Weather's content is 180px at both 336 and 680 wide; with 18px of borders and padding it needs 198px and fits h8 (216px) even at 3 wide with the full 3-day forecast (`sheets/WeatherTile.png`, M-3x9). Showcase gives it 6x11 (300px): Weather is 37% empty, Presence beside it 67% (gap 99, emptyBottom 101). Thermostat needs 197px and sits at 4x13. Area-weighted empty-band share: Showcase 37%, Smart Home Starter 46%, Homestead Ops 38%.
Recommendation: Size every band from measured content height (fit table, 5.2). Weather and Thermostat go to h8; Mailbox, Trash and Generator to S; Vehicle and Beehive default M, S where a band is short (section 7); interim default S (Beehive until C16, Vehicle until C17; 7.10). Replace the WIKI 10.7 table with the fit table. Regenerate registry defaults from measured heights (C1, C2, C5).

**G-COMP-3 (high) No size grammar: 9 heights, 5 widths and 7 gutter positions on one page.**
Evidence: Showcase heights {4,5,7,8,9,10,11,12,13}, widths {2,3,4,5,6}, inner column boundaries {3,4,5,6,8,9,10} (Environment at 3/6/9, House Status 4/6/8/10, Comfort and Household 4/8, Security 5/10). Smart Home Starter stacks two AlarmTiles at 3x5 (132px) and 3x6 (160px).
Recommendation: Adopt the grammar (R16 to R19, 5.2). Editor side: G-EDIT-1.

**G-COMP-4 (high) Panes have one layer of content, so a bigger pane can only get emptier.**
Evidence: ValueTile shows the same 17px "54.3" at every size (W-6x6 fillW 0.14). StatusTile is the same ("OFF", W-6x6 fillW 0.13). Largest inner gaps in Showcase at 1440: AirPurifier 4x13 123px, Beehive 4x10 109px around three small numbers, Presence 99px. Data that would fill panes is modal-only: Vehicle odometer, fuel and tire pressure (`VehicleTile.tsx:191-193`); Weather visibility, dew point and UV (`WeatherTile.tsx:89-91`, rendered only at `:205-212`); the extended forecast (`:213-233`).
Recommendation: Content tiers per class (R4; per-pane plans in section 7), driven by the render class (5.3), with flex slots (5.7). Move modal-only attributes into attrs slots. Tiers that need longer history wait for C16 and C32.

**G-COMP-5 (high) md is a range, not 992px: quarter panes are 178px wide on a 768 portrait tablet, and narrow panes clip silently.**
Evidence: `grid.ts:33-38` maps 720 to 1023 containers to 8 columns; at 736 a w3 becomes w2 at 178px. `showcase-768.png` renders the same md layout as 1024 (both 4590px tall): Fuel Oil loses its "%", NAS STORAGE truncates, NAS read/write clip to "12 / ME" and "5. / ME", Thermostat chips wrap. At 390 the Tank values read "47.(" and "18.(" (`scratchpad/devcrops/showcase-390-02.png`) while `size-metrics.json` reports `overflow=false` because `.tile__body` hides it. Labels truncate behind the pill: "NOTIFICA...", "SPEEDTE...", "NAS ST...", "TRASH P...".
Recommendation: Raise md's minWidth to 900 (C4). Compact mode under 200px (R5): pill to dot, meta hidden, label full width, hero fit-to-width (5.6). Re-measure the fit table at 175, 242 and 282px. Tank under 200px wide (the `data-pane-w="narrow"` flag, R5) switches to a stacked composition or the Bar look; if the harness shows the side layout already clipping between 200 and 220px, Tank adds its own container query on the side column at 220px rather than a new pane threshold.

**G-COMP-6 (high) Thirds and 2/5-wide panes leave holes when the grid reflows to 8 columns.**
Evidence: `showcase-1024.png` (992 container): House Status row 1 is 3+2+2 with a 1-column hole, then Mailbox+Trash with a 4-column hole; Comfort, Household and Homestead each show 3+3 with a 2-column hole, then an orphan with a 5-column hole. Re-running `scratchpad/devtools/reflow_sim.py` (mirrors `grid.ts:87-115`, JS rounding included): hole cells at 8 columns are 271 of 1272 (21%) in Showcase, 141 of 640 (22%) in Smart Home Starter, 30 of 512 (6%) in Homestead Ops; pages grow 8 to 33%.
Recommendation: Quarters only in templates (R16, R22). Add the `fillRows` post-pass (5.10, C4): simulated, it takes all three templates to 0 hole cells at 8 columns. Band reflow with `minPx` later (C31).

**G-COMP-7 (high) Panes cannot learn their size, and the obvious fix (size containment on `.tile` or `.tile__body`) collapses tiles outside the grid.**
Evidence: The only container query is ClockTile's (`components.css:1195-1199`, `clamp(18px, 38cqh, 36px)`), so Clock M-3x9 still has emptyBottom 86 and L-6x12 128; Showcase Clock 6x4 has fillW 0.10. Caps: tank SVG max-height 200px (around :468; Showcase 3x10 emptyBottom 43, L-6x12 99), gauge 200px (around :650; L-6x12 emptyBottom 54), donut 160px (:716-719; L-6x12 74). Only `.grid-tile > .tile` gets a definite height (`:6944-6948`); tiles are auto-height in `.demo-grid` (`:112-116`, ComponentsDemo), the EntityDetailModal chart used by 18 tile types (`EntityDetailModal.tsx:33-35`) and the EntityDetail page. `container-type: size` there collapses the tile to its 64px min-height. A body container cannot reach the header (a sibling). Unsupported cq units drop the whole declaration, and ClockTile's fallback comment (`:1184-1186`) says otherwise. Chart-local `container-type: size` on gauges, donuts and tanks collapses them on /components (`ComponentsDemo.tsx:571-601`).
Recommendation: The mechanism in 5.4 to 5.6: px-measured render class as data attributes, a `.pane` wrapper as the only size container, cq units only inside `@container pane` with px fallbacks first, chart containers scoped the same way, caps removed (C15, C17).

**G-COMP-8 (medium) Deciding "solo" by prop presence leaves an empty, growing flex slot.**
Evidence: An earlier sketch added `tile--solo` only when `flex` was undefined, and passed `<TrendSlot/>` whenever the entity was numeric; TrendSlot returned null under 2 points, which is the normal state on live entities before history lands, so the slot still grew.
Recommendation: The tile owns the data check and passes `flex` only with 2 or more points; `.tile__flex:empty { display: none; }` as a safety net (5.5, 5.7). `.tile:has(> .tile__flex:empty)` is optional and needs Chromium 105 or Safari 15.4.

**G-COMP-9 (medium) Wide-short panes use a fraction of their width.**
Evidence: W-6x6 (680x160): ValueTile fillW 0.14, StatusTile 0.13, ToggleTile 0.12. Weather overflows at W-6x6 because hero, stats and forecast stack vertically. Showcase Clock 6x4: fillW 0.10; its content ends 598px from the right edge and the time renders at 25px.
Recommendation: W and L use the split composition (primary left, flex right; 5.5). Types with `grows: 'none'` do not offer W, and neither does a look with nothing to put beside its hero: Value's number look (W comes with the trend look) and Clock without its sun block (`sizesWhen`, 5.8); a wide single value repeats the Clock problem.

**G-COMP-10 (medium) Showcase Environment row 2 mixes the emptiest panes with the densest, and the first rewrite's layout-only step would have added clipping.**
Evidence: Outdoor Temp 3x5 fillW 0.28, area 0.16 ("54 °F" at 17px in 336x132); Humidity 3x5 shows only "unmapped"; Clock 6x4 fillW 0.10, area 0.07. In the first rewrite, SpeedTest at S needs 89px against 86 capacity (clips 3px); WeeklyDigest already overflows at 4x10 (emptyBottom -12) and at M-3x9, and overflows even at 6x12 (`size-metrics.json` overflow=true; `sizes/L-6x12/WeeklyDigestTile.png` cuts the "WAN uptime" line at the pane bottom); Homelab L at x6 broke R19; Environment above House Status broke R20; Presence S with the Showcase's three people needs 91px against 86 (clips about 5px).
Recommendation: The corrected rewrite in C1 (band table there): two h8 bands for Environment (Weather L | Presence M | Notifications M; SunMoon M | Wind M | Outdoor Temp S over Humidity S | new 24h Plot M); the Clock moves to Household beside the Calendar. Systems stays four M panes until SpeedTest, NAS and Homelab have compact modes (then C34). WeeklyDigest ships its excerpt mode in the same PR or leaves Showcase until it lands (P-WeeklyDigest-1).

**G-COMP-11 (medium) Section bands are heavy, use status colors as decoration, and group panes by tile kind rather than by question.**
Evidence: Showcase has 8 HeaderTiles x (48px + 8px) = 448px, 13.6% of the 3296px grid. Header rules are 2px lines in status colors via the `H()` accent argument (`components.css:3463-3496`): HOUSE STATUS and SECURITY amber (warn), ENERGY and HOUSEHOLD green (ok), the rest blue (info), whatever their real state. Each section name gets the same color in every template, but the color is still arbitrary. HeaderTile's `default` accent is already neutral; the templates opt in to status colors.
Recommendation: At most 7 sections per tab, grouped by the question a pane answers (R20). Accent `default` everywhere (setting `info` everywhere still spends a status color). Neutral 1px rule (`var(--border-strong)`), 15px title. Rollup pill (R21) from a pure `deriveStatus(props, getEntity)` per registry entry, computed on the canonical 12-col layout. The `accent` prop stops accepting status names (C1, C26).

**G-COMP-12 (medium) Two nav rows cost 169px before the first pane, and the dev catalog sits in primary nav.**
Evidence: At 1440: top bar about 41px, `.shell__main` padding 16px, tab bar about 44px plus 12px margin (`components.css:3303-3311`). First header at y=113, first pane at y=169 (19% of a 900px viewport). In edit mode the banner pushes the first pane to about y=279 (`edit-inspector-1440.png`).
Recommendation: Merge the tabs into the top bar ([REALM] [tabs] ... [alarm chips] [edit] [online]), move Components into edit mode or a menu, align the bar to the grid width: saves about 56px (D6, C27). On a 390 phone the bar is already full, so tabs need a scroller or dropdown there; keep the edit-mode tab controls.

**G-COMP-13 (medium) Active alarms sit at the fold, and ten green borders plus a red "recording" border compete with them.**
Evidence: `showcase-1440.png`: Water Leak and Sump High (both active) occupy y=786 to 1002; on a 900px screen in a browser (innerHeight about 790) they are fully below the fold. Left-border sampling: 10 panes carry green ok (Outdoor Temp, Fuel Oil, Boiler, UPS, Garage, Internet, SpeedTest and others); the Backyard camera's RECORDING uses alarm red.
Recommendation: Attention first (R20): House Status at the top (C1 puts active alarms at y=169 to 385), or at minimum active-alarm chips in the top bar. Neutral ok (D1), recording as `active` (C7).

### 6.2 Type, color, status and icons (G-TYPE)

**G-TYPE-1 (high) Hero values are fixed-size and small for their panes; data ranks below chrome.**
Evidence: `tokens.css:59-61`: `--type-value-lg` 24px, `--type-value` 17px, `--type-value-sm` 14px. ValueTile, StatusTile, AlarmTile and ToggleTile use 17px (`components.css:306-309, 279-283, 418-424, 323-325`), smaller than the 18px section header. The same 54 degrees renders at 36px in WeatherTile on the same screen. The primary-number role uses eight sizes across types (Countdown 18px, Mailbox 22, Thermostat and Trash 32, Weather 36). Wall tablet: 17 to 36px heroes are too small at 1.5m; the device review's 48 to 60px target follows from about 13 to 16 arcmin.
Recommendation: One hero role stepped by class and fitted to width (5.6) for Value, Status, Alarm, Toggle, Trash, Countdown and Clock; multi-part panes use `--fs-value-lg` for the primary; Gauge and ring size from the dial; Tank from its column. Wall hero via profile tokens (5.11). Hero sizing fixes hierarchy, not fill: pair it with flex content (C25, C17).

**G-TYPE-2 (high) Status colors carry four meanings (health, activity, mode, category), so red and amber stop meaning "problem".**
Evidence: Activity drawn as alarm or warn: `CameraTile.tsx:59-60` maps recording to alarm (pulsing red ring, RECORDING pill in `showcase-tiles/28-CameraTile.png`); `GeneratorTile.tsx:31-39` running to alarm; `TrashScheduleTile.tsx:35` day-of to alarm, day-before to warn; `CountdownTile.tsx:78` expired to alarm; `ClimateThermostatTile.tsx:62-70` heating to warn (amber HEAT chip next to blue AUTO and COMFORT); `MediaPlayerTile.tsx:36` paused to warn; `VehicleTile.tsx:45` driving to warn; `WeeklyDigestTile.tsx:125` fetch error to alarm. Mode colors as proposed would not separate either: cool has the same hue as info (198 deg) and heat sits 11 deg from warn. Category uses of `--status-warn` (solar, upload, light, sun) and edit mode (`components.css:3164-3167, 3193-3196`) also borrow amber.
Recommendation: The status model in R7. Rename `info` to `active` (it already acts as the activity channel in 8 tiles) rather than adding an alias; move recording, running, heating, cooling, driving, home and trash day-before to `active`; paused to idle; trash day-of to warn; countdown expired to idle; Digest error to stale. Mode colors only on the setpoint numeral and glyph; selected chips use `--accent` (remove `.thermo-tile__btn--active-heat`, `components.css:4379-4383`). Category colors move to `--series-*`; edit mode to `--edit` (C7, C24).

**G-TYPE-3 (high) "ok" green is painted on panes that were never evaluated.**
Evidence: `ValueTile.tsx:20` returns ok when no thresholds exist; `GaugeTile.tsx:69` uses the same pattern; `SpeedTestTile.tsx:42` returns ok whenever no test is running, so the pill reads "209D AGO" in green; `PersonTile.tsx:31` maps home to ok; `GeneratorTile.tsx:38` standby to ok. Green bars on 10 of 36 Showcase panes.
Recommendation: No rule means idle (R7). Evaluated ok gets no bar and a neutral icon. SpeedTest: idle by default, stale when last_run is older than a configurable age (default 48h). Whether normal panes lose their green bars entirely is the owner's call (D1); preview on Showcase first (C7, C26).

**G-TYPE-4 (high) Type is ad hoc: 155 literal px font-sizes and 141 literal letter-spacings bypass the tokens.**
Evidence: `components.css` has 155 `font-size: Npx` declarations across 19 sizes from 6 to 56px (12px 33 times, 11px 28, 13px 24), plus ClockTile's two clamp() lines (`:1199, 1208`). 141 letter-spacing declarations across 12 values (0.1em 50 times, 0.12em 28, 0.08em 16). ECharts in PlotTile hardcodes 9 to 10px fontSize and fontFamily (`PlotTile.tsx:96, 101, 124`).
Recommendation: Role tokens (5.6) and a mechanical migration with no visual change; stylelint as a new devDependency with `declaration-property-unit-disallowed-list` banning px font-size and em letter-spacing outside `tokens.css`. ECharts reads tokens with getComputedStyle on the host (C24).

**G-TYPE-5 (high) Label case is baked into stored strings, so Direction B cannot be a CSS switch.**
Evidence: CSS `text-transform` has no sentence case. Uppercase source strings: 22 labels in `sampleLayouts.ts` ("OUTDOOR TEMP", "WATER LEAK", "ENTRY POINTS"), all 18 `H()` section texts (`sampleLayouts.ts:147-479`), 25 default labels in `tileRegistry.tsx`, JSX literals (HUM, LAST RUN, PACKAGES) and 39 `toUpperCase()` calls in display paths.
Recommendation: Author and store natural case; uppercase only through CSS in Direction A (R10). Remove `toUpperCase()` from display paths; enums go through `formatState`/`stateText`. Saved layouts: migrate only labels that exactly equal a shipped default (C24).

**G-TYPE-6 (medium) Faint text fails WCAG AA; the fix must not brighten chart strokes, and stale must stay distinct from idle.**
Evidence: On `--surface-container-low` #14171b: faint #6b7791 is 4.00 (fails 4.5); it is the text color in 36 rules, 26 of them the 10px stat labels (weather `:1341-1346`, beehive, generator, NAS, multi-metric, sunmoon, calendar). `--on-surface-faint` also drives 7 non-text uses (wind ring, sun arc, avatar borders, header underline). Stale pill text on its tint is 3.44.
Recommendation: Split into `--text-faint` #808ca4 (5.31 on low, 4.61 on high) and `--stroke-faint` #6b7791 (non-text, 3.47 to 4.27). Mark dim as non-text only. Stale pill: muted text plus a 1px solid #64748b border, or a clock glyph (C13).

**G-TYPE-7 (medium) Share Tech Mono has one weight, so every 700-weight value and pill is synthetic bold.**
Evidence: `main.tsx:24-29` requests Share Tech Mono with no weight axis; it ships Regular 400 only. `tokens.css:59-62` set every value token and `--type-pill` to 700 on mono; tile rules add 700 on mono (trash `:2635`, mailbox `:2733`, thermostat `:4292`, UDM `:4891`, energy node, calendar time `:1969`). JetBrains Mono is listed in `--font-mono` but never loaded.
Recommendation: [A] keep Share Tech Mono at 400 and drop 700 from mono tokens (or `font-synthesis: none`), or load a mono with real weights. [B] Barlow 600 for the hero, add 500 and 700 to the font request; confirm the served subset includes `tnum` (C25).

**G-TYPE-8 (medium) Chart text is sized in viewBox units or tiny canvas px, some renders below 10px, and some labels collide with marks.**
Evidence: Gauge tick is 7 SVG units (`components.css:680-684`) in a 100x90 viewBox: about 7.3px at S-3x5, 15.6px at L-6x12 (cap). `.wind-tile__speed-unit` 6px (`:2272-2277`), `.energy-node__sublabel` 7px; wind MPH renders about 7px, gauge ticks 8 to 10px, energy sublabel about 8px at phone width. HTML 9px: `.area-cell__unit` (`:1007`) and `.presence-list__avatar` (`:2124`). `.plot-tile__axis-label` 8px (`:1258`) is dead. The wind arrow sits over the speed value; EnergyFlow "CHG" crosses the battery connector. Energy and Sankey render about 14px at desktop width, so not every SVG text is a problem.
Recommendation: Chart labels as HTML overlays over the SVG (the gauge center already works this way) or counter-scaled; floor `--fs-micro`; same floor for ECharts. Wind: speed below the dial or a rim pointer. EnergyFlow: offset sublabels off the paths. Delete the dead axis-label rule (C25).

**G-TYPE-9 (medium) Header pills mix states, counts, measurements, ages and raw enums, and the most important qualifiers are in the smallest type.**
Evidence: Showcase pills: states (ACTIVE, ONLINE, CLOSED, IDLE, RECORDING, STANDBY, PARKED, HEATING, NORMAL, LOW, HEALTHY, NEW, DAY), counts (5 RECENT, 3 HOSTS, 4 UP, 3 LEFT), measurements (247°, 50%, 60%, 10.1/24 TB, NOW 68°), an age (209D AGO), a category (RECYCLING), meta (SAMPLE, UNMAPPED), raw enums (PARTLYCLOUDY). Pills duplicate the body (ACTIVE plus ALARM). Pills are 10px mono (`tokens.css:62`) and labels 11px, yet they carry the words that change meaning.
Recommendation: R8: one state pill from a shared `formatState`; counts, measures and ages to the meta slot or body; meta hidden at narrow; label gets truncation priority (`flex: 1 1 auto; min-width: 40%`; drop the pill's `flex-shrink: 0` at `components.css:237`). Specific moves per pane in section 7 and the content review's table: 247° deleted (the direction word is already under the compass), "60% open" in the Blinds body, "10.1 of 24 TB" in the NAS body, HEALTHY deleted from Beehive (C26).

**G-TYPE-10 (medium) Iconography: color emoji and Unicode glyphs among flat mdi, misleading default icons, and a curated library the fix must extend.**
Evidence: Emoji moon phases (`SunMoonTile.tsx:12-20, 52`) and lock/unlock (`VehicleTile.tsx:105, 113`); "▶" in `TimerTile.tsx:87`; checkbox glyphs in `TodoListTile.tsx:49`. Defaults: Vehicle mdiHome, Laundry and Appliance mdiWrench, Heatmap mdiChartTimelineVariant, SpeedTest mdiTrendingUp, EnergyFlow mdiFlashTriangle (reads as a hazard sign), Irrigation mdiSprinkler (reads as "i"), mdiServerNetwork reused for NAS, UDM, ServerStats and Homelab. `ICON_LIBRARY` is a curated 67-name map (`iconLookup.ts:73-146`): mdiCar, mdiWashingMachine, mdiDishwasher and mdiHomeLightningBolt are not in it, so setting them as defaults renders no icon.
Recommendation: R9. Add the four names to `ICON_LIBRARY` first, then change defaults (Vehicle mdiCar at `tileRegistry.tsx:1400`, Laundry mdiWashingMachine `:1433`, Appliance mdiDishwasher `:1577`, EnergyFlow mdiHomeLightningBolt `:738`, Heatmap mdiGrid, SpeedTest mdiSpeedometer, Irrigation mdiSprinklerVariant, distinct server icons). Tile glyphs from `@mdi/js` directly (mdiMoon* phases, mdiLock, mdiLockOpenVariant, mdiPlay, mdiCheckboxMarkedOutline, mdiCheckboxBlankOutline, mdiArrowDownThin, mdiArrowUpThin, mdiClose; verified in 7.4.47). Icons sized by CSS tokens. PR4: a domain/device_class to icon map; do not import all of `@mdi/js` (C10).

**G-TYPE-11 (medium) Units are force-uppercased, some are hardcoded or wrong, some are missing.**
Evidence: `text-transform: uppercase` on unit classes at `components.css:313` (value), 554 (bar), 701 (gauge), 761 (donut), 784 (sparkline), 1010 (area cell), 1097 (slider), 1237 and 3034 (plot), 2397 (network), 2879 (history bars), 4761 (speedtest); `PlotTile.tsx:101` uppercases the tooltip unit. Results: "2.40 KW", "38 KWH"; mW and MW look identical. WeatherTile hardcodes "PSI" for pressure and "mph" for wind (`WeatherTile.tsx:119, 121, 125`) instead of reading `pressure_unit` and `wind_speed_unit`. Missing units: Sankey values, Heatmap legend ("LOW 0 / 45 HIGH"), purifier PM values; Plot range "60M".
Recommendation: Units verbatim (R10); remove every unit uppercase; one `.unit` role (5.6). Weather reads its unit attributes and labels "Pressure" and "Wind". Every bare % gets a noun (C9, C20).

**G-TYPE-12 (low) Prose and list panes use three type voices; WeeklyDigest has no hierarchy.**
Evidence: WeeklyDigest: pre-wrap Barlow 13px in full `--on-surface` (`components.css:3080-3089`); "Weather:" and "Yields:" headings have the same weight as the body; text is cut after "Systems:" in an `overflow-y: auto` region with no cue. Calendar times are mono in `--accent`.
Recommendation: One body role (14px Barlow 400, `--on-surface-variant`). Digest: parse "Heading:" lines into caption-role headings, first line as title, bottom fade as scroll cue. Calendar times mono in variant, not accent. "Sample" becomes meta text (C25).

**G-TYPE-13 (low) Chart and series colors borrow status tokens and are hardcoded.**
Evidence: `PlotTile.tsx:38-45` duplicates status hexes as a JS map; `:93-128` hardcode tooltip and axis colors. A single series with no rule draws in ok green (Homestead Power Draw and Daily Energy). `HeatmapTile.tsx:58` uses a literal rgba of the accent.
Recommendation: `--series-*` tokens aliasing today's exact hexes (no visual change); PlotTile and HeatmapTile read them with getComputedStyle on the host and call setOption again if tokens change. Optional: move `--series-up` off amber (D10) (C24).

**G-TYPE-14 (low) Alarm pulse and other looping animations ignore prefers-reduced-motion.**
Evidence: 15 animation declarations; loops include the tile alarm pulse (`components.css:157`, keyframes `169-177`), alarm dot (`:438`), camera-rec-pulse (`:1519`), flow-dash (`:1563, 1569`), media-eq (`:1679`), vacuum-spin (`:2503`), alarm-chip-pulse (`:3386`), air-flow (`:4501`), laundry-spin (`:5040`), radar-sweep (`:5183`). No reduced-motion query.
Recommendation: R14 (C14).

### 6.3 Devices (G-DEV)

**G-DEV-1 (high) TV and large displays get the 1440 layout unscaled: a centered 1368px strip, 10 to 11px labels, 3.2 screens of scroll.**
Evidence: `showcase-1920.png` and `showcase-2560.png` are both 3442px tall, identical to 1440. `.shell__main` is max-width 1400px with 16px padding (`components.css:69-75`), so content is 1368px: 71% of 1920, 53% of 2560 (`showcase-2560-fold.png`: content x=596 to 1964, 47% of the width empty). The top bar spans the full window while content is centered, so chrome is misaligned. No token changes type per device; inside the shadow root `rem` resolves against HA's html element.
Recommendation: Device profiles and one canvas scale (5.11): desktop scale above 1680px, max-width 1400px x scale, top bar aligned to the content column (C28); TV as a forced profile with `innerWidth / 1024` (or `/ 1200`; not /960, which classifies every 6-wide pane as M or T, 5.11), no cap, 12 columns, fit-to-screen, 6 to 9 panes per board, read-only (C30). Ship canvas scaling with type scaling or bigger panes look emptier.

**G-DEV-2 (high) Touch targets are 16 to 34px on every control except whole-pane ones; a near miss opens the modal; hover sticks.**
Evidence: Recomputed from CSS: `thermo-tile__btn` 20px with 2px gaps (`components.css:4354-4370`); `thermo-tile__adj` 24x24 (`:4305-4314`); `air-tile__preset` about 20px (`:4470-4484`); `vehicle-tile__btn` about 26px (`:4976-4985`); setpoint button about 22px; timer button about 18px; modal close an 18px glyph with no padding. Only LightFan and Toggle are whole-pane targets. The 20px chips pass WCAG 2.5.8 through its spacing exception on one row and fail only where they wrap. None of the 73 `:hover` rules is gated by `(hover: hover)`; `.tile--clickable:active` (`:141-143`) nudges the whole pane when an inner control is pressed. The header-strip modal opener proposed earlier is itself under 44px. Garage OPEN and Vehicle START already confirm; Unlock fires directly.
Recommendation: R13 and the touch CSS in 5.11: 44px under coarse pointers with 8px gaps, hover gated, no `:active` nudge, a 44px details button, segmented rows that cannot fit collapse to a picker, Unlock confirms like START (`VehicleTile.tsx:130`), modal `85dvh`. Raising footer controls to `--touch-min` overflows AirPurifier at S (12px spare), so it needs M (C11).

**G-DEV-3 (medium) Enter or Space on any control inside a clickable pane opens the modal instead.**
Evidence: `BaseTile.tsx:20-27` handleKey runs for every keydown that bubbles up (`onKeyDown` at `:33`), calls `preventDefault()` and `onClick()` without checking `e.target`. Inner controls only stop propagation for click (`ClimateThermostatTile.tsx:74, 79`; VehicleTile). Affects keyboard users and TV remotes. Also `role=button` wraps real buttons.
Recommendation: One line: `if (e.target !== e.currentTarget) return;` (C9). Longer term, panes with inner controls are plain containers and the details button opens the modal (R13).

**G-DEV-4 (medium) Realm ignores HA's narrow mode and has no HA menu button.**
Evidence: `main.tsx:57` mentions narrow only in a comment; RealmPanel has a hass setter (`:71`) but no narrow setter. No `hass-toggle-menu`, `ha-menu-button` or `dispatchEvent` in src. On phones, 768 portrait tablets and with "Always hide the sidebar", users likely cannot reach HA's sidebar.
Recommendation: 5.11 (C12).

**G-DEV-5 (medium) Breakpoints read the container width, so HA's sidebar and Realm's padding push common laptops into the 8-column layout.**
Evidence: `grid.ts:33-38`. A 1024 viewport gives a 992 container, so no 1024-wide device gets the canonical layout. A 1920 laptop at 150% scaling (1280 CSS px) with the sidebar expanded lands on 992: probably the most common desktop case. A 1440 screen with the sidebar expanded gives a 1152 grid (S 282px). All eval screenshots omit the sidebar. Lowering lg to 960 on its own would make w2 panes 159px.
Recommendation: Keep lg at 1024 until `minPx` exists (C31). Quarters make md hole-free (C1, C2). Run the harness at 1368, 1152 and 992 grids (5.14). Confirm the sidebar state per device with the owner.

**G-DEV-6 (medium) Phone keeps desktop row heights: tall skinny or wide sparse panes, holes between uneven pairs, 4 to 9 screens of scroll.**
Evidence: `grid.ts:90` sends w3 and smaller to half width (175px) and keeps h (`grid.ts:96-99`). Presence and Notifications 175x300 (aspect 0.58, `scratchpad/devcrops/showcase-390-00.png`); Tanks, Gauge and Donut 175x272; Camera 5x11 becomes 358x300. `showcase-390.png` is 7642px tall, 2.2x the desktop page.
Recommendation: With the grammar, heights are already content-derived (S 104, M 216); XL drops to h8 at xs; `phone: 'half' | 'full'` per type (5.8, 5.10; C4, C5). Collapsible sections (first open, remembered per device) and a one-row phone top bar (C30).

**G-DEV-7 (medium) Wall tablet first screen: 170px of chrome, one section, panes cut by the fold.**
Evidence: `scratchpad/devcrops/showcase-1024-fold768.png`: top bar y 0 to 40, view tabs 40 to 102, section header to about 162, first pane at about 170 (22% of 768). Only Environment is visible, HOUSE STATUS header at about y=753. `smart-home-starter-1024-fold768.png`: Thermostat and Boiler PSI cut by the fold.
Recommendation: Wall profile set explicitly per device: kiosk chrome keeping the 44px HA menu button, compact section headers, the first screen ending on a band boundary (author to fit, or the optional fit-to-screen flag in 5.11). Never infer wall from `pointer: coarse`. On this 1024x768 tablet (992 container) the wall scale stays 1, because 1.15 would read 863 effective px and drop it to the 6-column sm layout; its larger type comes from the wall role tokens (5.11). Pin the actual wall device first (5.15) (C30).

### 6.4 Content and data (G-DATA)

**G-DATA-1 (high) Offline sensors render as normal (CLEAR, CLOSED, OFF, IDLE) and can turn green.**
Evidence: `AlarmTile.tsx:27-29`: `isAlarm = entity.state === alarmWhen`, otherwise ok and pill CLEAR, so `unavailable` gives a green border, a green CLEAR pill and body text CLEAR. Same pattern in `StatusListTile.tsx:31-34`, ToggleTile and IrrigationTile.
Recommendation: Send every state read through one classifier (extend `src/hass/entityDisplayState.ts`) before any on/off, `alarmWhen` or `stateLabels` mapping: unavailable and unknown always win. Safety device classes (smoke, moisture, gas, carbon_monoxide, safety, tamper, problem, door, window, garage_door, opening, lock) render offline as warn; others as stale (C6).

**G-DATA-2 (high) On a live install, demo values look like live data.**
Evidence: `MockHass.ts:1-6` and `HassStore.syncFromLive` (`HassStore.ts:221-251`) keep the demo pool when HA is connected. `getEntityDisplayState` returns source `demo` (`entityDisplayState.ts:48-53`), but no tile renders it; the only DEMO tag is `CameraTile.tsx:80`. A pane bound to a demo-only id shows MockHass values, including a pulsing WATER LEAK alarm, with no label.
Recommendation: MissingState `demo` kind when live HA is connected: ghosted look, pill "Demo", body "Sample data. Choose a device.", Remap in edit mode. Demo-bound panes never pulse, never set alarm or warn, and do not feed alarm chips or rollups (C6).

**G-DATA-3 (high) Demo timestamps frozen in May and June 2026 make the Showcase contradict itself.**
Evidence: `MockHass.ts` hardcodes dates at 214-216 (forecast), 260-263 (calendar), 309-313 (notifications), 329-334 (sun), 397 (trash), 406 (generator), 415 (mailbox), 423 (timer), 517 (speedtest), 565 (countdown 2026-06-06). On the 2026-12-09 captures: Speedtest "209D AGO" in green, an expired countdown in red. `MockHass.ts:437` pins the HVAC NOW line at 13:00 under a 23:44 clock; `sun.sun` is fixed `above_horizon` (`:328`). `last_changed` equals page load for everything.
Recommendation: `rel()`/`relDate()` relative to page load (code below); `ent()` gets `changedMinsAgo`; sun state and HVAC hour from the local clock (remove `current_hour`). Checklist: forecast relDate(1..3); calendar rel(+180), rel(+1 day); notifications rel(-12 to -300); trash relDate(+2) with days_until derived; generator last_run rel(-6 days); mailbox rel(-90); timer finishes_at rel(+24); speedtest rel(-120); countdown relDate(+23) (C8).

```ts
// src/hass/MockHass.ts
// Notes to self: demo timestamps are relative to page load so the Showcase never ages.
// A wall tablet left on for days will see results go stale, which the stale rules then flag. Fine.
const T0 = Date.now();
const MIN = 60_000;
export const rel = (mins: number) => new Date(T0 + mins * MIN).toISOString();
export const relDate = (days: number) => {
  const d = new Date(T0 + days * 1440 * MIN);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// ent(id, state, attrs, { changedMinsAgo }) sets last_changed so "since" text is believable.
```

**G-DATA-4 (high) Empty, unmapped and unavailable states use several vocabularies, and four panes will live in them on real HA.**
Evidence: 34 tile files render `pill="unavail"` plus a body like "n/a"; Value, Status, Tank, Gauge and Bar use UNMAPPED/UNAVAILABLE; others use "empty" (HVACSchedule `:26`, Heatmap `:36`, HistoryBars `:57`), "unset"/"no target" (Countdown), PLACEHOLDER (WeatherRadar `:13`), NO SIGNAL (Camera). Weather reads `forecast` (removed in HA 2024.3), Calendar reads `all_events`, Todo reads `attributes.items` (`TodoListTile.tsx:29`), Notifications reads `items`; real entities have none of these. `components.css:6586-6593` styles a normal StatusTile OFF like missing-entity text.
Recommendation: One `MissingState` component (R11, table below). Live data sources per 5.13 (C20, C21).

| Kind | Trigger | Pill | Body line | Edit-mode action | Status |
|---|---|---|---|---|---|
| no-entity | slot empty | none | "No device chosen" | Choose device | idle |
| not-found | id not in store | Not found | "sensor.outdoor_humidity is missing" (mono id) | Remap | idle |
| demo | live HA connected, entity source is demo | Demo | "Sample data. Choose a device." | Remap | idle; never alarm or warn; never pulses |
| offline | state unavailable | Offline | "Offline since 14:02" (from last_changed) | none | warn for safety classes, stale otherwise |
| no-data | unknown, or no history | No data | "Waiting for first reading" | none | stale |
| empty-collection | list has 0 items | none | "No events in the next 7 days" / "Nothing due" / "No mail" | none | idle |
| needs-setup | radar or camera without URL or picture | Setup | "Add a radar map URL" / "No snapshot yet" | Add URL | idle |

A normal Off or Closed uses the normal value style and must never share the missing-state style.

**G-DATA-5 (high) Lists hide their first rows when they overflow, cut rows mid-line, and have nowhere to send "+N more".**
Evidence: The centered body with `overflow: hidden` spills an overflowing list out of both ends. CalendarTile S-3x5 (emptyBottom -14): the first visible row is FRI MAY 15; Dentist (THU MAY 14) is hidden above it. The Calendar pill "4 UP" is `min(count, max=4)` and includes past events (`CalendarTile.tsx:42, 46`). Calendar's click opens the generic plot modal; Todo, Notifications, Presence and StatusList have no modal.
Recommendation: R3: lists top-aligned (`justify-content: flex-start`), whole rows only, last row "+N more" (ListSlot, 5.7) opening a shared list modal (C23). Group rows under day headers; collapse completed todos into "N done"; counts are true totals; drop past calendar events. Text blocks get a fade and "Read more". Short-term CSS (C3).

**G-DATA-6 (high) History plumbing cannot support trends on many panes, and already double-fetches.**
Evidence: Cache cleared on every state change (`HassStore.ts:94, 249` via `clearHistoryCache` at `:73-76`); the key includes the point count (`:35-37`); `loadHistory` (`:207-219`) fills the cache only after the await, so there is no in-flight dedupe; `getHistory` (`:191-205`) calls the async provider on every render before the load finishes and discards the promise. `sampleNumericHistory` (`main.tsx:46-54`) resamples by row index, not time; the window is fixed at 24h (`main.tsx:89-110`).
Recommendation: 5.13 (C16), before any trend slot ships.

**G-DATA-7 (medium) Decimal precision is ad hoc and causes truncation on tablet and phone.**
Evidence: `TankTile.tsx:110` hardcodes `toFixed(1)` ("47.0%"; at 768 the % clips, `eval/gfc/showcase-768-a.png`; at 390 the number is cut to "47.(", `eval/grp-energy/phone-2.png`). `SpeedTestTile.tsx:62, 67` round download to 0 and upload to 1 decimals, so "942" sits next to "38.4".
Recommendation: One resolver in `src/format/value.ts`: display_precision first, then a unit table, then a magnitude rule fixed per entity against a reference (never the live value, so digits do not jitter across 100). Axis ticks at most 1 decimal (C20).

```ts
// src/format/value.ts
// Notes to self: units are rendered exactly as HA sends them. kW is not KW, and the
// micro sign must never become Greek capital Mu.
export const NNBSP = '\u202F'; // narrow no-break space, escaped so no editor turns it into a plain space. Plain-text strings only; components use a span plus --unit-gap
const TIGHT = new Set(['%', '°']);
export function joinUnitText(num: string, unit?: string): string {
  if (!unit) return num;
  return TIGHT.has(unit) ? `${num}${unit}` : `${num}${NNBSP}${unit}`;
}

const UNIT_DECIMALS: Record<string, number> = { '%': 0, W: 0, hPa: 0, mi: 0, kW: 1, kWh: 1, psi: 1, lb: 1, inHg: 2 };
const decided = new Map<string, number>(); // key: entity_id + unit

// Decided once per entity so digits never jitter when a value crosses 100.
export function decimalsFor(e: HassEntity, regPrecision?: number, reference?: number): number {
  if (regPrecision != null) return regPrecision; // HA entity registry wins
  const u = e.attributes.unit_of_measurement as string | undefined;
  const key = `${e.entity_id}|${u ?? ''}`;
  const hit = decided.get(key);
  if (hit != null) return hit;
  const dc = e.attributes.device_class as string | undefined;
  let d: number;
  if (dc === 'battery' || dc === 'humidity') d = 0;
  else if (u && u in UNIT_DECIMALS) d = UNIT_DECIMALS[u];
  else {
    const ref = Math.abs(reference ?? parseFloat(e.state));
    d = Number.isFinite(ref) && ref >= 100 ? 0 : 1; // magnitude fallback, by reference
  }
  decided.set(key, d);
  return d;
}
```

Temperature: 1 decimal (0 in glance looks). Mbps: 0 at 100 or above, else 1, by reference.

**G-DATA-8 (medium) Times mix 12h and 24h, ignore the HA locale, misparse date-only strings and never flag staleness.**
Evidence: One Showcase page shows six formats: Clock "23:44" (24h default), Sun "6:00 AM / 8:30 PM", Notifications "10:30" (forced 24h, `NotificationFeedTile.tsx:20`), Mailbox "11:30 AM", Calendar "3:00 PM", Camera "23:44:24". 13 hardcoded 'en-US' call sites across 10 files. `new Date('2026-05-16')` is UTC midnight, so date-only strings shift a day west of UTC (Trash, Countdown). HassLike drops `locale` and `config` (`main.tsx:36-40`); `time_zone` is at `src/types.ts:26`.
Recommendation: `src/format/time.ts` after the HassLike plumbing: one clock format per dashboard from `hass.locale.time_format`; past "now", "12 min ago", "10:30", "Yesterday 10:30", "Mon 10:30", "May 14"; future "in 12 min", "Tomorrow 9:00 AM"; durations "48 min left" (m:ss only for a live ticking timer); `parseHaDate` for date-only strings; derive trash days from `next_date` and timer remaining from `finishes_at`. Staleness opt-in per pane (Speedtest older than 2 days stale; Generator exercise older than 8 days warn; Mailbox not today drops NEW). Since HA 2024.3 an unchanged report bumps `last_reported`, not `last_updated`, so do not judge stable sensors by `last_updated` (I'm not sure the frontend state objects expose `last_reported`; check) (C20).

```ts
// Notes to self: '2026-05-16' must stay May 16 in every time zone.
// new Date(s) treats a date-only string as UTC midnight.
export function parseHaDate(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
}
```

**G-DATA-9 (medium) Raw HA enums reach the screen and device_class is never used for state words.**
Evidence: WeatherTile `conditionLabel` (`WeatherTile.tsx:66-68`) only swaps hyphens, so the pill reads PARTLYCLOUDY; `:33` maps clear-night to the sun icon; exceptional and hail fall back to the cloud. Thermostat mode chip reads HEAT_COOL. StatusTile and PresenceList show raw states. binary_sensor `lock` is inverted (on means Unlocked).
Recommendation: `stateText(entity) -> { text, status }` in `src/format/stateText.ts` with read order: unavailable/unknown, a local table by domain and device_class (door/window/garage_door/opening Open/Closed warn/ok; moisture Leak/Dry alarm/ok; smoke, gas, CO Detected/Clear; safety Unsafe/Safe; tamper Tampered/Clear; problem Problem/OK; motion, occupancy, vibration Detected/Clear active/idle; presence Home/Away; battery Low/Normal; connectivity Connected/Disconnected; binary_sensor lock Unlocked/Locked; climate heat_cool "Heat/Cool"; weather partlycloudy "Partly cloudy", clear-night "Clear" with moon icon), then `hass.formatEntityState` when present, then a sentence-cased fallback. Non-English HA: use HA's formatter for everything (C9 for the weather and climate quick fix; C20 for the module).

**G-DATA-10 (medium) Labels and abbreviations are inconsistent or misleading.**
Evidence: Humidity appears as HUM (`WeatherTile.tsx:113`), HUMID (`ClimateThermostatTile.tsx:113`, `BeehiveTile.tsx:63`) and HUMIDITY. Other abbreviations: CLIM (`VehicleTile.tsx:124`), OBSTR (`StarlinkTile.tsx:58`), BAT (`VacuumTile.tsx:40`), CHG. Labels name widget types or brands ("Generac", "Model 3") rather than things or places. HVAC schedule y-range labels float in the plot.
Recommendation: R10 allowlist; the label names the thing or place, no duplicates within a section; HVAC labels on the y axis (C24, per pane in section 7).

**G-DATA-11 (medium) Placeholder visuals read as broken, or as fake live feeds.**
Evidence: Camera (`showcase-tiles/27-CameraTile.png`): label FRONT PORCH, placeholder DRIVEWAY FEED (`sampleLayouts.ts:434-438`), diagonal hatch, DEMO tag and a ticking "23:44:22" clock implying a live feed; REC on BACKYARD; "NO SIGNAL" without a picture. Radar: a sweeping placeholder. Air purifier: a 10% cyan radial glow (`components.css:4493-4502`) over the filter % readout. Moon: emoji. Wind: needle over the value. Laundry and Appliance idle: dash glyphs. Timer: ACTIVE at 0:00 with an empty ring.
Recommendation: R12: no animation, clock or REC without real data; neutral frame, one line of copy, edit-mode action. Per pane: Camera "No snapshot yet" and placeholder text matching the label; Radar static frame plus "Add a radar map URL"; Purifier glow moved off the text or removed (D9); Moon mdi phase icon plus phase name; Wind needle behind the value or value below the dial; Appliance idle "Idle" plus last finished time; Timer "Idle" or "Done" (C9, C17).

**G-DATA-12 (medium) Demo-data and template bugs read as pane defects.**
Evidence: `sensor.outdoor_humidity` is missing from MockHass but used by Showcase (`sampleLayouts.ts:357-362`) and Homestead Ops (`:261-266`): an UNMAPPED pane next to a Weather pane already showing humidity 62%. `fakeHistory` (`MockHass.ts:619-629`) produces unrealistic walks. Sankey defaults do not balance. The demo scenario shows leak and sump alarms active on the Showcase. person.user_2 never leaves. Weather wind disagrees with the wind sensors. Starter CLIMATE's comment promises a UPS bar it does not have. Showcase description says "~25 tiles" (it has 36; `sampleLayouts.ts:549`); `sampleLayouts.ts:100` contains an em dash character; "+ NEW TAB" is a fake button; LightFan's registry description mentions a slider and speed picker that were removed on purpose (`LightFanTile.tsx:14-15`).
Recommendation: Add `sensor.outdoor_humidity` = 62 (device_class humidity) (C1). fakeHistory: a mean-reverting walk clamped by device_class that eases into the current value over the last 10 points. Sankey: sources grid + solar (+ battery discharge), consumers split HOME into named circuits that sum to the total. Demo scenario: one door open (warn) and propane low (warn), all leak and smoke clear; show alarm states on the Components page. Friendly demo people ("Alex", "Sam", "Guest"), one away or at "Work". Align weather wind with the wind sensors. Swap one of Network/Speedtest for UDM or Starlink in Showcase and Starter. Fix the descriptions and the em dash (C8).

**G-DATA-13 (medium) Control copy is ambiguous: action vs state, icon-only buttons, device-specific verbs.**
Evidence: AirPurifier's first mode chip reads OFF when the purifier is on and ON when it is off, and is styled active when off (`AirPurifierTile.tsx:101, 104`). Its pill "50%" has no noun. Vehicle lock and unlock are emoji-only buttons. Scene and SpeedTest verbs are device-specific.
Recommendation: Power is its own toggle, not a chip in the mode row; icon buttons get text at regular width and up (tooltips are not labels on touch); device-neutral verbs ("Run scene", "Lock", "Start climate") (C17).

**G-DATA-14 (low) Welcome tab copy overpromises and its layout uses section headers as fake cards.**
Evidence: Code only (no Welcome screenshot): `welcomeLayout` (`sampleLayouts.ts:72-134`) is built entirely from HeaderTiles: an 18px title, an 11px tracked subtitle (`components.css:3479-3484`), no surface; three 4x5 "cards" with counts that go stale.
Recommendation: Real cards with one working button each, truthful copy (draft in the content review: "Start from a template", "Add your devices", "Arrange it"), dismissible ("Hide welcome") instead of a permanent tab (D11, C33).

### 6.5 Edit chrome and registry (G-EDIT)

**G-EDIT-1 (high) The registry has no size range, the editor allows sizes no pane was designed for, and its presets mislabel pixels.**
Evidence: `TileMeta` has only `defaultColSpan` and optional `defaultRowSpan` (`types.ts:65-68`); the editor resizes in 1-cell steps. Overflow at S-3x5: 15 types (Blinds, Calendar, ClimateThermostat, Curtain, HVACSchedule, Heatmap, Homelab, LightFan, Plot, SunMoon, TodoList, WeatherRadar, Weather, WeeklyDigest, WindCompass); at W-6x6: 10 types; 7 defaults leave 85 to 155px empty. Presets in `types.ts:73-92` mislabel px (fallback "140px" renders 188px; "2 grid rows" at `:66`); Inspector says "rows of 20px" (`Inspector.tsx:175`).
Recommendation: `PaneSizeSpec` with `sizes`, `default`, `grows`, `phone`, per-look specs and slot-conditional classes (5.8; values in 7.10); snapping to the nearest whole (w, h) class with right-edge clamp, class buttons in the Inspector, keyboard steps (5.9); stale comments fixed (C5, C18).

**G-EDIT-2 (low) Edit chrome covers the header pill and exposes internals.**
Evidence: `edit-inspector-1440.png`: the Weather pill is clipped behind the edit actions; the title reads "Weather / WeatherTile"; "HEIGHT (ROWS OF 20PX)"; the icon field shows "mdiWeatherPartlyCloudy"; entity rows read "[DEMO] weather.home - Home Weather"; LABEL is empty with no placeholder. The banner hint says "Drag handle" (`EditModeBanner.tsx:66`) though the whole pane drags; the banner has ten buttons and pushes the first pane to about y=279.
Recommendation: Selection chrome must not cover the pane header. PR4 carry-forward rules: no type names, mdi identifiers or px in copy; sizes as "Small / Medium / Large"; the effective label as the label field's placeholder; entity rows show friendly name, area, then the id in small mono; LIVE/DEMO as a chip; Reset away from Done in an overflow menu; helper text matches the interaction ("Drag a pane to move it"); palette entries preview with the dragged entity's real value; descriptions say what the user sees, not "ECharts" or "pill" (C22).

**G-EDIT-3 (low) Editing always renders the 12-column grid, and the inspector takes a further 440px.**
Evidence: `DashboardGrid.tsx:50-53` returns CANONICAL_COLS whenever editing; at 358 a column is 22.5px. `.overview--inspecting` adds `margin-right: 440px` from 701px viewports (`components.css:6926-6930`), so a 1024 tablet edits on a 552px, 12-column canvas (about 39px columns).
Recommendation: Below about 900px of canvas, edit in a list mode (reorder, hide on this device, pick look, pick size); on tablets the inspector becomes an overlay sheet (C22).

**G-EDIT-4 (low) Per-breakpoint manual layouts are an all-or-nothing dead path.**
Evidence: `DashboardGrid.tsx:55` uses manual layouts only if every tile has one for the breakpoint; `dashboardStore.ts:276` strips layouts on duplicate, and newly added tiles never have one, so any add or duplicate silently reverts the view to auto-reflow. No editor UI writes them.
Recommendation: Replace with per-pane, per-device overrides: visible on {desktop, wall, phone, tv} plus a size override (C22).

**G-EDIT-5 (low) "Tidy sizes" through `repairLayout` can scatter tiles, and same-(y, h) bands miss stacks.**
Evidence: `repairLayout` (`grid.ts:123-160`) moves a colliding tile to `findFreeSlot`, which scans rows left to right from the tile's own row (`grid.ts:66-82`), so a pushed tile can land in another column. Showcase y13 has a stack (Value 3x5 x2 over Clock 6x4 beside SunMoon and Wind 3x9) that a (y, h) band rule misses.
Recommendation: Sections delimited by full-width HeaderTiles, stacks snapped to sum to the band, shift-below, `repairLayout` only as a safety net (5.12, C18).

**G-EDIT-6 (low) Gauge and ring keep their value inside the visual, so the look switcher needs a primary placement option.**
Evidence: `GaugeTile.tsx:98-99` and the donut center (`components.css:745-757`) put the value in an overlay inside the arc; an always-on-top primary would break the look the owner likes.
Recommendation: Primary placement per look: `top` (Value, trend, bar), `side` (Tank), `visual` (Gauge, ring) (R1, C19).

---

## 7. Per-pane evaluations

How to read this section:

- **Sizes** are grammar classes (5.2). Pane reviews proposed spans like 3x3, 3x5, 3x6 or 4x5; these are translated to the nearest class and the translation is noted where it changes the content plan. Grammar S has a 68px body, smaller than the 94px of the S-3x5 capture, so some S plans below are trimmed. The same values, plus `grows`, `phone`, look family and the interim default, are tabulated in 7.10; the registry is filled from that table.
- **Direction:** pane-specific differences between Direction A and B (D12). "Neutral" means the plan holds under both; label case, the hero face and token values still change globally through C24, C25 and C29 and are not repeated per pane.
- **Content by size** uses the render classes: S, M (also T unless stated), W/L (side-by-side compositions; W is the one-row version, L adds a row), XL. Review plans written for W-6x6 map to W/L; plans written for L-6x12 map to XL.
- **Problems** that restate a global finding cite it (for example "G-COMP-1") instead of repeating the evidence. Every pane in this section is affected by G-COMP-1 unless noted.
- Pane-level fixes that proposed `container-type: size` on `.tile__body`, or a `--type-hero` sized with cq units on the body, are superseded by 5.4 to 5.6.
- **Effort:** S = under a day, M = one to three days, L = more, for one person familiar with the code.

### 7.1 Single value and state panes

Group pattern: Value, Status, Alarm and Toggle have identical vertical metrics at every size (S-3x5 emptyBottom 47 / gap 42, M-3x9 103 / 98, W-6x6 61 / 56, L-6x12 145 / 140) because each is a header plus one 17px token; only fillW differs. Templates stretch them on purpose ("Compact value/status h=5-6", `sampleLayouts.ts:328-334`), though they naturally fit h4 (default emptyBottom 13 to 33). MockHass stamps `last_changed` with page-load time for every entity (`MockHass.ts:11-18`), so every "since" line below needs C8 first. Person hardcodes a 48px avatar and 16px initials (`components.css:2034-2035, 2043`). Merge direction: Status + Alarm become one State pane; Toggle + Button + Scene become one Action pane; Person becomes a look of PresenceList; Value hosts the PR4 number family.

#### ValueTile
Verdict: a 17px number with a 10px unit pinned to the center of whatever box it gets; every size above S is mostly empty, and the reading is weaker than its own section header.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Value-1 | high | fill | One centered line; extra height becomes equal bands (G-COMP-1) | L-6x12 gap 140 / emptyBottom 145; M-3x9 98/103 |
| P-Value-2 | high | hierarchy | Hero is 17px, smaller than the 18px section header; the same 54 degrees is 36px in Weather; merge partners already use 24px | `tokens.css:59-60`; `showcase-metrics.json` |
| P-Value-3 | medium | color | No thresholds means ok, so border and icon go green unevaluated (G-TYPE-3) | `ValueTile.tsx:20` |
| P-Value-4 | medium | typography | Unit uppercased: kWh becomes KWH (G-TYPE-11) | `components.css:313` |
| P-Value-5 | medium | content | No secondary content although 24h history and last_changed exist | `ValueTile.tsx:60-67` |
| P-Value-6 | medium | data | Templates reference `sensor.outdoor_humidity`, missing in MockHass (G-DATA-12) | `sampleLayouts.ts:261-262, 357-358` |
| P-Value-7 | low | content | Missing state puts lowercase "unmapped" in the value slot and repeats it in the pill | `ValueTile.tsx:46-48`; `showcase-tiles/07` |
| P-Value-8 | low | data | A trend tier would refetch 24h per pane on every state change (G-DATA-6) | `HassStore.ts:94, 249` |
| P-Value-9 | low | consistency | Header right slot empty while neighbors carry chips; fill it only with freshness, never the value | `ValueTile.tsx:62` |

Content by size:
- S: hero (30px step) plus one line: 24h delta ("+2.1 vs 24h") or "L 41 / H 58". The hairline sparkline the review proposed for 3x5 does not fit the 68px grammar body; it moves to M.
- M: hero top-left, 24h area trend filling the middle, footer min / avg / max; threshold bands on the trend when thresholds exist.
- W/L: left 35 to 40%: hero, delta, "updated 2 min ago"; right: trend at full body height with min and max at its ends (fixes fillW 0.14).
- XL: hero, trend with threshold bands, stat row (now / min / avg / max). This is the Plot or trend look; after PR4 the pane switches looks instead of keeping a bare number. A time axis and 7d or 30d ranges need C16 and C32.

Sizes: number look S only (default S). M, W and L arrive with the trend tier (after C16) as the trend look (C19). **Resolved:** the review's default 3x5 is replaced by S; the composition review keeps W for trend and MultiMetric because a wide single number repeats the Clock 6x4 problem.
Anatomy: header (icon, label; right slot freshness or threshold state, never the value); hero under the header, left-aligned, value and unit on one baseline, unit not uppercased; context line pinned bottom; flex trend between them, only when it can be at least about 40px tall.
Merge: host of the PR4 number family (Value, Gauge, Donut, Tank, Bar, Sparkline).
Fixes: slot migration as the reference tile (5.7); hero role; idle when no thresholds; units verbatim; MissingState for not-found.
Effort: M.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### StatusTile
Verdict: looks like a broken pane: a muted gray "OFF" with no pill, no border and nothing else; for a garage door it does not even say Closed.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Status-1 | high | content | State map is ON/OFF and ignores device_class; the registry default (garage door) renders "OFF" (G-DATA-9) | `StatusTile.tsx:19-22`; `tileRegistry.tsx:141` |
| P-Status-2 | high | fill | A single 17px word centered; empty at every size above S (G-COMP-1) | L-6x12 gap 140 |
| P-Status-3 | medium | color | Healthy "off" uses the missing-entity style | `components.css:296-298` overridden by `6586-6593` |
| P-Status-4 | medium | consistency | No pill and no border when idle, unlike its twin AlarmTile | `sheets/StatusTile.png` vs `sheets/AlarmTile.png` |
| P-Status-5 | medium | content | Ignores last_changed ("Closed for 3 h" is free on live HA) | `StatusTile.tsx:43-50` |
| P-Status-6 | low | iconography | Static mdiDoor whatever the state; open and closed variants exist | `tileRegistry.tsx:144` |

Content by size:
- S: hero "Closed", "since 07:42", state icon on the right. No new data.
- M: hero, duration, 24h on/off timeline pinned bottom, "opened 4x today" (needs `useStateHistory`, C16).
- W/L: icon, hero and duration left; 24h timeline with hour ticks right (same data). Do not offer until the data exists.
- XL: not supported (a change list is NotificationFeed territory).

Sizes: S (default S); M and W after C16.
Anatomy: header pinned top; hero state word from device_class, left under the header; duration line under it; state icon tinted only for warn or alarm.
Merge: one State pane with AlarmTile ("state" and "alert" looks).
Fixes: `stateText()` for the default text (door, garage_door, window Open/Closed; motion Detected/Clear; moisture Leak/Dry); own class for the missing state; last_changed line; state-aware icon.
Effort: M.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### AlarmTile
Verdict: the most safety-relevant pane shows its alarm as a 17px word mid-pane, says the same thing twice, and shows CLEAR in green when the sensor is unavailable.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Alarm-1 | high | data | unavailable or unknown renders CLEAR with green border and pill (G-DATA-1) | `AlarmTile.tsx:19-29` |
| P-Alarm-2 | high | content | Pill and body repeat each other: CLEAR / CLEAR, ACTIVE / ALARM | `AlarmTile.tsx:29, 36`; `showcase-tiles/11` |
| P-Alarm-3 | high | hierarchy | An active alarm gets the same 17px hero as a temperature and is the smallest hero in its row; escalation is red text, a pill and a 2px bar | `components.css:155-177, 418-439` |
| P-Alarm-4 | medium | content | No device-class meaning (smoke and leak both say ALARM) and no trip time | `AlarmTile.tsx:36` |
| P-Alarm-5 | medium | fill | Template placements (Showcase 2x8, Starter 3x6) exceed what this pane can fill | `sampleLayouts.ts:205-214, 397-406` |
| P-Alarm-6 | low | interaction | Two pulses out of phase (1.8s box-shadow, 1.6s dot), no reduced motion (G-TYPE-14) | `components.css:157, 438` |
| P-Alarm-7 | low | consistency | Missing state "n/a" with an "unavail" pill (G-DATA-4) | `AlarmTile.tsx:21-22` |

Content by size:
- S, clear: "Clear" one step below hero size, muted, "since Nov 28", no pill. Active: icon, "Leak detected" and "for 32 min" on a red-tinted fill.
- M: not supported (block it); a related reading (moisture %, CO ppm) can join the S layout when space allows.
- W/L: banner (W only): tinted icon block left (about 1/4 width), headline, location from the label, since/for on the right.
- XL: not supported; several alarms belong in a list pane with an alert look, or the AlarmChips strip.

Sizes: S, W (default S).
Anatomy: three layouts (clear, active, offline). Clear is quiet; active uses a large icon, headline at hero size, red fill tint; offline is warn for safety classes.
Merge: the "alert" look of the State pane; entity-first picks it for safety device classes.
Fixes: route through the display-state classifier (C6); drop the pill when the body shows the state; device-class headline table ("Smoke detected", "Leak detected", "CO detected"); trip time from last_changed; one pulse, static under reduced motion.
Effort: M.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### ToggleTile
Verdict: a one-row control (OFF plus a 30x16 switch) centered in a pane 3 to 9 times taller than the row; at wide sizes the word and the switch end up about 600px apart.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Toggle-1 | high | fill | Single row centered (G-COMP-1) | L-6x12 gap 140 |
| P-Toggle-2 | medium | alignment | `space-between` pushes label and control apart as width grows | `components.css:318-322`; W-6x6 crop |
| P-Toggle-3 | medium | content | No brightness, on-for duration, state-aware icon or on-state emphasis | `ToggleTile.tsx:35-41` |
| P-Toggle-4 | medium | interaction | role=button with no aria-checked; switch is aria-hidden | `BaseTile.tsx:34-35`; `ToggleTile.tsx:38` |
| P-Toggle-5 | medium | data | Unavailable switch shows OFF and still sends toggle calls | `ToggleTile.tsx:16, 26-32` |
| P-Toggle-6 | low | data | Picker allows only switch and light (not input_boolean, fan) | `tileRegistry.tsx:197` |
| P-Toggle-7 | low | interaction | 30x16 switch reads tiny on a wall tablet | `components.css:333-357` |

Content by size:
- S: state row (state-aware icon, "On"/"Off" with on-state accent, switch at least 40x22), "for 25 min"; lights add "80%" from brightness.
- M, W/L, XL: not supported. A brightness slider belongs to Slider or LightFan.

Sizes: S only (default S). The review's 3x3 default is not in the grammar; S has room for the row plus the duration line. A 2x2 form is impossible today (h2 is 48px; `.tile` min-height 64px).
Anatomy: compact control, top-anchored; first row icon, state word, switch; second row duration or brightness. Whole pane is the target (R13).
Merge: "switch" look of the Action pane.
Fixes: capped-width row instead of space-between; enlarge the switch; `role="switch"` and `aria-checked`; last_changed and brightness; display-state classifier, disabled when offline; add input_boolean and fan to the picker.
Effort: S.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### ButtonTile
Verdict: a full-width button floating at mid-height; state and action share one boxed uppercase style, so CLOSED and OPEN read as two conflicting states.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Button-1 | high | content | State (pill) and action (button) look the same; the state, which matters most, is the small one | `showcase-tiles/29`; `components.css:228-238, 594-604` |
| P-Button-2 | high | fill | Button centered; empty band grows with height (G-COMP-1) | L-6x12 gap 132; M-3x9 emptyBottom 95 |
| P-Button-3 | medium | interaction | Button about 34px tall (under 44); at W and L a 653px target for one word | `components.css:595-601` |
| P-Button-4 | medium | content | No last_changed, no opening/closing styling, no Stop for covers despite supported_features | `ButtonTile.tsx:52-77` |
| P-Button-5 | medium | data | Unavailable entity still shows an enabled button | `ButtonTile.tsx:42-50` |
| P-Button-6 | medium | data | Default service `${domain}.toggle` with an unrestricted picker fails for lock and button domains | `ButtonTile.tsx:59-61` |
| P-Button-7 | low | content | Generic default labels ("TOGGLE", "OPERATE"); pill idle with no states map | `ButtonTile.tsx:31`; `tileRegistry.tsx:216` |

Content by size:
- S: state word with state icon, one verb button (44px on coarse pointers) pinned bottom; no separate duration line.
- M: hero state, "Closed 3 h ago", an Open / Stop / Close row from supported_features, position % for covers.
- W/L: W only: icon, hero and duration left; a content-sized button group right.
- XL: not supported.

Sizes: S, M, W (default S). **Resolved:** the review's default 3x6 is not in the grammar; S fits state word plus button (68px body), and covers with a three-button row take M.
Anatomy: readout on top, actions at the bottom; buttons are verb-only so they cannot be mistaken for state.
Merge: "button" look of the Action pane; Vehicle commands and the Blinds Open/Close row could reuse it.
Fixes: state as hero and verb-only buttons; action row pinned bottom with capped width; per-domain default service map (cover open/close/stop, lock lock/unlock with confirm, button press); disabled when offline.
Effort: M.
Direction: neutral.

#### SceneButtonTile
Verdict: a centered name and a "TAP TO ACTIVATE" hint under a hardcoded "SCENE" header and a constant READY pill; it explains itself instead of looking tappable.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-SceneButton-1 | high | content | Header hardcoded to "SCENE"; READY is a constant; neither carries information | `SceneButtonTile.tsx:27, 30` |
| P-SceneButton-2 | high | fill | Centered content floats as the pane grows (G-COMP-1) | L-6x12 gap 129 / emptyBottom 135 |
| P-SceneButton-3 | medium | color | Default status info puts a permanent blue border on a pane with no status; the registry exposes alarm as a decorative choice | `SceneButtonTile.tsx:13`; `tileRegistry.tsx:944-949` |
| P-SceneButton-4 | medium | alignment | Only centered pane in the group; breaks the left edge | `components.css:2162-2163` |
| P-SceneButton-5 | medium | content | Ignores the scene's state (its last activation timestamp in live HA) | `SceneButtonTile.tsx:14-38` |
| P-SceneButton-6 | medium | data | No missing-entity handling: shows the raw id and still calls scene.turn_on | `SceneButtonTile.tsx:14-22` |
| P-SceneButton-7 | low | interaction | Affordance carried by copy ("TAP TO ACTIVATE"), wrong on desktop and TV | `SceneButtonTile.tsx:35` |
| P-SceneButton-8 | low | consistency | Flash color is a hardcoded rgba | `components.css:2183` |

Content by size:
- S: icon (24 to 28px), name at title size, "Last run 19:02". No new data.
- M: not supported. W/L: a multi-scene strip (2 to 4 scenes as equal buttons) needs an entity-list prop (schema change only).
- XL: not supported.

Sizes: S (default S); W as the multi-scene look later. The review's 3x3 default was found too short for the stacked layout (body about 38px); grammar S fits it.
Anatomy: the whole pane is the button: raised surface, hover and press states, no status border; icon top-left, name, last-run line.
Merge: "scene" look of the Action pane (service scene.turn_on, no state readout).
Fixes: label or friendly_name in the header (or no header); remove READY; status idle and remove status from the schema; left-align; drop the hint text; MissingState; "Run scene" verb in aria-label.
Effort: S.
Direction: neutral.

#### PersonTile
Verdict: an avatar with name and zone, where the name and the zone each appear twice, centered in a pane that grows only empty space.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Person-1 | high | content | Four text items carry two facts (header and body name; pill and body zone) | `PersonTile.tsx:36-44` |
| P-Person-2 | high | fill | Fixed centered composition (G-COMP-1) | L-6x12 gap 135 |
| P-Person-3 | medium | hierarchy | The zone, which people look for, is a 10px muted label | `components.css:2085-2094` |
| P-Person-4 | medium | content | No "since"; not_home renders "NOT HOME" instead of "Away" | `PersonTile.tsx:31-33` |
| P-Person-5 | low | iconography | mdiAccount header icon duplicates the avatar | `tileRegistry.tsx:918` |
| P-Person-6 | low | data | Unavailable person gets status info (blue ring) and zone UNAVAILABLE | `PersonTile.tsx:22-31` |

Content by size:
- S: avatar (48 to 56px) with ring, name, zone as hero, "since 16:12".
- M: not supported in the grammar (the review's 4x5 has no class); distance from home belongs to a future M look if wanted.
- W/L: avatar and text left, 24h zone timeline right (needs C16).
- XL: not supported; several people belong in PresenceList.

Sizes: S (default S); W after C16.
Anatomy: no header label; the name appears once, in the body; the avatar anchored left.
Merge: single-entity look of PresenceListTile.
Fixes: name and zone once each; zone at hero size; Home/Away via `stateText()`, other zones as sent; since from last_changed; home is `active`, not ok (G-TYPE-2); avatar size on tokens.
Effort: S.
Direction: neutral.

#### CountdownTile
Verdict: the best fit at its default size (emptyBottom 13), but it ships expired: four "00" boxes under a red pulsing EXPIRED, and larger panes center the same cluster.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Countdown-1 | high | data | Demo target hardcoded in the past, so the default is expired (G-DATA-3) | `MockHass.ts:563-567` |
| P-Countdown-2 | high | color | Expired maps to alarm: red border and pulse forever with repeat none (G-TYPE-2) | `CountdownTile.tsx:77-78` |
| P-Countdown-3 | medium | content | Fixed D/H/M/S cells: 23 days away still ticks seconds; under an hour D and H show 00; "23D" pill repeats the D cell | `CountdownTile.tsx:57-61, 81-100` |
| P-Countdown-4 | medium | typography | Hardcoded 18px digits, 10px target text, rgba border; digits always accent cyan under a red pill | `components.css:5123-5142` |
| P-Countdown-5 | medium | fill | Cluster centered (G-COMP-1) | M-3x9 gap 84 |
| P-Countdown-6 | low | content | Date-only target shows the year and "12:00 AM"; entity.state ignored | `CountdownTile.tsx:15-30, 101` |

Content by size:
- S: hero in the most significant unit ("23 days", "18 h 22 min", ticking "04:31" under an hour), "Sat, Jun 6", repeat chip if set.
- M: not supported. W/L: W only: hero left; DHMS cells or a week strip with the target marked right.
- XL: not supported.

Sizes: S, W (default S).
Anatomy: hero top-left in the most significant unit; target date line; tick only when the shown unit is seconds.
Merge: possible "time until" family with Timer and TrashSchedule.
Fixes: relative demo target (C8); expired is idle, body "Passed May 18" or roll to the next repeat; adaptive granularity; drop the pill or use it for repeat; tokens; `parseHaDate` for date-only targets.
Effort: S.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

### 7.2 Setpoint and device controls

Group pattern: none of the 8 panes grows content. maxInnerGap at L-6x12: Slider 129, Setpoint 126, Vacuum 126, ColorPicker 111, Media 105, Curtain 88. Blinds is the only pane that fills its height (svg `flex: 1`, `components.css:2983-2989`; L-6x12 fillH 0.95). LightFan top-anchors a fixed stack, so its empty space becomes one bottom band (M-3x9 emptyBottom 73, L-6x12 157). Live `unavailable`/`unknown` is unhandled in all 8 panes (Setpoint shows a green ok border on a dead thermostat). Only LightFan and Blinds appear in any template (`sampleLayouts.ts:232-233, 455`); the other six are palette-only. Mock gaps block recommended content (no `volume_level`, `source`, `media_position_updated_at` or `entity_picture` on the media player; no `fan_speed_list` on the vacuum; no `percentage_step` on the fan). A header on/off switch needs a header action slot in BaseTile (the pill is a plain string today, `BaseTile.tsx:9, 42`). The light+fan device pick rule for PR4 needs device-registry grouping (`hass.devices`/`hass.entities`), which Realm does not read yet. Hero type must scale on both axes (fit to width); height-only scaling overflows narrow panes. Merge direction: Setpoint becomes the Compact look of a Climate pane; Slider and ColorPicker become Dimmer and Color looks of a Light pane; Curtain and Blinds become one Cover pane.

#### SetpointTile
Verdict: one PV/SP line plus two thin buttons; larger panes only add empty bands, and current and target are nearly the same size with only an arrow between them.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Setpoint-1 | high | fill | Two-row block floats mid-pane (G-COMP-1) | M-3x9 gap 84, L-6x12 gap 126 |
| P-Setpoint-2 | high | data | unavailable/unknown climate shows as healthy: status ok, green border | `SetpointTile.tsx:17, 42-43` |
| P-Setpoint-3 | high | hierarchy | Current (14px, dimmer) and target (17px) sit either side of an arrow with no PV/SP labels | `components.css:371-378`; `SetpointTile.tsx:47-59` |
| P-Setpoint-4 | high | interaction | +/- buttons about 22px tall with 13px glyphs; 325x22 stripes at W (G-DEV-2) | `components.css:394-405` |
| P-Setpoint-5 | medium | interaction | Rapid taps do not add up: each computes from the last reported target, no pending state | `SetpointTile.tsx:35-40` |
| P-Setpoint-6 | medium | content | heat_cool (low/high targets) shows n/a and buttons do nothing; hvac_action ignored | `SetpointTile.tsx:28, 37, 46` |
| P-Setpoint-7 | medium | color | Heat mode drives tile--warn (G-TYPE-2) | `SetpointTile.tsx:42-43` |
| P-Setpoint-8 | low | typography | Unit repeated after both numbers at 10px; live climate entities likely carry no unit_of_measurement, so a bare degree sign shows (reviewer fairly sure, not verified live) | `SetpointTile.tsx:30, 50, 57`; `MockHass.ts:133` |
| P-Setpoint-9 | low | consistency | "Build from HA" puts every climate entity here at the cramped 3x4 | `starterFromLive.ts:41` |

Content by size:
- S: stepper [-] SP [+] across the body with SP as hero, one PV/action line ("Room 68 · Heating"); pill shows hvac_action. At 175px: two 36px buttons and a smaller SP.
- M: stepper on top, PV/action line, mode segment from `hvac_modes` pinned bottom; heat_cool shows two compact steppers.
- W/L: PV large left with "Room" label and action; stepper center; modes right (2x2 at L); fan_modes chips if present.
- XL: hands off to the Thermostat look.

Sizes: S, M, W, L (default S). The review's 3x5 default is replaced by S (68px body fits a 30px SP and one line).
Anatomy: header (pill = hvac_action); hero row is the stepper as one unit; PV labeled; modes in the footer.
Merge: Compact look of the Climate pane (with ClimateThermostatTile as the Full look).
Fixes: rebuild as a stepper; shared control sizing (`--touch-min`); local pending target with debounce; heat_cool support; heating is `active` with `--mode-heat` on the numeral; display-state classifier; Build from HA picks Climate at M.
Effort: M.
Direction: neutral.

#### SliderTile
Verdict: clean at 3x4, but it is one number and one 6px track that float mid-pane at every larger size, and the only way to turn the light off is to drag to 0.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Slider-1 | high | fill | Content never grows (G-COMP-1) | M gap 87, L gap 129 |
| P-Slider-2 | high | interaction | No on/off control; an off light shows "0 %" instead of "Off" | `SliderTile.tsx:32-37, 47-55` |
| P-Slider-3 | medium | interaction | 18px input, 6px track, 14px thumb (G-DEV-2) | `components.css:1109, 1118, 1142` |
| P-Slider-4 | medium | hierarchy | Hero 17px at every size; "%" is a 10px uppercase tracked label | `components.css:1090-1099` |
| P-Slider-5 | medium | data | Unavailable light renders "0 %" with an OFF pill and a working slider | `SliderTile.tsx:22, 32-41` |
| P-Slider-6 | low | content | Pill ON repeats the value; last_changed unused | `SliderTile.tsx:63` |
| P-Slider-7 | low | consistency | Description promises a generic 0-100 value but the schema allows only light and hides min/max/step | `tileRegistry.tsx:272-277` |

Content by size:
- S: value or "Off" as hero, on/off switch in the header action slot, thick slider pinned to the bottom edge.
- M: large value, "on since" line, a preset row, slider at the bottom (or a vertical-fill look where the body is the slider).
- W/L: value left, slider across the middle, presets right; switch in the header.
- XL: not supported without brightness history.

Sizes: S, M, W (default S). The review's 3x5 default (for a 24px thumb) becomes S; verify the 24px thumb fits the 68px body with the harness.
Anatomy: header with on/off switch; value top; slider anchored bottom.
Merge: Dimmer look of a Light pane (with ColorPicker as Color and Toggle for on/off-only lights).
Fixes: BaseTile header action slot plus switch; "Off" hero; shared slider with size tiers (track 6/10px, thumb 14/24px); display-state classifier; schema honesty.
Effort: M.
Direction: neutral.

#### ColorPickerTile
Verdict: the most complete small pane in the group, but it shows the wrong color, overwrites the bulb's saturation when touched, leads with an rgb() string, and adds nothing when taller.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-ColorPicker-1 | high | data | rgb_color reduced to a hue and re-rendered at full saturation; swatch never matches a desaturated bulb; white maps to red | `ColorPickerTile.tsx:47-62, 79-87`; `MockHass.ts:74` |
| P-ColorPicker-2 | high | interaction | Touching hue sends a full-saturation rgb_color and destroys the bulb's saturation | `ColorPickerTile.tsx:94-99` |
| P-ColorPicker-3 | medium | content | "rgb(255, 85, 0)" readout (11px mono) means little; brightness shown twice | `components.css:1813-1822` |
| P-ColorPicker-4 | medium | content | No color_temp; a hue slider cannot produce white | `ColorPickerTile.tsx:79-82` |
| P-ColorPicker-5 | medium | fill | M and L center the block; swatch stays 38px (G-COMP-1) | M gap 69, L gap 111 |
| P-ColorPicker-6 | low | consistency | Two sliders styled differently; inline rgba border and glow | `components.css:1803-1805, 1836, 1895` |

Content by size:
- S: swatch plus label row, hue or temperature slider, brightness slider (needs a compact mode at 68px body: drop the label row).
- M: larger swatch, 6 preset chips (props), Color/White toggle (white only when supported_color_modes allow), sliders at the bottom.
- W/L: square preview at body height left; label, presets and two sliders right.
- XL: hue/saturation wheel, vertical brightness, presets, effect picker if `effect_list` exists.

Sizes: S (with compact mode), M, W, L, XL (default M). The review's 3x7 "mid" default maps to M.
Anatomy: header with on/off switch; swatch scales with height up to about half the body; color name or temperature in words instead of rgb().
Merge: Color look of the Light pane, picked when supported_color_modes include hs/rgb/xy/rgbw/rgbww.
Fixes: render the swatch from rgb_color/hs_color directly; commit hue as hs_color [hue, current saturation]; replace the rgb() readout; color_temp support; shared slider style; tokens.
Effort: M.
Direction: neutral.

#### LightFanTile
Verdict: the intended side-by-side toggles never render: a leftover legacy CSS block stacks them vertically, so the pane overflows at 3x5 and 6x6.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-LightFan-1 | high | overflow | Legacy `.lightfan-tile` block (flex column) overrides the round-6 grid; dead selectors follow | `components.css:2924-2929` overridden by `4513-4632` |
| P-LightFan-2 | high | color | On-states are large filled slabs (inline copy of `--status-warn-bg` plus warn) that dominate the Controls row | `components.css:2952-2966`; `smart-home-starter-1440.png` |
| P-LightFan-3 | medium | data | No missing or unavailable path: renders OFF and stays clickable | `LightFanTile.tsx:22-36` |
| P-LightFan-4 | medium | content | Fan percentage, direction, preset_modes and light brightness ignored even at L, while the description and WIKI still promise them | `MockHass.ts:66-70, 476-482`; `tileRegistry.tsx:1268`; `WIKI.md:172` |
| P-LightFan-5 | low | content | Pill "BOTH ON" repeats the per-button states | `LightFanTile.tsx:43` |
| P-LightFan-6 | low | typography | Each button stacks two small tracked labels; reads as a placard, not a control | `components.css:2967-2975` |
| P-LightFan-7 | low | consistency | Default label "CEILING" stored uppercase; required label with a hard-coded fallback ignores friendly names | `tileRegistry.tsx:1272, 1277`; `LightFanTile.tsx:17` |

Content by size:
- S: two side-by-side toggle buttons filling the body (about 150 x 68 each); pill shows fan % or is dropped.
- M: toggles on top; a brightness slider under the light; under the fan a speed segment (steps from `percentage_step`, which the mock lacks, or 3 to 4 fixed steps) and a direction button if direction exists.
- W/L: two halves with a hairline divider, each toggle left and its slider or segment right.
- XL: not needed.

Sizes: S, M, W (default S). Composition's fit table lists LightFan at 154px (M) because of the CSS bug; after the legacy block is deleted, the side-by-side layout needs about 70px. Verify S with the harness before relying on it.
Anatomy: two equal columns (light | fan), each a self-contained control: state-tinted icon, name, state word.
Merge: stays a device-composite pane (light slot + fan slot); PR4's device drop produces exactly this for ceiling fans.
Fixes: delete `components.css:4513-4632` (restores the grid and removes the overflow at S, W and 4x6; C9); tokenized on-state (`active`, not warn; tokens instead of the rgba at `:2958` and `:2937`); display-state classifier per slot, button disabled when its entity is missing; progressive disclosure at M and W; drop or repurpose the BOTH ON pill; update the registry description and `WIKI.md:172, 363`; store "Ceiling" and make the label optional with a friendly-name fallback.
Effort: M (S for the CSS deletion alone).
Direction: A vs B: button labels follow the label style (A: one condensed uppercase word over the state; B: sentence case with the state on the same line); either way one label per button, not two stacked (P-LightFan-6).

#### CurtainTile
Verdict: the "animated curtain" is a fixed 70px dark sketch that reads as an empty frame at 80% open; it clips OPEN/CLOSE at 3x5 and is a stamp in the middle of a 6x12 pane.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Curtain-1 | high | fill | Illustration fixed at 70px; never grows | `components.css:4641-4644`; `sizes/L-6x12/CurtainTile.png` |
| P-Curtain-2 | high | overflow | At S the only actions (OPEN/CLOSE) are clipped | `sizes/S-3x5/CurtainTile.png`, emptyBottom -9 |
| P-Curtain-3 | high | data | Unavailable cover loses current_position and renders 0% (closed), idle border | `CurtainTile.tsx:17, 24-28` |
| P-Curtain-4 | medium | color | Low contrast panels on a near-black window; at 80% open the picture reads empty | `CurtainTile.tsx:41-43, 60, 66, 85` |
| P-Curtain-5 | medium | content | No STOP although supported; OPEN/CLOSE enabled at 100/0; slider shown regardless of SET_POSITION | `CurtainTile.tsx:103-124` |
| P-Curtain-6 | medium | hierarchy | Only numeric readout is the 10px pill "80%" (G-TYPE-9) | `CurtainTile.tsx:47` |
| P-Curtain-7 | low | iconography | Default icon mdiWindowOpen, same as Blinds | `tileRegistry.tsx:1299` |
| P-Curtain-8 | low | consistency | Missing entity shows a bare "n/a"; inline rgba in the SVG | `CurtainTile.tsx:17-22, 60, 74, 97` |

Content by size:
- S: no illustration: cover glyph, "80% open" as hero, open/stop/close icon buttons at the bottom; slider only at 300px+ width.
- M: position hero on top, illustration flexing in the middle, slider plus open/stop/close at the bottom.
- W/L: illustration left (width-capped), hero, slider and buttons right.
- XL: L at a larger scale; cap the illustration column (a 100:60 drawing at 290px tall would be 483px wide and leave about 160px for controls).

Sizes: S, M, W, L (default M). The review's 3x7 default maps to M.
Anatomy: shared Cover anatomy: header (pill Opening/Closing only), hero position, illustration in the flex slot, controls in the footer.
Merge: one Cover pane with Blinds; look from device_class (curtain, blind/shade, garage/gate/door, awning).
Fixes: svg `flex: 1; min-height: 0`, hidden at S; landscape layout at W/L; fabric color token with real contrast; STOP and supported_features gating; display-state classifier; distinct icon.
Effort: M.
Direction: neutral.

#### BlindsTile
Verdict: the only control that fills its height, but by stretching one vertical stack: it overflows at 3x5 and shrinks the window to a stamp in landscape panes.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Blinds-1 | high | overflow | svg min-height 70px + slider + buttons (about 127px) exceed the 3x5 body; actions clipped | `components.css:2978-2989, 3499-3509` |
| P-Blinds-2 | high | data | Unavailable cover renders 0% (closed), idle border | `BlindsTile.tsx:18, 25-29` |
| P-Blinds-3 | medium | fill | In landscape panes the illustration is height-bound with large side gutters | `sizes/W-6x6/BlindsTile.png` |
| P-Blinds-4 | medium | content | No STOP, no tilt, no hero position; "60%" only in the pill with no noun (G-TYPE-9) | `BlindsTile.tsx:50, 117-124` |
| P-Blinds-5 | low | interaction | Horizontal slider controls vertical travel | `BlindsTile.tsx:103-116` |
| P-Blinds-6 | low | color | Inline rgba in the SVG; icon shared with Curtain; slat contrast low | `BlindsTile.tsx:63, 73, 88` |

Content by size:
- S: Cover S (glyph, "60% open" hero, open/stop/close); illustration hidden.
- M: today's M layout plus the position hero and STOP.
- W/L: illustration left at body height with an optional vertical slider; hero and buttons right; tilt slider when current_tilt_position exists.
- XL: L at a larger scale, presets and last_changed.

Sizes: S, M, W, L, XL (default M). Showcase's 2x7 portrait proved the proportion; the grammar's M (3x8) keeps it.
Anatomy: Cover anatomy; thresholds by height class so portrait M keeps its illustration.
Merge: Blinds look of the Cover pane (also device_class shade).
Fixes: replace `min-height: 70px` on `.blinds-tile__svg` with `min-height: 0` and hide the svg at S (`components.css:2988`). Do not just delete the line: the reviewer is fairly sure `min-height: auto` on a flex item with an aspect ratio resolves to about 230px at 336px wide, which would make S overflow far worse. The graphic logic is already correct (60% open draws slats over the top 40%, `BlindsTile.tsx:30`). STOP, tilt, vertical slider option, display-state classifier.
Effort: S.
Direction: neutral.

#### VacuumTile
Verdict: a battery number and three icon buttons: the least content in the group and the most empty space, and an error state renders as neutral gray.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Vacuum-1 | high | fill | Two rows of content at every size (G-COMP-1) | L-6x12 emptyBottom 128, gap 126 |
| P-Vacuum-2 | high | content | fan_speed and last_changed ("docked since") available but not shown | `MockHass.ts:367-372`; `VacuumTile.tsx:24-60` |
| P-Vacuum-3 | high | color | error falls through to idle (gray); returning shows as warn | `VacuumTile.tsx:27-28` |
| P-Vacuum-4 | medium | hierarchy | "BAT 87%" is the de facto hero; what the robot is doing is in the 10px pill | `components.css:2487-2496` |
| P-Vacuum-5 | medium | iconography | 14px ring spinner reads as "loading"; buttons icon-only at every size and about 26px | `components.css:2497-2528`; `VacuumTile.tsx:43-59` |
| P-Vacuum-6 | low | interaction | Start always shown, nothing gated on supported_features | `VacuumTile.tsx:46-48` |

Content by size:
- S: state-tinted robot glyph, state word ("Docked", "Cleaning", "Error") as hero, battery bar; three icon buttons (start toggles to pause when supported).
- M: adds a fan speed segment (needs `fan_speed_list` in the mock) and "Docked since 9:12 AM"; buttons get labels.
- W/L: glyph and state left; battery and fan speed middle; actions right.
- XL: only with a map slot (camera/image entity from the integration); not before that exists.

Sizes: S, M, W (default S). Set the default explicitly; today it is undefined and lands at 7 rows.
Anatomy: hero is the state in words; battery as a bar, not the hero.
Merge: standalone (weak candidate for an appliance family; do not merge in PR4).
Fixes: error is alarm with an "Error" word; returning is active; state hero; fan speed and last_changed; gate controls on supported_features; labeled buttons at regular width; spinner only as a subtle glyph motion, static under reduced motion.
Effort: M.
Direction: neutral.

#### MediaPlayerTile
Verdict: well composed at its natural size, but nothing scales: the 70px art, 13px title and 28px transport stay fixed, so larger panes show the same strip floating mid-pane.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-MediaPlayer-1 | high | fill | Art fixed at 70x70 in a 70px grid column | `components.css:1641, 1648-1649`; M gap 63, L gap 105 |
| P-MediaPlayer-2 | medium | hierarchy | 13px title next to an 11px uppercase artist; almost the same weight, does not scale | `components.css:1713-1728` |
| P-MediaPlayer-3 | medium | content | Album only used as img alt; no volume or source although HA reports them | `MediaPlayerTile.tsx:40, 56, 88-111` |
| P-MediaPlayer-4 | medium | data | Progress frozen between updates; should extrapolate from media_position_updated_at while playing | `MediaPlayerTile.tsx:42-44` |
| P-MediaPlayer-5 | medium | fill | Scaling art without a real picture turns the placeholder into a large gray square (about 290px at XL) | `MockHass.ts:251`; `MediaPlayerTile.tsx:55-61` |
| P-MediaPlayer-6 | low | content | Idle/off shows "No track", a placeholder and full transport; unavailable the same | `MediaPlayerTile.tsx:26, 34-38` |
| P-MediaPlayer-7 | low | color | Paused maps to warn (G-TYPE-2) | `MediaPlayerTile.tsx:36` |
| P-MediaPlayer-8 | low | interaction | Equalizer bars animate forever (G-TYPE-14) | `components.css:1665-1705` |

Content by size:
- S: needs a compact mode (fit 107px vs 86 capacity): art at body height, title and play/pause only.
- M: about 110px art, title, artist and album, full-width progress, transport plus volume on the bottom rail.
- W/L: art at full body height; title, artist, album; progress; transport, volume and a source chip on one rail (source only with SELECT_SOURCE).
- XL: large art (only with a real picture), headline title, transport, volume, source select, shuffle and repeat.

Sizes: S (compact), M, W, L, XL (default M). The review's 4x6 default has no grammar class; M fits the measured content.
Anatomy: header pill is source or volume (not PLAYING, which the pause icon already shows); square art anchored left only when `entity_picture` exists; compact Off state with a power button.
Merge: none (a future TV "Remote" look could live here, not for PR4).
Fixes: art sized to the body with `aspect-ratio: 1` only when a picture exists; scale the title; extrapolate progress; volume and source; Off and unavailable states; paused is idle; reduced motion; mock attributes.
Effort: M.
Direction: neutral.

### 7.3 Gauges, fills and charts

Group pattern: every pane draws a fixed-size graphic that the body centers, because of hard caps: tank SVG max-height 200px (`components.css:468`), gauge 200px (`:650`), donut 160px (`:718-719`), bar track 6px (`:559`), sparkline SVG 30px (`:789`), history bars 60px (`:2893`), plot min-height 100px (`:3046`), square heatmap cells (`:2347`). Bar, Sparkline and HistoryBars are 40 to 70% empty at M-3x9 and L-6x12; Gauge and Donut float at W-6x6 and L-6x12; Heatmap overflows at S, W, L and its 4x6 default; Plot overflows at S. Fix it once: remove the caps, let the graphic take the flex slot, scope chart containers to `.pane` (5.6). Data notes: `recorder/statistics_during_period` is a websocket command HassLike cannot call yet; index sampling (`main.tsx:46-54`) drops spikes, so any "24h min/max" or peak content needs the time-bucketed series first (C16); demo history is unseeded `Math.random`, so the same sensor shows a different series on every load. Merge direction (PR4): Tank, Gauge (with Donut as its Ring variant) and Bar become looks of one Measurement pane; Plot (absorbing Sparkline), HistoryBars and Heatmap become Line, Bars and Calendar looks of one History pane.

#### TankTile
Verdict: the strongest pane in the group at M because the vertical metaphor uses the height, but a fixed 40:90 SVG capped at 200px sits beside a small text column; the cap already bites at the 3x10 template size, and wide sizes leave the right side empty.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Tank-1 | high | fill | 200px cap and fixed aspect leave the pane empty below the tank from 3x10 up; at W-6x6 and L-6x12 everything sits in the left 145px | `showcase-tiles/18-TankTile.png` (tank 175px, about 55px empty); W/L crops |
| P-Tank-2 | high | overflow | Readout clips on phone and 768 portrait ("47.(", no %) (G-COMP-5, G-DATA-7) | `showcase-390.png` near y 2880; `showcase-768.png` |
| P-Tank-3 | medium | alignment | Readout centered on the body, not on the tank, so it drifts once the tank hits its cap | L-6x12 crop |
| P-Tank-4 | medium | content | Capacity is a free-text total ("275 GAL") under the %, reading as the contents; no "how much is left" | `TankTile.tsx:113`; `tileRegistry.tsx:328` |
| P-Tank-5 | medium | content | Ticks fixed at 25/50/75% and unlabeled; the real warn/alarm thresholds are not drawn | `TankTile.tsx:93-106` |
| P-Tank-6 | low | consistency | "NORMAL" pill always on (G-TYPE-9) | `TankTile.tsx:48` |
| P-Tank-7 | low | color | ok fill is info blue while the group uses green; defensible as liquid, undocumented (see D2) | `components.css:510-512` |

Content by size:
- S: side layout: tank at body height, hero %, volume line; warn/alarm lines on the tank. Under 200px wide: stacked (value above the vessel) or the Bar look.
- M: best size: full-height tank with labeled warn/alarm lines, hero %, "129 of 275 gal" (needs a numeric capacity slot), "updated 2 h ago".
- W/L: tank left, readout middle, 24h level trend with delta ("-3.1% / 24h") right.
- XL: tank left third at full height; hero %, volume, usage rate and "about N days to low" (needs C32), level chart at the bottom.

Sizes: S, M until the cap is lifted; then also W, L, XL (default M). **Resolved:** the review's 3x10 default maps to M (3x8); the composition review measured that the capped tank fits M.
Anatomy: side placement (R1): tank zone at 100% body height with `aspect-ratio: 4 / 9` and no cap; readout zone centered on the tank.
Merge: Tank look of the Measurement pane.
Fixes: remove `max-height: 200px`, size `height: 100%` with the 4/9 aspect; center the meta on the tank; stacked variant under 200px; numeric capacity prop; draw thresholds as labeled lines; pill only when Low or Critical; precision from the decimals resolver.
Effort: M.
Direction: neutral.

#### GaugeTile
Verdict: looks right at 3x9 and 3x10 where the arc fills the pane, but the arc is the only content and is capped at 200px, so wide sizes float in empty bands; its SVG tick labels are unreadable at S and oversized at M and L.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Gauge-1 | high | fill | Arc capped at 200px, nothing else fills W and L | L-6x12 gap 49, emptyBottom 54 |
| P-Gauge-2 | high | typography | Tick labels are SVG text that scales with the arc; unreadable at S, louder than the unit at M/L, no unit (G-TYPE-8) | `components.css:680-684` (7 viewBox units) |
| P-Gauge-3 | medium | content | No threshold bands and no default thresholds, so the gauge is always green and position means nothing (G-TYPE-3) | `GaugeTile.tsx:84-89`; `tileRegistry.tsx:350, 358` |
| P-Gauge-4 | low | overflow | Value fixed at 24px while the ring scales; long values ("1013.2" hPa) collide at S | S-3x5 crop |
| P-Gauge-5 | low | alignment | Value position from `translate(-50%, -40%)`, not the arc geometry | `components.css:685-692` |

Content by size:
- S: arc, value and unit, threshold bands on the track; min/max as 11px HTML only if there is room.
- M: arc, value, unit, min/max, threshold bands, 24h min/max markers on the arc (needs the full series, C16).
- W/L: arc left (about 120px); large value, "24h min 12.9 / max 15.1" and a small trend right.
- XL: large arc (body minus a stats row); stats row with 24h min/avg/max and last updated, or a trend under the arc.

Sizes: S, M until the cap is lifted; then W, L, XL with secondary content (default M).
Anatomy: visual placement (R1): arc sized to min(body width, body height x 1.1), value and unit inside as HTML scaled by the chart container (5.6).
Merge: Arc look of the Measurement pane; Donut becomes its 360-degree Ring variant.
Fixes: remove the cap; tick labels as HTML at `--fs-micro` with units; threshold bands on the track; structured thresholds input instead of the "json" field; idle when no thresholds.
Effort: M.
Direction: neutral.

#### DonutTile
Verdict: a thinner copy of Gauge: a full ring fixed at 0 to 100 and capped at 160px, with even less content, and a non-numeric state turns into a pulsing red alarm.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Donut-1 | high | fill | Ring capped at 160px; M, W and L mostly empty | L-6x12 gap 69, emptyBottom 74 |
| P-Donut-2 | high | data | unavailable/unknown treated as 0%: alarm status, pulsing red border, empty ring, and the raw state string printed at 24px inside the ring (about 130px wide at 3x9) | `DonutTile.tsx:40-48` |
| P-Donut-3 | medium | content | One number and nothing else; UPS companions (runtime, load, on battery) are separate entities | `DonutTile.tsx:71-74` |
| P-Donut-4 | low | typography | Unit defaults to "%" even when the entity has none and stacks under the value | `DonutTile.tsx:39` |

Content by size:
- S: ring, value and inline unit.
- M: ring, value, threshold bands, one secondary line ("On battery"; needs a second entity slot, PR4).
- W/L: ring left; value plus related slots (runtime, load) right (PR4 multi-entity slots).
- XL: ring, related slots and a 24h trend.

Sizes: S, M (default M); W, L, XL only with secondary content.
Anatomy: same as the Arc look.
Merge: Ring variant of the Arc look. There is no reason to keep a separate type.
Fixes: display-state classifier (never compute status from a non-numeric state); remove the cap; precision/min/max in the schema (or inherited from the Arc look); unit inline, from the entity.
Effort: S.
Direction: neutral.

#### BarTile
Verdict: a 45px strip (value, 6px track, scale) centered in whatever height it gets; the meter is too thin to read across a room and shows no thresholds even though the default entity is a sump.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Bar-1 | high | fill | Fixed 45px composition centered; over 40% empty at M and L | M-3x9 emptyBottom 91, L-6x12 133 |
| P-Bar-2 | medium | content | No threshold markers and no default thresholds, so a sump at 100% shows green | `BarTile.tsx:76-78` |
| P-Bar-3 | medium | hierarchy | Hero 17px while sibling measurement panes use 24px (G-TYPE-1) | `components.css:546-549` |
| P-Bar-4 | low | typography | Scale unit lowercase and unspaced ("20in") while the value unit is uppercased ("IN"); "0" has no unit | `BarTile.tsx:79-85` |
| P-Bar-5 | low | consistency | No default height; new panes drop at 7 rows (188px) holding 45px of content | `tileRegistry.tsx:398-405` |

Content by size:
- S: hero value and unit, 8px meter with threshold ticks, min/max scale with units.
- M: hero value, 24h trend filling the middle, meter and scale pinned to the bottom.
- W/L: value left; meter and scale right with a 24h min/max ghost range on the track (from the full series).
- XL: not needed (Line look).

Sizes: S, W (default S); M and L with the trend block (after C16).
Anatomy: hero top-left; pill only when abnormal; meter and scale anchored to the bottom.
Merge: Bar look of the Measurement pane.
Fixes: anchor meter to the bottom and hero to the top; threshold ticks (the prop already handles high-is-bad via `gt`, `BarTile.tsx:20-31`; give the sump default a `gt` threshold); structured threshold input; units verbatim and consistent; explicit default size.
Effort: S.
Direction: neutral.

#### SparklineTile
Verdict: a value plus a 30px trend strip; the strip never grows, and on panes wider than about 400px an animation bug stops the line partway, so wide sizes look broken. It is in no template.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Sparkline-1 | high | overflow | Line truncates on charts wider than about 400px: `stroke-dasharray: 400` applies in screen px because of `vector-effect: non-scaling-stroke` | `components.css:792-806` (dasharray at 799); W-6x6, L-6x12 crops |
| P-Sparkline-2 | high | fill | Chart fixed at 30px tall | `components.css:787-791` |
| P-Sparkline-3 | medium | data | Demo series ends in a cliff, so the trend looks like a sensor fault (G-DATA-12) | `MockHass.ts:619-629` |
| P-Sparkline-4 | medium | content | No window label, no min/max reference, no delta; autoscaled y makes a 0.3 degree wiggle look dramatic | `SparklineTile.tsx:57-59` |
| P-Sparkline-5 | low | consistency | Live entity with empty history renders "unavail" with a stale border | `SparklineTile.tsx:44-50` |
| P-Sparkline-6 | low | consistency | Thresholds supported in code but not in the registry | `tileRegistry.tsx:426-447` |

Content by size:
- S: value, unit, delta ("+2.1 / 24h"), and the trend filling the rest (on grammar S only about 30px remain, which is today's height; the trend grows at M).
- M: value and delta, a chart filling about 150px, hi/lo labels, window label.
- W/L: value column left, full-height chart right with hi/lo labels.
- XL: handled by the Line look of the History pane.

Sizes: S, M, W, L until merged (default S).
Anatomy: head row (value, unit, delta left; window label right); chart takes the flex slot; min/max labels pinned to the chart edge.
Merge: retire as a type: it becomes the S rendering of the History pane's Line look and the TrendSlot that Measurement looks add (5.7).
Fixes: replace the dash animation with a clip-path or mask reveal (alternatives: drop vector-effect during the animation, or `pathLength="1"`, which the reviewer was not sure Chrome combines with non-scaling stroke; verify). Flex chart height; window label; MissingState no-data.
Effort: S.
Direction: neutral.

#### HistoryBarsTile
Verdict: the bars are a fixed 60px block under a small hero; in the Homestead Ops 3x10 slot the chart covers about a fifth of the pane, with no day labels or average, and the "14D" label is not tied to the data.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-HistoryBars-1 | high | fill | Bar area fixed at 60px | `components.css:2889-2894`; Homestead crop |
| P-HistoryBars-2 | high | data | "14D" comes from the `bars` prop; without `history_28d` (every real sensor) it falls back to 24h index-sampled history while still saying 14D | `HistoryBarsTile.tsx:53-54, 75` |
| P-HistoryBars-3 | medium | content | No x labels, average line or today highlight; hero "38 KWH" has no qualifier | `HistoryBarsTile.tsx:72-86` |
| P-HistoryBars-4 | low | color | Bars in status green at 0.7 opacity, muddier than Plot and unlike the Heatmap's cyan for the same entity | `components.css:2895-2902` |
| P-HistoryBars-5 | low | consistency | Unstyled empty and missing states (G-DATA-4) | `HistoryBarsTile.tsx:46-60` |

Content by size:
- S: hero with qualifier ("today") plus the last 7 bars filling the rest.
- M: hero plus delta vs average; 14 bars at full height, average line, first and last date labels.
- W/L: hero column (value, period total, average) left; 14 to 28 bars with weekday labels right.
- XL: hero plus stats row (total, average, peak day); 28 to 30 bars with date labels, average line, today highlighted, per-bar tooltip (needs daily aggregates with dates, C32).

Sizes: S, M, W, L, XL, BANNER (default L). The review's 6x6 default maps to L. BANNER renders the L plan across 12 columns (28 to 30 bars).
Anatomy: hero row on top (value, unit, qualifier; delta and window label right); bar zone takes the flex slot.
Merge: Bars look of the History pane.
Fixes: `.history-bars__bars` and its wrapper `flex: 1; min-height: 0` (the wrapper too, or percentage heights do not resolve); window label from the data's real span; average line and date labels; series color token; MissingState.
Effort: M.
Direction: neutral.

#### HeatmapTile
Verdict: the only pane in the group that overflows at most sizes: square cells tie the grid height to its width, so the oldest week disappears off the top and the legend off the bottom; the color scale is washed out.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Heatmap-1 | high | overflow | Square cells set the height from the width; the centered, clipped body cuts both ends | `components.css:2346-2349` |
| P-Heatmap-2 | high | color | Color floor forced to 0: data 22 to 45 maps to opacity 0.57 to 1.0, one low-contrast cyan; legend has no unit (G-TYPE-11) | `HeatmapTile.tsx:42, 52-53` |
| P-Heatmap-3 | medium | content | No weekday or date labels; 28 values wrap at 7 without weekday alignment; no today marker; hover is a native title | `HeatmapTile.tsx:50-63` |
| P-Heatmap-4 | low | iconography | Line-chart icon, so in the Trends row it reads as another line chart (G-TYPE-10) | `tileRegistry.tsx:521` |
| P-Heatmap-5 | low | consistency | Time range in the pill slot ("28D") unlike Plot and HistoryBars | `HeatmapTile.tsx:44-48` |
| P-Heatmap-6 | low | consistency | No status at all (transparent stripe) next to HistoryBars' green stripe for the same entity | `HeatmapTile.tsx:48`; `BaseTile.tsx:16` |
| P-Heatmap-7 | low | data | Color hardcoded to the accent rgba; needs a `history_28d` attribute real sensors lack | `HeatmapTile.tsx:58`; `components.css:2359-2363`; `MockHass.ts:344` |

Content by size:
- S: one strip of the last 14 days with min and max text, no legend.
- M: 4 weeks x 7 days with weekday initials, legend at the bottom.
- W/L: transposed: 7 weekday rows x 4 week columns, legend right, total and average in the head row (8 weeks needs more data).
- XL: 7 x 8 to 12 weeks with weekday and month labels, legend, summary stats, hover values; option: hour-of-day x weekday matrix (needs statistics with dates, C32).

Sizes: S, M, W, L, XL, BANNER (default M). The review's 3x10 default maps to M; Heatmap is elastic (5.2). BANNER renders the transposed L plan across 12 columns (8 to 12 weeks). Until C17 drops the square cells, M overflows by about 14px: at 336px wide the cells set the content to about 221px plus the 9px top inset (M-3x9: emptyBottom 14 in a 244px pane), and M is 216px.
Anatomy: grid fills the body; rows `1fr` each, cells stretch (not square) with a minimum size; weekday label column left.
Merge: Calendar look of the History pane. In Homestead Ops it duplicates the HistoryBars pane for the same entity: keep one.
Fixes: drop `aspect-ratio: 1`; `grid-template-rows: repeat(rows, minmax(0, 1fr))`; color from the data's real min to max with real values and unit in the legend; weekday alignment (needs dates); mdiGrid icon; window in the body; series token.
Effort: M.
Direction: neutral.

#### PlotTile
Verdict: the best-filling pane in the group (the ECharts chart flexes, fillH 0.89 to 0.95 at M and up) and the chart style the owner likes, but it has no time axis, its "60M" label is not tied to the data, and every demo capture ends in a sharp jump.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Plot-1 | high | data | No time axis: x labels hidden, tooltip shows a sample index ("T-12"), because history has no timestamps (G-DATA-6) | `PlotTile.tsx:98-101, 109-116` |
| P-Plot-2 | high | data | "60M" is free text; live always fetches 24h and samples by index, so the label is wrong and x spacing is not proportional to time | `tileRegistry.tsx:469`; `main.tsx:93` |
| P-Plot-3 | high | data | Demo data ends in a jump and goes negative for a power sensor (G-DATA-12) | Homestead `17-PlotTile` (-0.6 to 2.4 in one step) |
| P-Plot-4 | medium | overflow | min-height 100px forces overflow at S, clipping exactly where the newest data lands | S-3x5 emptyBottom -18 |
| P-Plot-5 | medium | typography | Y labels use the value precision (2 decimals) and default tick count regardless of height | `PlotTile.tsx:124-126` |
| P-Plot-6 | medium | color | Hardcoded hex duplicating tokens; a PR5 restyle will not reach the chart (G-TYPE-13) | `PlotTile.tsx:38-45, 93-101` |
| P-Plot-7 | medium | interaction | Chart initialized only on mount; if the entity is missing at mount the chart stays blank after it arrives | `PlotTile.tsx:63-75` |
| P-Plot-8 | low | consistency | Not clickable while the other seven are; thresholds never drawn although MarkLine is imported | `PlotTile.tsx:5, 10, 157` |
| P-Plot-9 | low | consistency | Dead CSS from the hand-rolled plot silently overridden | `components.css:1215-1295` |

Content by size:
- S: head row plus an area chart with no axes (this absorbs Sparkline), window label.
- M: head row, chart with 3 y ticks and 2 to 3 time labels.
- W/L: head row or left stats column (min/avg/max), full-height chart with a time axis.
- XL: full chart: time axis, threshold markLines, min/max markPoints, tooltip with real timestamps, a window switcher (1h/24h/7d) that changes the fetch (needs C16; 7d needs C32).

Sizes: S, M, W, L, XL, BANNER (default L). The review's 6x10 default has no grammar class; L (6x8) or XL (6x12) by importance. BANNER is the full-width chart (L plan across 12 columns).
Anatomy: head row fixed (value, unit, delta left; window selector right); chart takes the flex slot with no px minimum.
Merge: Line look of the History pane; absorbs SparklineTile.
Fixes: `{t, v}[]` from useHistory with a requested window (C16); time xAxis and real tooltip timestamps; data-driven window label; fakeHistory fix; y ticks by height class with at most 1 decimal; series tokens via getComputedStyle; re-init when the ref appears; detail modal; delete the dead CSS (C9).
Effort: M.
Direction: neutral.

### 7.4 Environment, time and cameras

Group pattern: ClockTile already uses container query units but no `@container` rules (`.clock-tile` is `container-type: size` at `components.css:1195`; time `clamp(18px, 38cqh, 36px)` at `:1199`), and only to shrink: the 36px ceiling means the time never grows past S. No other pane here knows its size. Centered overflow clips both ends, and the top is usually the hero: Weather S-3x5 emptyTop -5, Weather W-6x6 (icon and "54" cut at the top, forecast hi/lo cut at the bottom), Wind S-3x5 emptyTop -4 (N cut), Radar W-6x6 emptyTop -37. One section mixes time formats (Clock 24h by default, SunMoon always 12h en-US; G-DATA-8). Status tokens are used decoratively inside panes (weather hero icon `--status-info` at `components.css:1314`, wind arrow; G-TYPE-2). Three infinite animations run on always-on displays (G-TYPE-14). Shared pieces: a sized-to-fit time (Clock, Timer, Countdown), a day-timeline component (Clock W/XL and SunMoon), and a full-bleed media frame (Camera and WeatherRadar). HeaderTile is covered once in 7.9.

#### ClockTile
Verdict: a time capped at 36px, left-aligned and vertically centered, so every size above 3x4 reads as a mostly empty box (L-6x12 fillW 0.14, emptyBottom 128).

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Clock-1 | high | typography | Time never scales up: the cq unit only shrinks it; ceiling 36px; 25px in Showcase inside the 1400px cap; on a TV it can never exceed 36px (G-DEV-1) | `components.css:1199`; `showcase-2560-fold.png` |
| P-Clock-2 | high | fill | Left-anchored block with nothing to its right; W and L leave about 86% of the width empty (G-COMP-9) | W-6x6 and L-6x12 fillW 0.14 |
| P-Clock-3 | medium | hierarchy | "TIME" label and clock icon are redundant chrome for a value that labels itself, costing about 18px of a 104px pane | `ClockTile.tsx:13`; `components.css:184` |
| P-Clock-4 | medium | content | No secondary content at any size | `ClockTile.tsx:52-57` |
| P-Clock-5 | medium | consistency | 24h clock beside a 12h SunMoon; locale hardcoded (G-DATA-8) | `ClockTile.tsx:16, 39-46`; `SunMoonTile.tsx:26` |
| P-Clock-6 | low | content | 12h mode with hour "2-digit" gives a leading zero (08:47 PM) | `ClockTile.tsx:39-44` |
| P-Clock-7 | low | data | With showSeconds the 1 Hz interval starts at mount, so seconds lag by up to 1s | `ClockTile.tsx:22-24` |

Content by size:
- S: no header; time sized to the headerless body (about 50px in the 86px of a grammar S), date beneath.
- M: time sized to width (about 87px), full date ("Wednesday, December 9"); bottom strip with sunrise and sunset from `sun.sun` (optional slot).
- W/L: time left (height-bound, about 74px at L), weekday and date stacked beside it; right block: sunrise/sunset or current weather icon and temp (optional `weatherEntityId` slot).
- XL: ambient hero for wall and TV: time sized to the region left after the strip (about 150 to 175px), date line, bottom day timeline (dawn, rise, noon, set, dusk) shared with SunMoon.

Sizes: S, M, W, L, XL (default S). W and L need the sun or weather block beside the time; the sun slot defaults to `sun.sun`, so they are valid on any install that has it, and `sizesWhen: [{ slot: 'sun', add: ['W', 'L'] }]` (5.8) withholds them where it does not. **Resolved:** the review offers every class, but a wide clock with nothing beside it repeats the Showcase 6x4 problem (G-COMP-9), so W needs the second block; C1 moves the Showcase clock to S.
Anatomy: headerless; the time is a solo hero sized to its own region on both axes; date size derived from the time size; optional strip outside the time region.
Merge: optional host for SunMoon's day timeline at W and XL; shares the sized-to-fit time with Timer and Countdown.
Fixes: replace the clamp with a fit on both axes: `min(60cqh, 28cqw)` (22cqw with seconds), floor 18px, measured against a time-wrapper container (`flex: 1`) so the date and strip lay out outside it (at 60cqh of the whole 292px body the time would push the strip out). **Resolved:** Clock is the one hero exempt from `--fs-hero-max` (it is the ambient display for wall and TV); every other hero keeps the cap. Row layout at aspect 3:1 or wider; locale-aware format from `time.ts` (G-DATA-8); hour "numeric" in 12h; align the tick to the second boundary.
Effort: S.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### WeatherTile
Verdict: the richest pane in the group, but it stacks three blocks on three alignment axes and centers the whole stack, so tall sizes get empty bands and short or wide sizes clip the hero first; the forecast reads an attribute HA removed in 2024.3.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Weather-1 | high | overflow | At S and W the hero is clipped first; at W the forecast hi/lo too (G-COMP-1) | S-3x5 emptyTop -5 / emptyBottom -11; W-6x6 overflow |
| P-Weather-2 | high | alignment | Three axes: centered hero, left-aligned stats row, three centered forecast columns | `components.css:1310, 1332-1335` |
| P-Weather-3 | high | fill | Empty vertical bands at large sizes (G-COMP-2) | L-6x12 emptyBottom 71; default 6x13 85; Showcase 6x11 maxInnerGap 54 |
| P-Weather-4 | high | data | Forecast reads `attributes.forecast`, deprecated in 2023.9 and removed in 2024.3 (G-DATA-4) | `WeatherTile.tsx:92`; `MockHass.ts:213-217` |
| P-Weather-5 | high | content | Pressure labeled PSI (an inHg value), wind hardcoded to mph, visibility to mi, modal pressure with no unit (G-TYPE-11) | `WeatherTile.tsx:120, 125, 189, 195` |
| P-Weather-6 | medium | content | Raw state in the pill ("PARTLYCLOUDY"); clear-night shows a sun icon (G-DATA-9) | `WeatherTile.tsx:33, 65-67, 99` |
| P-Weather-7 | medium | typography | 36px literal hero (bypasses the 24px token), then 14px stats and 10 to 11px for the rest; forecast hi/lo at 11px | `components.css:1324, 1347-1349, 1380` |
| P-Weather-8 | medium | content | Only humidity, wind and pressure show, even at L; dew point, UV and visibility are modal-only (G-COMP-4) | `WeatherTile.tsx:82-92, 110-129, 171-209` |
| P-Weather-9 | low | consistency | Duplicates neighbors in Showcase: hero 54 beside the OUTDOOR TEMP pane, wind 8 mph beside the compass's 8.4 mph | `showcase-2560-fold.png` |

Content by size:
- S: one row: icon and temp left; condition text and today's H/L right (H/L needs the forecast subscription; otherwise humidity and wind).
- M: now block on top, 2x2 stats (humidity, wind with bearing arrow and real unit, pressure with unit, dew point or UV), 3-day strip pinned to the bottom (fits M at 180px content).
- W/L: one row of three columns: now block | 2x2 stats | 4 to 5 day forecast. Nothing stacks vertically.
- XL: top row now block plus 3x2 stats; middle flex: next-24h temperature line with precipitation bars (needs the hourly subscription); bottom: 5-day forecast.

Sizes: S, M, W, L, XL (default L as a section hero, M where space is short). **Resolved:** the review's 6x10 default has no grammar class; its L plan needs a body of about 230px, which is XL (292px), so the hourly chart moves to XL and L uses the single-row layout.
Anatomy: now block anchored top-left (icon, temperature hero at `--fs-value-lg`, condition, feels-like or hi/lo); stats in an AttrSlot; forecast pinned bottom (flex kind `forecast`).
Merge: absorbs WindCompass as a Wind region or look when bound to a weather entity (it carries wind_speed, wind_bearing, wind_gust_speed).
Fixes: forecast subscription in HassStore (5.13, C21; the mock returns dates relative to now); row layout by class; units from the entity's `*_unit` attributes; `stateText()` for conditions and a moon icon for clear-night; hero on tokens; more stats at regular height.
Effort: L.
Direction: neutral.

#### WindCompassTile
Verdict: a fixed 140px compass with the speed digits drawn over the base of the direction wedge; snug at 3x7, clipped at S, W and 6 rows, loose at M and L.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-WindCompass-1 | high | overflow | Fixed SVG box (height 140px, max-width 160px) cannot fit S or W and does not grow | `components.css:2247-2251` |
| P-WindCompass-2 | high | hierarchy | The wedge's base sits under the "8.4" readout, so the main value is drawn on top of the arrow | `WindCompassTile.tsx:45-53` |
| P-WindCompass-3 | high | data | Missing direction defaults to 0 (arrow north, "0 degrees"); unavailable gives "NaN degrees", "---" and an arrow that silently points north | `WindCompassTile.tsx:26-31, 45` |
| P-WindCompass-4 | medium | content | Direction shown three times; 8-point rounding turns 247 degrees into SW instead of WSW | `WindCompassTile.tsx:12-15, 31, 55` |
| P-WindCompass-5 | medium | content | Arrow points at the source bearing with no from/to cue | `WindCompassTile.tsx:45` |
| P-WindCompass-6 | medium | typography | Speed renders about 20px; cardinals about 11px; unit about 8px (viewBox sizes; G-TYPE-8) | `components.css:2257-2277` |
| P-WindCompass-7 | low | data | No history, no gust; pickers have no domain or unit filter; no default height | `tileRegistry.tsx:683-707` |

Content by size:
- S: no full ring: 48px mini dial (rim marker only), speed hero with unit, "from WSW 247" caption.
- M: ring fills the body height, speed centered in the ring, rim marker, 16-point direction and degrees on one line under it; pill dropped.
- W/L: ring left at body height; speed hero, direction line and a 24h speed trend right.
- XL: larger ring with a direction trail (last 24 values as fading rim dots); speed, gust (needs a gust entity or the weather entity) and trend right.

Sizes: S, M, W, L, XL (default M; set it explicitly, it falls back to 7 today).
Anatomy: square ring region (`aspect-ratio: 1; height: 100%`), centered at M, left at W and wider; bearing as a rim marker; center reserved for speed.
Merge: Wind look of Weather when bound to a weather entity; keep a two-sensor binding for local stations.
Fixes: size the SVG from the container; rim marker instead of the center wedge; "--" and no marker when direction is invalid (display-state classifier for both entities); 16-point compass and a "from" caption; HTML labels; default size.
Effort: M.
Direction: neutral.

#### SunMoonTile
Verdict: a fixed 80px arc with a sun dot that does not sit on the arc and an emoji moon; acceptable at 4x6 and 6x6, floating at M and L, clipped at S.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-SunMoon-1 | high | data | Sun not on the arc: x from azimuth, y from elevation clamped at 40 degrees, on a fixed quadratic | `SunMoonTile.tsx:46-49, 59`; `showcase-tiles/04` |
| P-SunMoon-2 | high | alignment | Arc fixed at 80px and does not scale with width, while the times grid spans the full width, so RISE and SET are not under the arc's feet | `components.css:2289-2292, 2307-2311` |
| P-SunMoon-3 | medium | iconography | Moon is a color emoji; clashes with mdi (G-TYPE-10) | `SunMoonTile.tsx:12-21` |
| P-SunMoon-4 | medium | data | Blank or missing moon entity shows a full moon forever; moonEntityId is optional | `SunMoonTile.tsx:39, 51-52` |
| P-SunMoon-5 | medium | content | At night the arc is empty; nothing replaces it (moon, time to sunrise) | `SunMoonTile.tsx:62` |
| P-SunMoon-6 | medium | content | next_dawn, next_dusk, next_noon and day length ignored; by day "RISE" is tomorrow's sunrise, unlabeled | `SunMoonTile.tsx:42-43` |
| P-SunMoon-7 | medium | consistency | Times always 12h en-US next to a 24h clock (G-DATA-8) | `SunMoonTile.tsx:26` |
| P-SunMoon-8 | low | consistency | DAY/NIGHT pill duplicates the visible sun | `SunMoonTile.tsx:55` |
| P-SunMoon-9 | low | data | No missing-entity handling for `sun.sun` (shows NIGHT and --:--) | `SunMoonTile.tsx:38-44` |

Content by size:
- S: no arc: sunrise icon and time | sunset icon and time | moon phase icon (or a thin day bar with a now marker).
- M: arc filling the body width, sun on the curve, twilight shading, rise and set under the feet, day length under the apex, moon icon.
- W/L: full-width day bar (00:00 to 24:00) with night, twilight and day bands and a now marker; dawn, rise, noon, set, dusk underneath; moon at the end.
- XL: large arc with bands, all five times, day length, moon phase name (change vs yesterday and illumination need a solar or lunar calculation).

Sizes: S, M, W, L, XL (default M).
Anatomy: the shared day-timeline component; sun placed by time fraction `(now - rise) / (set - rise)` on the actual curve.
Merge: possible Sky look of Clock; at minimum share the day timeline with Clock so the two never disagree.
Fixes: position by time fraction (sun.sun exposes only next_* times, so events already past today are approximated as next minus 24h, off by a minute or two, or computed); width-driven arc; mdi moon icons; moon optional and hidden when unset; night content; locale-aware times; MissingState.
Effort: M.
Direction: neutral.

#### WeatherRadarTile
Verdict: the placeholder is forced to 16:9 and the iframe is fixed at 220px, so the pane overflows at its own default size and every wide size; the setup hint is visible only at M.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-WeatherRadar-1 | high | overflow | `aspect-ratio: 16/9` on the placeholder forces overflow at W, L and the default; centered overflow cuts both ends | `components.css:5161`; W-6x6 emptyTop -37, emptyBottom -61 |
| P-WeatherRadar-2 | high | fill | Iframe fixed at 220px | `components.css:5153-5158` |
| P-WeatherRadar-3 | medium | content | Hint shows a developer prop name ("SET iframeUrl IN EDIT MODE") in view mode, at the bottom of the overflowing box (G-DATA-11) | `WeatherRadarTile.tsx:36`; `components.css:5194-5199` |
| P-WeatherRadar-4 | medium | data | Zero-config impossible although HA knows the home coordinates (`hass.config`, not exposed by HassStore) | `WeatherRadarTile.tsx:7-9` |
| P-WeatherRadar-5 | low | content | LIVE pill claims liveness it cannot verify; PLACEHOLDER is noise | `WeatherRadarTile.tsx:13` |
| P-WeatherRadar-6 | low | consistency | Default label "WEATHER RADAR" in the component vs "RADAR" stored uppercase in the registry | `WeatherRadarTile.tsx:11`; `tileRegistry.tsx:1549` |
| P-WeatherRadar-7 | low | spacing | Header and padding frame an iframe that should be full-bleed; sweep animation runs forever unconfigured (G-TYPE-14) | `components.css:5150-5152, 5179-5185` |

Content by size:
- S: not supported (unreadable).
- M: iframe full-bleed with a label chip; works for a zoomed local view.
- W/L: W not supported (a 5:1 slit); L (6x8) acceptable.
- XL: iframe full-bleed; the intended size.

Sizes: M, L, XL (default XL). No S or W.
Anatomy: full-bleed media frame shared with Camera; label as a corner chip (an overlaid header would intercept clicks on the embed's own controls).
Merge: preset of a generic Embed pane sharing Camera's media frame (presets built from `hass.config` coordinates: RainViewer, Windy, NOAA).
Fixes: remove the aspect-ratio; iframe and placeholder `height: 100%` of a flex body; media chrome; edit-mode-only CTA ("Add a radar embed URL in the inspector") and a quiet "Radar not set up" in view mode; drop LIVE and PLACEHOLDER; static placeholder.
Effort: S.
Direction: neutral.

#### TimerTile
Verdict: a 110px ring with the time and three tiny glyph buttons crammed inside, centered in whatever space it gets; it never grows and its controls are not touch-sized.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Timer-1 | high | fill | Fixed 110px ring and min-height force overflow below 110px and waste space above | `components.css:2753, 2759-2762`; L-6x12 gap 96 |
| P-Timer-2 | high | interaction | Controls inside the ring cross its stroke; buttons about 22x18px (G-DEV-2) | `components.css:2784-2811` |
| P-Timer-3 | medium | iconography | Unicode glyphs (play, pause, multiply) instead of mdi; pause is emoji-capable (G-TYPE-10) | `TimerTile.tsx:86-94` |
| P-Timer-4 | medium | color | Paused and under-60s both map to warn; ACTIVE pill repeats ring and border color | `TimerTile.tsx:61-62, 70` |
| P-Timer-5 | medium | content | No duration, end time or idle affordance | `TimerTile.tsx:83-96` |
| P-Timer-6 | medium | data | Demo finishes_at is a fixed past date, so it always reads ACTIVE 0:00; no Done state (G-DATA-3) | `MockHass.ts:419-424`; `TimerTile.tsx:56-58` |
| P-Timer-7 | low | interaction | Start and pause both shown in every state; cancel always visible | `TimerTile.tsx:85-95` |

Content by size:
- S: row: 64px ring | remaining time hero and "ends 14:05" | 44px primary toggle.
- M: ring takes the height left after a controls row and caption, remaining time inside; controls row pinned bottom.
- W/L: ring left; remaining hero and caption middle; controls right.
- XL: larger ring left; remaining, end time, total duration, large buttons; optional +1m/+5m chips via `timer.change` (the reviewer was not sure which HA version added it; check before building).

Sizes: S, M, W, L, XL (default M).
Anatomy: square ring region holding only the remaining time (sized to fit); controls outside the ring in the footer.
Merge: one Countdown pane with CountdownTile (timer entities get ring and controls; timestamp sensors get the adaptive text).
Fixes: ring from the container, no min-height; controls out of the ring, mdi icons, `--touch-min`, only the state-appropriate primary action; paused is idle, ending soon is warn, no ACTIVE pill; end time and duration; Done state; relative demo `finishes_at` (C8).
Effort: M.
Direction: neutral.

#### CameraTile
Verdict: the frame fills the pane well at 4x11 and 5x11, but the viewport takes whatever shape the pane is, so a 16:9 snapshot is cropped to a slit at W and S; "recording" pulses red like an alarm.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Camera-1 | high | fill | Viewport shape not preserved: `flex: 1` fixes width and stretch fixes height, so the 16:9 aspect is ignored and snapshots are cover-cropped | `components.css:1395-1419`; `sheets/CameraTile.png` |
| P-Camera-2 | high | color | recording maps to alarm: pulsing red border, red pill and icon, plus a REC overlay with its own pulse; a 24/7 recorder pulses forever (G-TYPE-2, G-COMP-13) | `CameraTile.tsx:59-61, 90-95`; `components.css:1513-1520` |
| P-Camera-3 | medium | content | Timestamp is the browser clock ticking every second, not the frame time; the snapshot refreshes every 10s (G-DATA-11) | `CameraTile.tsx:37-41, 62, 96` |
| P-Camera-4 | medium | spacing | Header and 12px padding frame the image; at S the image gets about 62% of the pane | `components.css:119-128, 1395-1400` |
| P-Camera-5 | medium | content | Showcase pane labeled FRONT PORCH shows "DRIVEWAY FEED" (G-DATA-12) | `sampleLayouts.ts:434-437` |
| P-Camera-6 | low | content | IDLE pill is a normal state shown as a badge | `CameraTile.tsx:61` |
| P-Camera-7 | low | spacing | Timestamp overlay crowds the top-right corner bracket (about 2px) | `components.css:1476-1481, 1494-1497` |
| P-Camera-8 | low | data | No motion or last-event info on the pane (needs a related binary_sensor via the device registry) | `CameraTile.tsx:67` |

Content by size:
- S: 16:9 thumbnail at body height left; name, state, "snapshot 6s ago" right.
- M: 16:9 image across the full width (full-bleed about 336x189), two-line meta strip under it (snapshot age, motion). Also the phone layout.
- W/L: thumbnail left at full height, meta and actions (open, refresh) right at W; L (680x216, about 3.1:1) uses the same split rather than a heavy crop.
- XL: full-bleed image with the header overlaid (680x328, about 2.1:1, about 14% crop); REC dot and snapshot age overlaid.

Sizes: S, M, W, L, XL via a three-way fit rule (thumbnail plus meta, image plus strip, full-bleed) (default XL for a hero feed, M for secondary cameras). **Resolved:** the review's 4x10 default has no grammar class.
Anatomy: full-bleed media frame (no body padding); header overlaid on a top gradient (label left, state dot right); overlays bottom.
Merge: shares the media frame with WeatherRadar and any future Embed or Picture pane.
Fixes: media chrome in BaseTile; three-way fit rule by frame aspect; recording is a REC dot only (`active` or idle), drop the IDLE pill, one static REC under reduced motion; snapshot age instead of a ticking clock; fix the template label.
Effort: M.
Direction: neutral.

### 7.5 Lists, groups and feeds

Group pattern: every pane here is a list, so the centered body turns extra height into equal bands above and below the rows (AreaList L-6x12 one 32px row, emptyBottom 141; StatusList L emptyBottom 145; Presence 3x11 in Showcase and 4x11 in Smart Home Starter both have a 99px gap under the header). When a list is taller than the body, centering clips the **first** row, the most important one (Calendar W-6x6 cuts "Dentist", the next event; Calendar and Todo at S-3x5 drop their first item). Content is set by count caps (Calendar max 4; Notification max 6 plus `max-height: 200px` at `components.css:2196`) and thin default props (1 door, 1 room, 2 people), not by the pane. Fix once: lists top-aligned in ListSlot with whole rows and a "+N more" footer (5.7, G-DATA-5; the reviews' `safe center` stopgap is replaced by the auto-margin body, C3, because `safe` needs Safari 17.6). Three-zone anatomy for all eight: header with a computed summary pill, top-anchored fit-counted list, optional footer; at W and wider an optional secondary zone (hero, trend column, timeline) fills the extra space, not padding. MultiMetric, StatusList, Presence, Calendar and Todo have no default height and land at h7. Uppercase is also forced in JS (`CalendarTile.tsx:23`, `PresenceListTile.tsx:26`, `StatusListTile.tsx:34`; G-TYPE-5). Live history is probably empty on a real install: `main.tsx:95` passes `filter_entity_id` as callApi's parameters object, which the HA frontend sends as a JSON body that fetch rejects for GET, and `main.tsx:104` swallows the error (not verified live; every live trend depends on C16 fixing this first). Merge direction: AreaList, MultiMetric, StatusList and PresenceList become Table, Grid, List and People looks of one Group pane; Calendar, Todo and Notifications stay separate and share ListRow.

#### AreaListTile
Verdict: one 32px row (label left, four small cells right) floating in whatever box it gets; at the registry default 6x13 almost half the pane is empty bands.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-AreaList-1 | high | fill | Default size 13 rows for a one-row default config (G-EDIT-1) | `tileRegistry.tsx:770, 774-789` |
| P-AreaList-2 | high | alignment | Row vertically centered (G-COMP-1) | L-6x12 emptyBottom 141 |
| P-AreaList-3 | medium | alignment | Cells do not line up in columns across rows (each row is its own grid with inline-flex cells) | `components.css:956-980` |
| P-AreaList-4 | medium | content | Value cells have no labels ("72 °F 45 %" identified only by unit); motion icon has no legend | `AreaListTile.tsx:63-85` |
| P-AreaList-5 | medium | spacing | Large empty middle between label and cells at 6 columns (G-COMP-9) | W-6x6 crop |
| P-AreaList-6 | medium | interaction | Toggle 26x22px (G-DEV-2) | `components.css:1044-1046` |
| P-AreaList-7 | low | typography | Hardcoded 12px value, 12px dot, 9px unit, rgba divider; toggle border duplicates `--border-subtle` | `components.css:962, 994, 1000, 1007, 1048` |
| P-AreaList-8 | low | data | Default shows only MASTER although the mock has KIDS and GUEST bedroom entities | `MockHass.ts:175-204` |
| P-AreaList-9 | low | interaction | Detail modal is a flat text list of "state (friendly name)" | `AreaListTile.tsx:173-186` |

Content by size:
- S: up to 2 rows at 32px (68px body); all 4 cells fit beside the label at 336px; drop cells only below about 300px width.
- M: up to 5 rows, all cells; the binary cell can become a dot before the label to free width.
- W/L: table look with column headers (from unit or device_class) and every cell; the middle gap gets a 24h trend of each row's first value cell (needs C16). W holds 2 rows, L 5.
- XL: up to 8 rows with headers and trends; if fewer rows than fit, rows grow to 40px instead of leaving bands; footer summary ("2 lights on").

Sizes: S, M, W, L, XL (default L with the 3 mock rooms). **Resolved:** the review's 6x6 default has no class; L fits 3 rows plus a header row with room for trends.
Anatomy: header with a computed pill ("2 on"); one CSS grid (or subgrid) for all rows so cells align; ListSlot rows.
Merge: Table look of the Group pane. Area grouping (and PR4's device drop) can likely use `hass.areas`, `hass.devices` and `hass.entities`, which current HA passes to `panel_custom`; HassLike does not declare them (verify on the installed version; callWS registry lists are the fallback).
Fixes: ListSlot; default height and 3 default rows; aligned columns with optional headers; trend column after C16; `--touch-min` toggle; tokens.
Effort: M.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### MultiMetricTile
Verdict: four small label/value pairs in one strip that never changes; fine at S, but at M and L the strip floats, and at W each value hugs the left of a 170px column, so it reads as four islands.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-MultiMetric-1 | high | fill | One strip of 14px values at every size (G-COMP-4) | `components.css:855-857`; L-6x12 emptyBottom 139 |
| P-MultiMetric-2 | medium | alignment | Cells left-aligned in equal columns; last 110px empty; row reads ragged | W-6x6 fillW 0.80 |
| P-MultiMetric-3 | medium | consistency | Column count fixed by a prop; registry (4) and component (2) defaults disagree | `tileRegistry.tsx:809`; `MultiMetricTile.tsx:96` |
| P-MultiMetric-4 | medium | hierarchy | 10px labels in faint text at about 4.0:1 (G-TYPE-6); a threshold breach only recolors one small value | `components.css:849-854`; `MultiMetricTile.tsx:58-60` |
| P-MultiMetric-5 | low | content | No history although every metric is numeric | `MultiMetricTile.tsx` |
| P-MultiMetric-6 | low | interaction | Detail modal is text-only | `MultiMetricTile.tsx:109-120` |

Content by size:
- S: 4 cells in one row (about 72px each) or 2x2 if labels truncate; no trends.
- M: 2x2 grid at `--fs-value`, each cell with a small trend in the remaining height.
- W/L: 4 across at `--fs-value-lg`; at L a trend under each value.
- XL: 2x2 or 4x1 with a 24h trend and min/avg/max per cell (approximate until C16: live history is index-sampled and demo history random).

Sizes: S, M, W, L, XL, BAND (default W). BAND is the 12-wide KPI strip (the W plan, 4 to 8 metrics across). Column count from width steps (4 across or 2x2 for 4 metrics, never 3+1); `columns` becomes an optional maximum.
Anatomy: header pill shows the worst threshold state when any metric is warn or alarm; body is a grid of small Value renderers (so threshold colors and units match the Value pane).
Merge: Grid look of the Group pane.
Fixes: stretch cells to fill; width-driven columns; align defaults; hero-class value size; faint-token fix (C13); trends after C16.
Effort: M.
Direction: neutral.

#### StatusListTile
Verdict: a neat dense SCADA list that fills nothing: the default is one 20px row in a 188px pane, and even in templates 3 to 4 rows float with no summary of what is open.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-StatusList-1 | high | fill | Default config has one entry, so the pane is almost all empty | `tileRegistry.tsx:843-850`; default 3x6 capture |
| P-StatusList-2 | high | hierarchy | No roll-up: two doors open, idle border, no pill | `showcase-tiles/10-StatusListTile.png` |
| P-StatusList-3 | medium | spacing | Label and state at opposite edges on wide panes | W-6x6 crop |
| P-StatusList-4 | medium | content | No "since"; a door open 3 minutes looks like one open 3 hours | `StatusListTile.tsx:30-45` |
| P-StatusList-5 | medium | data | Bug: state label chosen by `active` rather than by state, so with activeWhen "off" an off entity shows the "on" text | `StatusListTile.tsx:34` |
| P-StatusList-6 | low | iconography | Unicode dots in the mono font while Notification uses a CSS dot | `components.css:897-903` vs `2216-2220` |
| P-StatusList-7 | low | content | No active-first sort; with fit capping, open items could be hidden | `StatusListTile.tsx:52` |
| P-StatusList-8 | low | typography | 20px rows with 11px labels; small on a tablet | `components.css:884-893` |

Content by size:
- S: up to 2 rows at 24px plus "+N closed" footer, active first; pill "2 open".
- M: up to 5 rows at 28px with dot, label, since ("12m") and state; T up to 9.
- W/L: rows in 2 columns (`minmax(200px, 1fr)`) with since times.
- XL: 2 columns plus a 24h open/closed band per row (needs a state-timeline hook; useHistory drops non-numeric states, `main.tsx:100-102`).

Sizes: S, M, T, W, L, XL (default M with the four mock doors).
Anatomy: header pill and BaseTile status from the worst active row; ListRow `[dot] [label 1fr] [since] [state]` with a capped row width.
Merge: List look of the Group pane; StatusTile is its one-row case.
Fixes: ListSlot; 4 default entries; computed pill and status; active-first sort; since from last_changed (with C8); fix `StatusListTile.tsx:34`; CSS dot.
Effort: S.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### PresenceListTile
Verdict: small 22px initial avatars and 11px names in a thin band; the rows are fine, but the pane around them is mostly empty and uses none of the person data HA provides.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-PresenceList-1 | high | fill | Rows float in tall template panes (99px header gap) | `showcase-tiles/02-PresenceListTile.png` |
| P-PresenceList-2 | medium | iconography | 22px avatars with 9px initials; `entity_picture` ignored though PersonTile renders it | `components.css:2114-2124` vs `2056-2061` |
| P-PresenceList-3 | medium | content | "AWAY" and "NOT HOME" on adjacent rows (G-DATA-9) | `PresenceListTile.tsx:26`; `MockHass.ts:286` |
| P-PresenceList-4 | medium | content | No "home since" or "away for" | `PresenceListTile.tsx:19-33` |
| P-PresenceList-5 | medium | data | Missing person returns null and the row silently disappears | `PresenceListTile.tsx:21` |
| P-PresenceList-6 | low | hierarchy | No pill or summary ("1 home") | `PresenceListTile.tsx:38` |
| P-PresenceList-7 | low | interaction | Not clickable, no detail view | `PresenceListTile.tsx:38` |

Content by size:
- S: avatar strip: up to 4 people, 36px avatars with a status ring, first name below; pill "1 home"; compact rows past 4.
- M: rows with 32px avatars, name, "Home since 4:12 PM" or "Away 2h", zone right; up to 5 people.
- W/L: up to 4 person cards in a row (48px avatar, name, zone, since).
- XL: cards plus per-person detail (phone battery from the source device_tracker; availability varies, verify).

Sizes: S, M, W, L, XL (default S for 2 to 4 people once the compact rows land, C17). Today 2 people measure 60px and fit S, but the Showcase's 3 people measure 91px against the S capacity of 86, so templates with 3 or more people use M until then (C1, 7.10).
Anatomy: header pill computed; body switches by class: strip (S), rows (M), cards (W and wider).
Merge: People look of the Group pane; PersonTile is the single-person case.
Fixes: ListSlot for rows; strip and card looks; `entity_picture` with PersonTile's avatar styles; `stateText()` for Home/Away and natural-case zones (drop the JS uppercase); MissingState row; since lines (with C8).
Effort: M.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### CalendarTile
Verdict: a reasonable agenda row style that breaks three ways: it reads an attribute real HA does not provide, it clips the next event when short, and it floats 4 rows when tall.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Calendar-1 | high | data | Reads `attributes.all_events`, which real calendar entities do not have (G-DATA-4) | `CalendarTile.tsx:42`; `MockHass.ts:257-265` |
| P-Calendar-2 | high | overflow | Centered overflow clips the next event (G-DATA-5) | W-6x6 and default: "3:00 PM Dentist" cut |
| P-Calendar-3 | medium | content | Demo events dated May 2026; no past filter or relative dating (G-DATA-3) | `MockHass.ts:260-263` |
| P-Calendar-4 | medium | fill | Count cap max 4 leaves tall panes with bands | L-6x12 gap 78, emptyBottom 81 |
| P-Calendar-5 | medium | hierarchy | Every row equal weight; day repeats per row instead of grouping | `components.css:1943-1974` |
| P-Calendar-6 | medium | content | Pill counts the sliced list, not the real upcoming count | `CalendarTile.tsx:46` |
| P-Calendar-7 | medium | content | All-day date-only starts parse as UTC and show the previous day in Michigan (G-DATA-8) | `CalendarTile.tsx:19-29` |
| P-Calendar-8 | low | interaction | Click opens a history plot of the calendar's on/off state (empty) | `CalendarTile.tsx:63-70` |

Content by size:
- S: next-event hero: title, relative time ("in 2h", "Tomorrow 9:00 AM"), location; "+3 more". Works on live HA today from the entity's own current or next event.
- M: next-event hero plus day-grouped agenda rows that fit; footer "+N"; T adds rows.
- W/L: next-event hero left, agenda right; or three day columns (today, tomorrow, next day).
- XL: hero plus a 7-day agenda, or a week strip above the agenda.

Sizes: S, M, T, W, L, XL (default M). The review's 4x9 default has no class; M fits hero plus 3 rows.
Anatomy: header (calendar name, pill "Next 3:00 PM" or "Today 2"); optional hero zone; day-grouped ListSlot.
Merge: separate type; shares ListRow with Todo and Notifications; could accept several calendar entities later.
Fixes: fetch via `hass.callApi('GET', 'calendars/<id>?start=..&end=..')` with parameters in the path, cached in the store (C21); HA returns start/end as `{dateTime}` or `{date}` objects, so map them; `parseHaDate` for all-day; drop past events; true count; a proper agenda modal (C23).
Effort: L.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### TodoListTile
Verdict: clean rows and the right interaction (the whole row toggles), but on real HA it shows nothing; in the demo it clips the first item when short, and 2 of its 5 rows are struck-through done items.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-TodoList-1 | high | data | Reads `attributes.items`, which todo entities do not expose (state is the open count; items need `todo/item/list` or `todo.get_items`); HassLike has no callWS | `TodoListTile.tsx:29-31`; `main.tsx:36-40` |
| P-TodoList-2 | high | overflow | Centered overflow drops the first item at S and the last at W | `sheets/TodoListTile.png` S-3x5 starts at "Mow lawn" |
| P-TodoList-3 | medium | content | Completed items interleaved with open ones and shown by default | `tileRegistry.tsx:988`; `TodoListTile.tsx:30` |
| P-TodoList-4 | medium | iconography | Unicode checkboxes at 14px (G-TYPE-10) | `TodoListTile.tsx:49`; `components.css:2013-2017` |
| P-TodoList-5 | medium | interaction | Rows about 27px tall; no way to add an item | `components.css:1988-1999` |
| P-TodoList-6 | low | data | Mock state "4" disagrees with the 3 open items | `MockHass.ts:268-276` |

Content by size:
- S: pill "3 left", up to 2 open items, footer "+N more · 2 done"; completed hidden.
- M: all open items that fit, then a collapsed "Done (2)" row.
- W/L: open items in 2 columns, or open | done side by side; due dates if present (from `todo/item/list`).
- XL: full list with due dates (overdue in warn), description as a second line, add-item field (`todo.add_item`).

Sizes: S, M, T, W, L, XL (default M).
Anatomy: header pill from the entity state (real HA's count); optional done/total progress bar at M and up; ListSlot rows with mdi checkboxes at `--touch-min`.
Merge: separate type; shares ListRow with Calendar and Notifications. Showcase Household is full (`sampleLayouts.ts:472-474`); adding Todo there means four quarter panes or replacing one.
Fixes: callWS in HassLike and `todo/item/list` refreshed on state change (C21); ListSlot; open first, `showCompleted` false by default with a collapsed done row; mdi checkboxes; fix the mock state.
Effort: L.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### NotificationFeedTile
Verdict: a tidy SCADA event log, but with 5 demo items it floats mid-pane in every tall slot, carries a latent 200px / 6-item cap, does not roll up the alarm it shows, and its data source is a mock-only attribute.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-NotificationFeed-1 | high | data | Custom `sensor.notifications` items attribute is not an HA convention (G-DATA-4) | `NotificationFeedTile.tsx:36`; `MockHass.ts:306-315` |
| P-NotificationFeed-2 | medium | fill | Fill set by item count, not the pane; latent `max-height: 200px` and max 6 | `components.css:2196` |
| P-NotificationFeed-3 | medium | hierarchy | A leak alarm is in the feed but the border is idle and the pill is a neutral "5 RECENT"; warn text white, alarm text red | `showcase-tiles/03`; `components.css:2233-2238` |
| P-NotificationFeed-4 | medium | content | HH:MM only, no date or relative time; demo items are from May 2026 (G-DATA-3) | `NotificationFeedTile.tsx:18-24, 39` |
| P-NotificationFeed-5 | medium | overflow | On a phone the pill wins and the label truncates ("NOTIFICA...") | `grp-lists/sc390-presence.png` |
| P-NotificationFeed-6 | low | overflow | Scroll clips mid-row with no fade or affordance | S-3x5 crop |
| P-NotificationFeed-7 | low | interaction | No acknowledge or dismiss; not clickable | `NotificationFeedTile.tsx:39-53` |

Content by size:
- S: hero: the most severe item in the last 24h, else the newest (dot, text, relative time); "+4 more". Needs the compact mode (content 110px).
- M: rows that fit, grouped Today / Yesterday, relative times ("12m").
- W/L: rows with time, text and source entity name (logbook entries carry entity_id).
- XL: list plus a 24h hourly count strip by severity and severity filter chips.

Sizes: S (compact), M, T, W, L, XL (default M).
Anatomy: header pill shows the worst level in the visible window ("1 alarm"), which also drives the BaseTile status (an "unacknowledged" model does not exist yet, so use the window); ListSlot rows; fade instead of a scroll.
Merge: separate type; shares ListRow.
Fixes: source from the logbook (`hass.callApi('GET', 'logbook/<start>?entity=...')` with parameters in the path) and/or `persistent_notification` over callWS (C21); logbook has no severity, so map one from domain/device_class (moisture, smoke, safety to alarm); relative times; computed pill and status; header pill yields to the label on narrow panes.
Effort: L.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

#### WeeklyDigestTile
Verdict: a wall of pre-wrapped text that overflows at every size, has no structure, and hides its last sections behind an invisible scroll: the opposite failure from the rest of the group.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-WeeklyDigest-1 | high | overflow | Overflows at all 5 sizes; final sections reachable only by scrolling inside the pane, with no affordance | size-metrics; `components.css:3080-3087` |
| P-WeeklyDigest-2 | high | hierarchy | Section titles ("Weather:") are the same 13px body text; "Sample Weekly Digest" repeats the header (G-TYPE-12) | `WeeklyDigestTile.tsx:22-42, 119` |
| P-WeeklyDigest-3 | medium | typography | Hanging indents from the source text break when lines wrap | M-3x9 crop |
| P-WeeklyDigest-4 | medium | color | SAMPLE mode sets status info: cyan border and pill that look like a live state | `WeeklyDigestTile.tsx:117` |
| P-WeeklyDigest-5 | medium | data | `new URL(url).host` throws for relative paths such as `/local/digest.json`, the natural way to serve it from HA | `WeeklyDigestTile.tsx:65, 133` |
| P-WeeklyDigest-6 | low | interaction | Not clickable; full text only by scrolling | `WeeklyDigestTile.tsx:117-121` |

Content by size:
- S: teaser: title and date, first line of the first section, "Open digest"; tap opens the modal with the full text.
- M: section headings with a one-line summary each, then a fade and footer.
- W/L: sections in 2 to 3 columns (Weather | Yields | Systems), each truncated with a fade.
- XL: the full digest in 2 columns with styled headings and bullets; fade plus modal for the rest.

Sizes: S (teaser), M (excerpt), L, XL (default L). **Resolved:** the review's 6x10 default maps to L. Every class needs the excerpt mode: without it the pane overflows at all five captured sizes, 6x12 included (P-WeeklyDigest-1), so C1 ships the excerpt with the pane or leaves it out of Showcase.
Anatomy: header pill with the digest date (not a status); structured sections (heading at `--fs-title`, real bullets with hanging indents); fade mask plus "Read more".
Merge: separate; could become a generic Brief or text pane later.
Fixes: parse structure (lines ending in ":" as headings, indented lines as bullets) or accept JSON sections `[{title, items[]}]`; real heading and list markup; drop the duplicate title; fade plus modal instead of the internal scroll; sample mode is idle with a "Sample" label; tolerate relative URLs.
Effort: M.
Direction: neutral.

### 7.6 Network and systems

Group pattern: body content measures the same at every size (Network 74x62px, ServerStats 47px tall, NAS about 185x66, SpeedTest 70, Starlink 62, UDM 116x44, Homelab 145 for 3 hosts); at L-6x12 the six single-block types fill 15 to 24% of the body height with emptyBottom 112 to 127px. Each block also adds `padding-top: var(--space-1)`, shifting content 2px below center. Extra width only goes to bars: ServerStats, Homelab and the Starlink obstruction row become 550 to 575px hairlines at W and L, while panes without bars waste the width (Network 11%, UDM 17%, NAS 27%). fillW overstates fill here because it counts the full-width header row (Network W fillW 0.95, body content 11%). The same down/up/ping triple is drawn four ways (17px value with 16px arrow; 17px with 14px; 14px with 12px; 12px inline) and units mix "MBPS", "Mbps" and "MB/s"; uppercasing erases the bit/byte distinction, so units never get text-transform under either direction (G-TYPE-11). Amber decorates healthy upload arrows; healthy utilization is sky blue in ServerStats (`--status-info`, `:2447`), green in Homelab (`:5277`) and the NAS ring (`:4690`), and the Starlink obstruction bar is green when low. The reviewer recommends one healthy fill for every utilization bar and ring, in the accent, not gray (input to D2). On live HA the four attribute-driven panes (Network, SpeedTest, Starlink, UDM) probably render "--" or "n/a", because real integrations expose separate sensors (not checked for every integration version; C21). Four types share mdiServerNetwork and two share mdiWifi (G-TYPE-10). The "aspect above 3:1" split rule proposed here would misclassify the 336x104 Network default; the class-based strip with a 480px width floor (5.3) avoids that. Merge direction: Network becomes a Connection pane with SpeedTest, Starlink and UDM as presets; ServerStats and Homelab become one Host pane (single- and multi-host), with NAS as its storage preset.

#### NetworkTile
Verdict: a 74x62px text cluster held at the vertical center; fits its 3x4 default but looks hollow at every template size and uses 11% of the width at W and L.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Network-1 | high | fill | Fixed cluster centered vertically (G-COMP-1) | L-6x12 content y 145-206 of 329, emptyBottom 118 |
| P-Network-2 | high | fill | Width never used; values hug the left edge (G-COMP-9) | body content x 14-87 at every size |
| P-Network-3 | medium | hierarchy | No hero: down and up share 17px and weight, ping 11px | `components.css:2390-2393, 2411-2415` |
| P-Network-4 | medium | color | Upload arrow is amber on a healthy pane (G-TYPE-2) | `components.css:2387-2389` |
| P-Network-5 | medium | typography | "MBPS" reads as megabytes (G-TYPE-11) | `components.css:2397` |
| P-Network-6 | medium | data | Any state other than "online", including unavailable, becomes a pulsing alarm with an OFFLINE pill (G-DATA-1) | `NetworkTile.tsx:23-24, 28` |
| P-Network-7 | medium | data | Speeds are attributes of a non-numeric entity, so no trend; the modal's chart box stays empty | `MockHass.ts:351-356`; `main.tsx:100-102` |
| P-Network-8 | medium | data | On live HA probably "n/a" everywhere: no core integration the reviewer knows publishes these attributes | `NetworkTile.tsx:25-27` |
| P-Network-9 | low | data | Raw unformatted values; mixed placeholders ("n/a" vs "--") | `NetworkTile.tsx:36, 41, 46` |

Content by size:
- S: two side-by-side hero cells ("940" down, "38" up) at the short hero step; footer "Ping 14 ms"; status rail and pill. Current data.
- M: hero pair on top, 24h throughput trend in the middle (needs numeric download/upload entity slots), footer with ping and jitter or loss if present.
- W/L: heroes stacked left, trend filling the right two thirds, ping under the chart.
- XL: heroes and ping across the top, full-width 24h chart with a time axis, stats footer (average down, 24h minimum, outage count from state history).

Sizes: S, M, W, L, XL (default S). The current 3x4 is grammar S.
Anatomy: Connection pane: header pill Online / Degraded / Offline / Unavailable; hero zone of two equal cells, top-anchored; flex trend; footer stats.
Merge: base of the Connection pane.
Fixes: slot structure (top hero, flex, footer); hero pair at `--hero-step`; neutral arrows; units verbatim; display-state classifier (unavailable is stale, not alarm); `value.ts` formatting; numeric entity slots for live data (C21).
Effort: L.
Direction: neutral.

#### ServerStatsTile
Verdict: three 6px bars in a 47px block, centered, with no status chrome; unfinished-looking above S, and at W and L the bars become 550px hairlines.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-ServerStats-1 | high | fill | Tiny fixed block centered | L-6x12 emptyBottom 126 |
| P-ServerStats-2 | high | hierarchy | No status and no pill: a CPU in alarm changes only a bar fill and an 11px value | `ServerStatsTile.tsx:44`; `BaseTile.tsx:16` |
| P-ServerStats-3 | medium | spacing | Bars stretch to the full width as 6px hairlines (about 90:1) | `components.css:2426` |
| P-ServerStats-4 | medium | color | Healthy bars sky blue here, green in Homelab for the same data | `components.css:2447-2449` vs `5277` |
| P-ServerStats-5 | medium | typography | The pane's only values are 11px | `components.css:2456-2462` |
| P-ServerStats-6 | low | consistency | Same entity at different precision than Homelab ("23.4%" vs "23%"; G-DATA-7) | `ServerStatsTile.tsx:31` |
| P-ServerStats-7 | low | interaction | Not clickable, while Homelab (same entities) opens a table | `HomelabTile.tsx:65, 72` |
| P-ServerStats-8 | low | data | Missing or unavailable renders "--%" next to an empty ok-class bar | `ServerStatsTile.tsx:21-23, 31` |
| P-ServerStats-9 | low | typography | Default label hardcoded uppercase (G-TYPE-5) | `ServerStatsTile.tsx:38` |

Content by size:
- S: three rows (CPU, RAM, Disk) spread over the body, value right-aligned at `--fs-value`, 6 to 8px bar under the label; rollup status in the rail and pill.
- M: three rows, each with a value and a 24h trend (works today: the states are numeric); Disk keeps a bar; footer uptime.
- W/L: three side-by-side columns, each with label, value and a short bar (A) or a ring (B); no bar longer than about 200px.
- XL: three columns, each with a value and a trend filling the column; footer uptime, load, temperature (new data).

Sizes: S, M, W, L, XL (default S).
Anatomy: Host pane, single-host mode: header pill with the worst metric ("OK", "Warn", "Hot") and a rail colored by it; metric rows as the PR4 Bar look.
Merge: one Host pane with Homelab.
Fixes: compute the worst metric and pass status and pill; rows `flex: 1`, top-anchored; columns at wide classes; one healthy fill (D2); precision from the decimals resolver; MissingState; clickable.
Effort: M.
Direction: A vs B: W and L meters (A: a short bar per metric; B: a small ring per metric). S and M neutral.

#### NASTile
Verdict: the clearest composition in the group (ring plus stats), but a fixed 185x66px unit centered; the hero % is 13px, the pill repeats the ring, and values clip on phone and portrait tablet.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-NAS-1 | high | fill | Fixed 80px ring plus stats, centered, never grows | body x 21-205, 66px tall at every size |
| P-NAS-2 | high | overflow | On phone and 768 portrait the fixed ring and label widths starve the value column; values break mid-number; label truncates "NAS ST..." (G-COMP-5) | `showcase-390.png`, `showcase-768.png` Systems row |
| P-NAS-3 | medium | hierarchy | Primary number (42%) is 13px | `components.css:4701-4705` |
| P-NAS-4 | medium | content | Pill repeats the ring ("10.1/24 TB"); prints "undefined/24 TB" when used_tb is missing | `NASTile.tsx:34` |
| P-NAS-5 | medium | data | unavailable/unknown parses to 0: 0% ring with a green ok rail | `NASTile.tsx:18, 25-27` |
| P-NAS-6 | medium | data | Attributes read_mbps/write_mbps labeled "MB/s": possibly off by 8 | `NASTile.tsx:30-31, 57, 61` |
| P-NAS-7 | low | typography | 10px/600 labels and 11px/400 mono values: the value is lighter than its label | `components.css:4717-4728` |
| P-NAS-8 | low | data | Read and write are attributes, so no throughput trend; capacity changes too slowly for 24h | `MockHass.ts:501-509` |
| P-NAS-9 | low | iconography | Same icon as Homelab beside it | registry `mdiServerNetwork` |
| P-NAS-10 | low | content | Template comment says the donut needs more than h6, but the pane fits at h5 | `sampleLayouts.ts:458-460` |

Content by size:
- S: needs the compact mode (content 96px vs 68px body): ring at body height left with % inside; "10.1 / 24 TB" as the primary line right.
- M: ring of about 130px centered at the top, used/total and free TB under it, three-cell footer (Read, Write, Users).
- W/L: ring at body height left; 2x2 stats grid (Read, Write, Users, Free TB computed as total minus used).
- XL: ring and stats in the top half; bottom half a read/write trend (needs numeric entities) or a per-volume list.

Sizes: S (compact), M, W, L, XL (default M). The review's 3x6 default has no class; W is the best-looking size where a template has room.
Anatomy: Host pane, storage preset: header pill shows health (OK, Degraded, Full, Unavailable), not capacity; ring from the Ring look sized from its zone.
Merge: storage preset of the Host pane; render the ring with the PR4 Ring look instead of its own SVG (`NASTile.tsx:40-53`).
Fixes: ring from the container; used/total TB into the body and guard undefined; stats under the ring below 200px width; display-state classifier; confirm the unit (MB/s vs Mbit/s); distinct icon; fix the template comment.
Effort: M.
Direction: neutral.

#### SpeedTestTile
Verdict: Network's layout plus a RUN TEST button: the same hollow bands, a button that drifts away from the values at wide sizes, and a 209-day-old result shown in healthy green.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-SpeedTest-1 | high | fill | Fixed 70px block centered | L-6x12 emptyBottom 116; M-3x9 74 |
| P-SpeedTest-2 | high | data | Stale result shown as healthy: green rail and green "209D AGO"; unavailable also green (G-DATA-3, G-DATA-8) | `SpeedTestTile.tsx:41-42`; `MockHass.ts:517` |
| P-SpeedTest-3 | medium | alignment | RUN TEST pushed to the far right of the ping row (about 527px of empty row at W) | `components.css:4780` |
| P-SpeedTest-4 | medium | typography | Precision differs between down and up ("942" vs "35.8"); 14px arrow vs Network's 16px | `SpeedTestTile.tsx:62, 67` |
| P-SpeedTest-5 | medium | color | Amber upload arrow; "MBPS" | `components.css:4745-4747, 4761` |
| P-SpeedTest-6 | medium | interaction | Default run sends `button.press` to the sensor entity; the mock is a no-op, so no feedback (G-DATA-13) | `SpeedTestTile.tsx:51-53`; `MockHass.ts:747-748` |
| P-SpeedTest-7 | medium | data | On live HA probably "--" for all values and a NEVER pill (the integration exposes separate sensors) | `SpeedTestTile.tsx:43-47` |
| P-SpeedTest-8 | low | interaction | A real button nested inside a role=button tile (G-DEV-3) | `BaseTile.tsx:30-36`; `SpeedTestTile.tsx:73-75` |
| P-SpeedTest-9 | low | consistency | Duplicates Network's markup under another class prefix | `SpeedTestTile.tsx:59-76` vs `NetworkTile.tsx:33-48` |

Content by size:
- S: hero pair "942" / "36" Mbps; footer "Ping 16 ms · 3h ago" plus a small run icon button; rail turns stale or warn past an age threshold.
- M: hero pair, trend of recent runs (each run is a state change of a numeric download sensor; needs that slot), footer with ping, timestamp and run.
- W/L: heroes left, results chart right, footer with timestamp and run button together.
- XL: 7-day results chart with average, min and max (needs C32 for 7 days), last run, run button.

Sizes: S, M, W, L, XL (default S once restructured as the Connection preset; its measured 89px today needs that change).
Anatomy: Connection pane, speedtest preset; pill shows freshness (Fresh, Stale, Testing).
Merge: preset of the Connection pane; the unique parts are freshness, timestamp and run action.
Fixes: status from the age of last_run (warn after 24h, stale after 7 days, owner can tune); age in the footer, not a green pill; run button beside the timestamp with its own running state; no nested interactive control (details button per R13); consistent precision; real run service; relative demo timestamp (C8).
Effort: S.
Direction: neutral.

#### StarlinkTile
Verdict: three label patterns in one 62px block, weaker throughput values than its siblings, and an obstruction bar that becomes a 575px hairline at W and L.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Starlink-1 | high | fill | Fixed block centered | L-6x12 emptyBottom 119; M-3x9 77 |
| P-Starlink-2 | medium | hierarchy | Throughput 14px with a 12px arrow, weaker than Network and SpeedTest for the same fact | `components.css:4818-4823` |
| P-Starlink-3 | medium | consistency | Three label patterns: inline, stacked label-over-value, grid bar row | `StarlinkTile.tsx:34-67` |
| P-Starlink-4 | medium | spacing | Obstruction bar full width with an undocumented x5 scale (20% fills it) | `StarlinkTile.tsx:62` |
| P-Starlink-5 | low | color | Obstruction is a bad-direction metric but its fill is green when low | `components.css:4864-4866` |
| P-Starlink-6 | low | typography | "OBSTR" abbreviation; raw state uppercased in the pill; unavailable becomes a pulsing alarm | `StarlinkTile.tsx:23, 32, 58` |
| P-Starlink-7 | low | interaction | Not clickable, unlike Network and SpeedTest | `StarlinkTile.tsx` |

Content by size:
- S: hero pair "187" / "18" Mbps; footer "Ping 38 ms · Obstructed 1.2%"; uptime moves to M.
- M: hero pair, throughput trend (the HA Starlink integration exposes downlink and uplink as separate sensors), footer ping, uptime %, obstruction.
- W/L: heroes left, chart right, three-cell stats footer; obstruction as a value or a short bar.
- XL: chart plus stats grid: ping, ping drop rate, uptime, obstruction, last boot (separate entities).

Sizes: S, M, W, L, XL (default S).
Anatomy: Connection pane, Starlink preset; footer stats in one pattern (label above value, equal cells).
Merge: preset of the Connection pane.
Fixes: same hero typography as Network; one footer stat pattern; obstruction as a value (or a bar capped at about 120px, true 0 to 100% scale, neutral fill that turns warn above a threshold); display-state classifier; clickable.
Effort: S.
Direction: neutral.

#### UDMTile
Verdict: the smallest block in the group (116x44px), offset from the shared left edge; CLIENTS is the group's only real hero, while the WAN status the pane exists for lives only in the pill and rail.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-UDM-1 | high | fill | Smallest fixed block, centered, largest bands | L-6x12 emptyBottom 127 |
| P-UDM-2 | medium | hierarchy | Throughput 12px inline with 10px units and 10px faint uptime, next to a 28px hero: no middle tier | `components.css:4888-4921` |
| P-UDM-3 | medium | alignment | Clients column centered with min-width 60px, so the block starts at x 29 instead of the 14px content edge | `components.css:4882-4887` |
| P-UDM-4 | low | typography | Raw numbers and uppercase "UPTIME 42D" / "CLIENTS" in JSX (G-TYPE-5) | `UDMTile.tsx:34, 39, 43, 45` |
| P-UDM-5 | low | data | Unavailable has no wan_status and falls through to a pulsing WAN DOWN alarm (G-DATA-1) | `UDMTile.tsx:21-23, 30` |
| P-UDM-6 | low | content | Not clickable; nothing about the gateway itself (CPU, memory, temperature) | `MockHass.ts:531-538` |

Content by size:
- S: hero pair "124" / "8" Mbps; footer "28 clients · up 42 d". Current data.
- M: hero pair, throughput trend (needs numeric WAN entities), footer clients and uptime.
- W/L: heroes left, chart right, footer clients, uptime, WAN IP if available.
- XL: chart plus stats grid: clients, uptime, gateway CPU, memory, temperature (the UniFi integration exposes device sensors; the reviewer was not sure which are enabled by default).

Sizes: S, M, W, L, XL (default S).
Anatomy: Connection pane, gateway preset; clients first in the footer (or a selectable hero slot).
Merge: preset of the Connection pane.
Fixes: drop the centered clients column and align to the content edge; throughput at hero size; `value.ts` formatting and natural-case strings ("28 clients", "Up 42 d"); display-state classifier; clickable.
Effort: S.
Direction: neutral.

#### HomelabTile
Verdict: the only pane in the group whose content scales with data, but its fixed 43px-per-host stack overflows small panes, center alignment silently clips the first host, and it has no status chrome.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Homelab-1 | high | overflow | Overflows at S and W; centering clips the top, so the first host disappears silently (G-DATA-5) | S-3x5 sheet starts at "RAM 59%" with no "HA" heading |
| P-Homelab-2 | medium | fill | Fixed height per host (about 43px plus 8px gap), so the needed size depends on host count | M-3x9 content 145px for 3 hosts |
| P-Homelab-3 | medium | hierarchy | No status on BaseTile; pill is a count, not health; the only Systems pane without a rail | `HomelabTile.tsx:65` |
| P-Homelab-4 | medium | typography | 11px host names against 10px labels, same weight and face: reads as one uniform column | `components.css:5246-5265` |
| P-Homelab-5 | medium | data | Missing or unavailable renders "0%" next to an empty ok bar: a down host looks idle | `HomelabTile.tsx:31-47` |
| P-Homelab-6 | low | spacing | At W and L bars stretch to about 563 x 5px | `components.css:5258` |
| P-Homelab-7 | low | content | The better wide layout exists only in the modal (HOST, STATUS, CPU, RAM, DISK, UPTIME table) | `HomelabTile.tsx:90-101, 124-135` |
| P-Homelab-8 | low | iconography | Same icon as NAS beside it | registry `mdiServerNetwork` |

Content by size:
- S: one 22px line per host (dot, name, CPU % and RAM % with 40px micro-bars); 3 hosts fit; beyond that, worst first plus "+N more". Below 200px width drop the micro-bars (they need about 190px).
- M: same table with 30px rows, up to about 5 hosts, footer summary (hosts up, average CPU).
- W/L: the modal's full table (HOST, STATUS, CPU, RAM, DISK, UPTIME) with rows that fill the body.
- XL: full table plus a 24h CPU trend column (works today: CPU entities are numeric).

Sizes: S, M, T, W, L, XL (default M). Better: the default height from the host count at insert time.
Anatomy: Host pane, multi-host mode: header pill "3 up" or "1 down" (warn or alarm) and rail by the worst host; ListSlot table rows, worst first.
Merge: one Host pane with ServerStats; NAS can be a row linking to the storage preset.
Fixes: ListSlot with "+N more"; single-line rows at S and M; lift the modal table into W and wider; rollup status and health pill; display-state classifier per host; distinct icon.
Effort: M.
Direction: A vs B: list row height (B rows are 8px taller, so each class shows about one row fewer; re-measure the fit counts and budgets after D12). Composition neutral.

### 7.7 Energy, climate and appliances

Group pattern: every pane is a fixed-height block centered vertically. Worst cases: AirPurifier in Showcase at 4x13 has a 75 to 82px block with 123px empty above and 129px below; AirPurifier at its 4x11 default gap 95 / emptyBottom 96; Appliance L-6x12 125/127; Laundry 6x11 default 83/86; Thermostat 4x13 default 87/81 (and 73/71 at 4x12 in Smart Home Starter). Centered overflow loses the thermostat's current temperature at S-3x5 and cuts it in half at W-6x6; Laundry at S-3x5 is cut top and bottom while the metric reports no overflow. EnergyFlow and Sankey are fixed-viewBox SVGs (300x180, 300x160, `meet`): their fill metrics (0.86 to 0.96) measure the svg box, not the drawing, which is 165 to 200px wide at W-6x6; SVG-unit text renders about 5 to 6px at S, 7px at W, 10 to 11px at M and 16 to 18px at L; on phone (358x328) the letterbox flips to the vertical axis (about 100px above and 70px below EnergyFlow). Fonts are literal px (32px thermostat current, 16px target, 14px PM, 12px appliance and laundry values; thermostat -/+ fall back to Arial). Controls are about 20px tall (`components.css:4360, 4475`), and on coarse pointers W cannot hold three 40px control rows, so W shows only the primary row and pushes the rest to the modal. Status rails are inconsistent (Thermostat, AirPurifier, Appliance set it; EnergyFlow, Sankey, Laundry, HVACSchedule never do). None of the 7 bodies uses useHistory; trends are the cheapest honest fill, within the C16 limits (24h only, index-sampled, no timestamps). Appliance, Laundry and HVACSchedule read attribute bags no real integration exposes (real devices expose machine state, job state, a `completion_time` timestamp, power and a door binary_sensor), so PR4 needs device-level slot mapping (C21). None of the 7 uses the display-state helper (Laundry renders a blank half, EnergyFlow silently drops a node). On the 768 tablet the 4-wide comfort panes round to 3 of 8 columns at h13 (about 271x356; code-derived, not visually verified). Holds under either direction: top hero, bottom controls, class switching, trend fill, humanized enums, touch sizes, role colors. Depends on direction: Energy node style (A boxed mono nodes, B round icon nodes like HA's energy card), appliance art (A progress bar, B device glyph in a ring), thermostat XL hero (A readout plus linear setpoint bar, B arc dial), label case. Merge direction: EnergyFlow hosts Sankey as one Energy pane; Thermostat absorbs Setpoint (Compact look) and HVACSchedule (Schedule look); Appliance hosts Laundry as its Group look.

#### EnergyFlowTile
Verdict: a clean diagram and a good palette, but a fixed 300x180 drawing that reads well only at M and L: illegible at S and W, letterboxed on every other aspect, and nothing added at large sizes.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-EnergyFlow-1 | high | fill | Fixed viewBox with `meet` letterboxes; fillW 0.96 is the svg box | `EnergyFlowTile.tsx:63-67`; W-6x6 drawing about 162 of 680px |
| P-EnergyFlow-2 | high | typography | SVG-unit text (label 9, value 11, sublabel 7) is about 5.5px at S, 7px at W (G-TYPE-8) | `components.css:1587-1604` |
| P-EnergyFlow-3 | medium | fill | On phone the letterbox moves to the vertical axis | `grp-energy/phone-1.png` |
| P-EnergyFlow-4 | medium | alignment | Battery sublabel "CHG" sits on the battery flow path; CHG/DSG is jargon at 7px | `EnergyFlowTile.tsx:85, 125` |
| P-EnergyFlow-5 | medium | color | Battery node green but its flow line generic blue; only solar has a role color on its line | `components.css:1561-1567, 1619-1625` |
| P-EnergyFlow-6 | medium | content | Node labels from friendly_name uppercased in a fixed 64-unit box; real names overflow | `EnergyFlowTile.tsx:25, 117-120` |
| P-EnergyFlow-7 | medium | content | Grid export only reverses the dash animation; value shown as abs() with no import/export word | `EnergyFlowTile.tsx:72, 122` |
| P-EnergyFlow-8 | low | iconography | mdiFlashTriangle reads as a hazard triangle (G-TYPE-10) | registry icon |
| P-EnergyFlow-9 | low | interaction | No status, click or history, while Sankey opens a modal | `EnergyFlowTile.tsx:61` |

Content by size:
- S: no diagram: hero "Home 4.5 kW", one stacked bar of the source mix in role colors, footer with import/export in words.
- M: portrait diagram (3 sources on top, Home at the bottom) at token sizes, plus a footer stating grid import/export and battery charging/discharging in words.
- W/L: W: 4-column KPI strip (Grid, Solar, Battery, Home) with value and direction word. L: landscape diagram at token sizes, or the strip with a trend per column (24h; numeric power sensors).
- XL: diagram chosen by aspect with a small trend per node, plus today's totals (solar yield, import, export; needs energy kWh sensors).

Sizes: S, M, W, L, XL (default L; XL where the template has room). The review's 6x10 default has no class.
Anatomy: flow region (flex) with HTML or px-positioned nodes at token sizes and an SVG connector overlay; footer in words.
Merge: host of the Energy pane with looks Flow (this), Sankey, Ranked bars, Summary; shared slots `sources[]` and `consumers[]` with roles.
Fixes: px layout from the pane size instead of a fixed viewBox (PaneContext gives the px, 5.4); orientation by aspect; role color per flow line (battery override beside the solar one); import/export and charge/discharge in words; natural-case names with truncation; mdiHomeLightningBolt; detail modal.
Effort: M.
Direction: A vs B: node style (A: boxed nodes with mono values; B: round icon nodes like HA's energy card). Flow geometry, colors and the footer line neutral.

#### SankeyTile
Verdict: the best-looking chart in the group at L, but the ribbon geometry is inconsistent, each side is normalized on its own scale, and it duplicates EnergyFlow's data in the same template row.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Sankey-1 | high | data | Ribbon ends have different widths: source end an equal split, consumer end proportional (the code comment admits a "uniform split") | `SankeyTile.tsx:18-21, 91-95` |
| P-Sankey-2 | high | data | Each side scaled to its own total, so 5.0 kW of sources and 6.9 kW of consumers draw the same height; battery charge is not a node, so consumers exceed sources in the demo | `SankeyTile.tsx:66-67`; `MockHass.ts:120-124, 224-243` |
| P-Sankey-3 | high | fill | Fixed viewBox letterboxes at W and S | `SankeyTile.tsx:30-31`; W-6x6 drawing about 200 of 680px |
| P-Sankey-4 | medium | hierarchy | Label bright, value muted and unitless ("1.8") | `components.css:5093-5104`; `SankeyTile.tsx:117-119` |
| P-Sankey-5 | medium | color | Ribbon color by source order, not role; source bars accent cyan, consumer bars info blue (G-TYPE-13) | `SankeyTile.tsx:101`; `components.css:5072-5077` |
| P-Sankey-6 | medium | overflow | Labels in fixed 46-unit gutters with no collision handling | `SankeyTile.tsx:114-119, 131-136` |
| P-Sankey-7 | medium | content | Three of four entities are EnergyFlow's, placed beside it in Showcase | `sampleLayouts.ts:414-415` |

Content by size:
- S: ribbons not supported: Energy Summary look or a ranked top-3 consumer list.
- M: ranked bars like the existing SankeyModal list (`SankeyTile.tsx:154-215`): sources block, loads block, value plus share bar.
- W/L: horizontal sankey sized to the pane, at most about 5 consumers plus "Other".
- XL: horizontal sankey with % share per node, an "Unmetered" remainder node and a totals footer; up to about 8 consumers.

Sizes: ribbon look at L and XL (W possible); S and M only through the list or summary looks (default L).
Anatomy: px-computed sankey; fixed label gutters (about 70px left, 90px right) keep text at token sizes.
Merge: Sankey look of the Energy pane; do not keep it as a separate type.
Fixes: allocate each ribbon as `src_i * con_j / total` and use that width at both ends; scale both columns to one total; add Unmetered (sources minus consumers when positive) and flag consumers exceeding sources; battery as a node; role colors; values with units, brighter than labels; label collision handling.
Effort: M.
Direction: neutral.

#### ClimateThermostatTile
Verdict: the right content in one fixed 210px stack: it clips its own hero when small, floats in 70 to 87px bands when large, its controls are mouse-sized, and keyboard activation of its controls is hijacked by the tile.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-ClimateThermostat-1 | high | fill | Large bands at the default and L sizes and in both templates | default 4x13 gap 87, emptyBottom 81; L-6x12 73/67 |
| P-ClimateThermostat-2 | high | overflow | Centered overflow clips the current temperature (G-COMP-1) | S-3x5 emptyBottom -7; W-6x6 -17 (68.5 half hidden) |
| P-ClimateThermostat-3 | high | interaction | Mode buttons about 20px, -/+ 24px (G-DEV-2) | `components.css:4305, 4360` |
| P-ClimateThermostat-4 | medium | interaction | Enter/Space on an inner button bubbles to BaseTile, which opens the modal (G-DEV-3) | `BaseTile.tsx:20-27, 33`; `ClimateThermostatTile.tsx:73-83` |
| P-ClimateThermostat-5 | medium | alignment | Readout full-width and centered; mode/fan/preset rows left-aligned and ending around 280px | L-6x12 crop; `components.css:4274-4283, 4339-4358` |
| P-ClimateThermostat-6 | medium | content | Raw enums; "NONE" offered as a preset (G-DATA-9) | `ClimateThermostatTile.tsx:128, 162` |
| P-ClimateThermostat-7 | medium | typography | 32px current (no token), 16px target, -/+ in Arial | `components.css:4291, 4305-4313, 4321` |
| P-ClimateThermostat-8 | low | hierarchy | Heating encoded three times in orange, and the active HEAT button the same orange (G-TYPE-2) | `ClimateThermostatTile.tsx:62-71, 91, 104, 125` |
| P-ClimateThermostat-9 | low | interaction | Buttons nested inside a role=button tile | `BaseTile.tsx:34`; `ClimateThermostatTile.tsx:92` |
| P-ClimateThermostat-10 | low | data | Modal's RECENT TEMPERATURE chart empty by default (plots the non-numeric climate state) | `ClimateThermostatTile.tsx:16-20, 227, 350` |
| P-ClimateThermostat-11 | low | content | "Ring" is a flat inset box; nothing shows current vs target distance | `components.css:4274-4283` |

Content by size:
- S: the Setpoint look: current temperature hero, target stepper, action as color plus word.
- M: hero plus stepper at the top, humidity and action line, humanized mode segment (4 visible) pinned bottom; fan and preset in the modal.
- W/L: left hero plus stepper; right control rows sharing the column width (coarse pointers: primary row only at W, all rows at L).
- XL: current-vs-target visual within min_temp..max_temp; control rows at 36px+; bottom strip with a temperature trend and the setpoint line (needs a paired sensor slot) or the schedule strip.

Sizes: S, M, W, L, XL (default M; fits at 179px with 5 modes).
Anatomy: top-anchored hero ("Heating to 70" as words); controls in the footer; one flex region (trend or schedule) at XL.
Merge: one Climate pane with Setpoint as the Compact look and HVACSchedule as the Schedule look and XL strip.
Fixes: class switching; `--touch-min` targets and `--font-mono` on -/+; stop key events from inner controls (G-DEV-3) and a details button instead of a whole-pane button; `stateText()` for modes and hide "none"; hero tokens; heating is `active` with `--mode-heat` on the numeral only; default `temperatureHistoryEntityId` or hide the empty chart.
Effort: M.
Direction: A vs B: XL hero (A: numeric readout plus a linear setpoint bar; B: arc dial around the readout). S to L neutral.

#### AirPurifierTile
Verdict: compact and correct at S, but every larger size is mostly empty, and the one number that matters (PM2.5) has no visual priority.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-AirPurifier-1 | high | fill | Biggest bands in the group (G-COMP-4) | Showcase 4x13 gap 123, content bottom 129; default 4x11 95/96 |
| P-AirPurifier-2 | high | hierarchy | No hero: PM2.5 14px like PM1 and PM10, no unit, no category; demo value sits exactly on the warn threshold | `components.css:4419-4424`; `AirPurifierTile.tsx:32-37, 81` |
| P-AirPurifier-3 | medium | interaction | Power button mixes action and state: reads "OFF" when on (styled like a preset), "ON" when off (highlighted) (G-DATA-13) | `AirPurifierTile.tsx:99-105` |
| P-AirPurifier-4 | medium | content | Two unlabeled percentages: pill "50%" is fan speed, beside "FILTER 67%" | `AirPurifierTile.tsx:77, 93-95` |
| P-AirPurifier-5 | medium | color | Status follows fan on/off, not air quality: orange PM2.5 inside a blue border | `AirPurifierTile.tsx:69, 81` |
| P-AirPurifier-6 | medium | content | No speed control despite `percentage`, no history, no modal | `AirPurifierTile.tsx:58, 77` |
| P-AirPurifier-7 | low | color | Airflow glow is a 40px strip pinned to the content block, rendering as a smudge (D9) | `components.css:4396-4403, 4493-4502` |
| P-AirPurifier-8 | low | spacing | Filter row grid stretches the bar across 6 columns, % far from its label | `components.css:4431-4436` |

Content by size:
- S: PM2.5 hero with unit and category ("12 µg/m³ · Moderate"), fan chip "Auto 50%", power icon button; PM1, PM10 and filter dropped.
- M: hero plus PM1/PM10 secondary, a PM2.5 24h trend (index-sampled; a 6h window needs C16), presets and power at the bottom, filter as a footer line.
- W/L: three columns: hero plus category | trend | controls (presets plus speed steps from `percentage_step`, which real fans expose and the mock lacks).
- XL: hero plus the PM trio, 24h trend with threshold bands at 12/35, speed slider (`fan.set_percentage`, handled by the mock), presets, filter life.

Sizes: S (compact), M, W, L, XL (default M).
Anatomy: hero top-left (PM2.5, unit, category colored by threshold); secondary pair; flex trend; controls footer with a separate power toggle showing real state.
Merge: keep as a fan plus air-quality composite, rendering PM readouts with the Value/trend component; later an "Air quality" look of a Fan pane.
Fixes: PM2.5 hero with unit and category and status from its thresholds; power as a separate toggle, presets as a pure segmented control; label the speed; trend flex; filter to the footer at a capped width; remove the glow or make it pane-wide (D9); modal.
Effort: M.
Direction: neutral.

#### HVACScheduleTile
Verdict: the only pane here that fills every size, but by stretching a chart with no axis labels and a confusing legend, on a data shape no real integration provides.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-HVACSchedule-1 | high | data | Bespoke data shape (`attributes.schedule` as 24 numbers plus `current_hour`); HA's schedule helper gives only on/off blocks, so an adapter needs scheduler-component or a vendor integration | `HVACScheduleTile.tsx:22-23`; `MockHass.ts:432-438` |
| P-HVACSchedule-2 | medium | content | Legend "62° HOUR 72°" puts the y range and the x title on one line; reads as 62 at 00h and 72 at 24h | `HVACScheduleTile.tsx:69-73`; `components.css:2852-2858` |
| P-HVACSchedule-3 | medium | hierarchy | No y labels, plateau values or gridlines; min-to-max y scale exaggerates small steps | `HVACScheduleTile.tsx:31-41, 51-61` |
| P-HVACSchedule-4 | low | content | Pill "NOW 68°" is the scheduled setpoint, ambiguous beside a thermostat reading 68.5 | `HVACScheduleTile.tsx:49` |
| P-HVACSchedule-5 | low | color | Now cursor in status warn (amber, dashed) for a neutral time marker | `components.css:2839-2844` |
| P-HVACSchedule-6 | low | alignment | Hour labels are HTML with space-between outside the SVG; only approximately under the ticks | `HVACScheduleTile.tsx:62-68` |
| P-HVACSchedule-7 | low | consistency | No default height; falls back to 7 | `tileRegistry.tsx:1159-1165` |

Content by size:
- S: text-first: setpoint now as hero, "Next 70° at 17:00", one-row 24-cell heat strip.
- M: next-change line plus a compact timeline with plateau labels.
- W/L: full-width timeline with a y gutter, plateau labels and a labeled now marker (its natural shape at L).
- XL: timeline plus an actual-temperature overlay from a paired sensor (needs timestamped history, C16).

Sizes: S, M, W, L, XL, BANNER (default L; M in a comfort row). The review's 6x6 default has no class; L is the nearest wide shape. BANNER is the full-width 24h timeline (L plan across 12 columns).
Anatomy: top line "Now 68°, next 70° at 17:00" (derived); flex chart with a 28px y gutter and ticks drawn inside the SVG.
Merge: Schedule look and XL strip of the Climate pane.
Fixes: schedule adapter interface and flag the current shape as demo-only; remove "HOUR" from the legend; y labels and plateau values; ticks at exact x; pill "Setpoint 68°"; accent now marker; default size.
Effort: M.
Direction: neutral.

#### ApplianceTile
Verdict: a three-line key/value list that never grows: at every size beyond S it is a small island of 12px text, with no hero for remaining time.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Appliance-1 | high | fill | 50px list centered | L-6x12 gap 125, emptyBottom 127; M-3x9 83/85 |
| P-Appliance-2 | high | fill | Width unused at W and L (values end around x 140 of 680) | `sheets/ApplianceTile.png` |
| P-Appliance-3 | high | hierarchy | No hero or progress: remaining "0:32" is 12px like "Normal" and "1400 W"; no done-at | `components.css:5225-5229`; `ApplianceTile.tsx:73-77` |
| P-Appliance-4 | high | data | Attribute-bag model does not match real SmartThings/HA devices | `ApplianceTile.tsx:47-55`; `MockHass.ts:570-592` |
| P-Appliance-5 | medium | iconography | Default icon is a wrench (reads as maintenance) | `tileRegistry.tsx:1577` |
| P-Appliance-6 | low | spacing | Label min-width 80px leaves about 59px for values at phone half width (175px) | `components.css:5218-5224`; `grp-energy/phone-2.png` |
| P-Appliance-7 | low | content | Remaining-time row hides only "00:00", but the idle microwave reports "0:00" | `ApplianceTile.tsx:73`; `MockHass.ts:586` |
| P-Appliance-8 | low | data | Detail modal plots the non-numeric appliance state: empty chart | `ApplianceTile.tsx:121-127`; `EntityDetailModal.tsx:34` |
| P-Appliance-9 | low | consistency | Pill shows raw uppercased state (RUNNING, PREHEATING) | `ApplianceTile.tsx:63` |

Content by size:
- S: icon and state word, remaining "32 min" as hero, thin progress bar, "Done 3:14 PM" (progress needs a total or start time, derivable from `completion_time` plus cycle start).
- M: progress ring with remaining time inside, cycle and done-at below, power chip at the bottom; idle shows "Finished 2 h ago".
- W/L: ring and state left; two-column key/value grid (cycle, done at, power, door, temps) right.
- XL: only with a power slot: W plus a power trend.

Sizes: S, M, W, L (XL only with a power slot) (default S). Below 200px wide, a compact stacked layout (R5).
Anatomy: hero top-left (device icon, state word, remaining time at a value token in a ring or above a bar); secondary line (cycle, done at).
Merge: host for Laundry as its multi-device Group look.
Fixes: hero plus progress plus done-at; device slots (state, job, completion_time, power, door, temps) for PR4 (C21); icon by device class (mdiDishwasher, mdiStove, mdiFridge, mdiMicrowave); parse the duration instead of string-comparing; `stateText()`; a modal that does not plot a non-numeric state.
Effort: M.
Direction: A vs B: cycle art (A: progress bar under the remaining time; B: device glyph inside a progress ring, the M plan above). Slots neutral.

#### LaundryTile
Verdict: two fixed 115px cells that look right only at W-6x6; elsewhere they clip or float, and the idle cell is faint yet dressed in active colors, so the pane reads as half-built.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Laundry-1 | high | fill | Bands at the default and L sizes | default 6x11 gap 83, emptyBottom 86; L-6x12 97/100 |
| P-Laundry-2 | high | overflow | Clipped at S while the metric reports no overflow | `sizes/S-3x5/LaundryTile.png` |
| P-Laundry-3 | medium | color | Idle cell border alpha 0.04, barely outlined; idle dryer still draws a blue drum and a blue dash | `components.css:5003-5011, 5052-5057`; `LaundryTile.tsx:73-88` |
| P-Laundry-4 | medium | iconography | Fixed 60px drum glyph (crosshair in a circle) reads as a scope; washer and dryer identical | `components.css:5034-5037`; `LaundryTile.tsx:53-86` |
| P-Laundry-5 | medium | hierarchy | No progress or done-at; remaining 12px; "0:48" ambiguous between minutes and seconds | `LaundryTile.tsx:43, 88`; `MockHass.ts:558` |
| P-Laundry-6 | medium | data | Same attribute-bag shape as Appliance; `extras` show raw state with no unit | `LaundryTile.tsx:16-31, 42-43` |
| P-Laundry-7 | low | consistency | Never sets status (a running washer leaves the border idle); mdiWrench; hardcoded cell names | `LaundryTile.tsx:33, 101, 111, 113-114` |
| P-Laundry-8 | low | consistency | Missing washer or dryer renders a blank half (G-DATA-4) | `LaundryTile.tsx:38-39` |

Content by size:
- S: two rows, no art: [icon] Washer, Running, 48 min with an inline bar; [icon] Dryer, Idle.
- M: two stacked cells, each with a progress bar, cycle and done-at.
- W/L: two side-by-side cells; W with compact bars, L with a progress ring holding the remaining time plus state, cycle and done-at (close to today's layout with the ring replacing the drum).
- XL: L plus a per-device power trend and a derived nudge when the washer finishes while the dryer is idle.

Sizes: S, M, W, L, XL (default M, which fits today at 122px; W once cells use the compact bar layout). The review's 6x6 default has no class.
Anatomy: Appliance Group look: N device cells as equal columns at W and wider, rows at S and M, each with the Appliance anatomy.
Merge: remove as a type: the Group look of Appliance, or two Appliance panes side by side.
Fixes: share one cell implementation with Appliance, names from the device; progress ring and mdiWashingMachine / mdiTumbleDryer instead of the drum; idle colors for idle cells and one "Idle" word; durations as "48 min"; rollup status; MissingState cell.
Effort: S.
Direction: A vs B: cycle art per cell (A: progress bar; B: glyph in a ring), as Appliance. Layout neutral.

### 7.8 Homestead and vehicle

Group pattern: all six bodied panes render a small composition (about 30 to 60px of body: Beehive about 30, Irrigation and Trash about 50, Mailbox and Vehicle 55 to 60) whatever the pane size, so the band grows by 14px per extra row on each side; at L-6x12 emptyBottom is 125 to 138px across the group with maxInnerGap within 4px of it. No hero tier: the primary value is 13px (Vehicle battery), 14px (Beehive, Generator fuel), 22px (Mailbox counts) or 32px (Trash days), and Mailbox and Trash are adjacent in both templates with different hero sizes. Primary information lives in the 10px pill (Trash bin type, Generator state, Vehicle state) and appears nowhere in the body; on phone the pill also truncates the label (G-TYPE-9). Alarm is overused: running generator, pickup day and a hive temperature outside 85 to 101F all pulse red; a generator running through an outage or a Michigan-winter hive sensor would pulse for hours or months (G-TYPE-2). Times lack context ("LAST: 11:30 AM" has no day; "LAST RUN MAY 10" has no time; the Trash date is one day early; G-DATA-8). The level bar exists three times (Generator `components.css:2658-2688`, Vehicle `4930-4965`, VehicleModal `6120-6155`): build one labeled LevelBar, which also becomes the Bar look in PR4. Mailbox centers while its neighbors left-align. Irrigation rows (about 23px, styled as text) toggle valves, and Vehicle buttons (26px) sit inside a pane that opens a modal on a near miss (G-DEV-2). The "default" captures used h6 for Irrigation, Beehive and Generator while the real fallback is 7 (`edit/types.ts:92`). Equipment and counts merges need slots that read an entity attribute (`fuel_level`, `battery_level`, `packages`, `mail`). A 1024 landscape wall tablet gets the 8-column reflow (container 992px under the 1024 threshold, `grid.ts:36`; G-DEV-5). Merge direction: Irrigation becomes a switch-list look of the List pane; Generator and Vehicle share an equipment pane; Trash becomes a days look of the Countdown pane; Mailbox a counts look of the Grid pane.

#### IrrigationTile
Verdict: two 23px text rows float mid-pane with no running summary, no pill and no time information, so any size above S reads as an empty box with a strip of text through the middle.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Irrigation-1 | high | fill | Fixed two-row block centered | L-6x12 emptyBottom 129; Homestead 4x10 gap 104 |
| P-Irrigation-2 | high | content | No status or pill while a zone runs: the only pane in its row with an empty header slot | `IrrigationTile.tsx:39`; Homestead LAND & ANIMALS row |
| P-Irrigation-3 | high | interaction | Rows are buttons that call `switch.toggle` but are styled as plain 23px text, with no confirmation (D8) | `IrrigationTile.tsx:20-28`; `components.css:2575-2588` |
| P-Irrigation-4 | medium | data | No time context: no remaining time, last run, next run or rain delay | `IrrigationTile.tsx:19`; `MockHass.ts:425` |
| P-Irrigation-5 | medium | alignment | At W label and state pinned to opposite edges (LAWN at x 36, IDLE ends at 667 of 680) | W-6x6, L-6x12 crops |
| P-Irrigation-6 | medium | consistency | Visually identical to StatusList rows; two types for one anatomy | `StatusListTile.tsx:41-44` vs `IrrigationTile.tsx:30-32` |
| P-Irrigation-7 | low | content | Registry default wires 2 of the 4 demo zones | `tileRegistry.tsx:896-899`; `MockHass.ts:389-392` |
| P-Irrigation-8 | low | iconography | mdiSprinkler at 16px reads as an "i" with a tick | `Icon.tsx:12` |
| P-Irrigation-9 | low | content | Zone labels are required uppercase props and ignore friendly_name | `IrrigationTile.tsx:5-8`; `tileRegistry.tsx:897-898` |

Content by size:
- S: 2 zone rows at `--touch-min` plus a running-count pill; more zones: running zone first, "+N more".
- M: up to 4 zones as 40px touch rows with a visible control affordance; running row highlighted with remaining time (needs a per-zone timer or duration entity); footer "Last run Garden 6:10 AM" (needs history).
- W/L: zones as a 2 to 3 column grid of cards (label over state), running card filled in `active` with remaining time (A: dense two-column rows; B: rounded cards).
- XL: only with 7+ zones, or a 24h on/off strip per zone (needs timestamped switch history).

Sizes: S, M, T, W, L (default M with the 4 demo zones). **Resolved:** the review's row formula (`ceil((48 + 40 x zones) / 28)`) is replaced by the grammar: S for 2 zones, M for 3 to 4, T for more.
Anatomy: header pill "1 running" (`active`) when any zone is on; ListSlot rows `minmax(40px, 56px)` with a switch glyph on the right.
Merge: switch-list look of the List pane (rows toggle, on = running, optional remaining-time slot).
Fixes: ListSlot; running count to status and pill; row affordance and 40px height; confirm or long-press before starting a zone (D8); per-zone duration entity; friendly_name labels; clearer icon (mdiSprinklerVariant) or larger header icon; wire all 4 demo zones.
Effort: M.
Direction: A vs B: W layout (A: dense two-column rows; B: rounded cards) and list row height (B rows 8px taller, about one zone fewer per class).

#### BeehiveTile
Verdict: three equal 14px readings in one line mid-pane with nothing leading and no trend; a 24h chart is available today, but the multi-day weight gain a beekeeper wants needs longer history.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Beehive-1 | high | fill | Fixed one-line composition centered | L-6x12 emptyBottom 138; Showcase and Homestead 4x10 gap 109 |
| P-Beehive-2 | high | hierarchy | No hero: weight, temp and humidity all 14px with 10px labels | `components.css:2552-2555` |
| P-Beehive-3 | high | data | No trend; useHistory covers only the last 24h, which shows the daily forager swing, not the multi-day gain the demo digest reports (+2.8 lb) | `main.tsx:93` |
| P-Beehive-4 | medium | content | Unavailable renders "NaNlb" / "NaN%" (parseFloat without a check) | `BeehiveTile.tsx:44, 65` |
| P-Beehive-5 | medium | content | HEALTHY pill from temperature alone, defaulting to ok: a hive without a temp sensor shows green HEALTHY on no data (G-TYPE-3) | `BeehiveTile.tsx:27, 38` |
| P-Beehive-6 | medium | content | Brood band 90 to 96F with alarm beyond 5F: in a Zone 6a winter a sensor outside the cluster reads well below 85F, so alarm plus pulse for months; thresholds not in the schema | `BeehiveTile.tsx:20, 28-31`; `tileRegistry.tsx:1058-1064` |
| P-Beehive-7 | medium | alignment | At W and L the three cells leave about 30% of the width empty | L-6x12 crop; `components.css:2535-2540` |

Content by size:
- S: weight hero with 24h delta (labeled "24h"), one secondary line "Temp 92F · Hum 58%".
- M: hero and delta on top, 24h weight trend in the middle, temp and humidity row at the bottom.
- W/L: hero and delta left, weight trend center, temp and humidity stacked right.
- XL: two stacked charts: weight (about 60%) and temperature with the brood band shaded (thresholds must be exposed first); a 7-day weight gain needs C32.

Sizes: S, M, W, L, XL (default M; S in templates where space is short). The trend is the payoff and the owner likes charts.
Anatomy: header pill states what was actually checked ("Brood 92F") or no pill without a temp sensor; weight hero; flex trend; bottom secondary row.
Merge: could be a preset of the Grid pane (per-metric thresholds, separate entities), but it keeps a hero and trend, so leave it standalone for PR4.
Fixes: weight as hero with 24h delta; TrendSlot (5.7); display-state classifier; no pill without data; brood thresholds in the schema with a seasonal or winter mode, and warn (not alarm) out of band (owner's call on the values); capped row width.
Effort: M.
Direction: neutral.

#### TrashScheduleTile
Verdict: tight and correct-looking at its 3x4 default, but the fact that matters (which bin) is a 10px gray pill, the date is one day early, and larger sizes float.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-TrashSchedule-1 | high | data | Date one day early: a date-only ISO string parsed as UTC midnight ("2026-05-16", a Saturday, renders "FRIDAY, MAY 15") (G-DATA-8) | `TrashScheduleTile.tsx:14`; `MockHass.ts:397` |
| P-TrashSchedule-2 | high | hierarchy | Bin type only in an idle-gray 10px pill; the body is a bare number | `TrashScheduleTile.tsx:38` |
| P-TrashSchedule-3 | medium | overflow | Pill truncates the label on phone ("TRASH P...") | `showcase-390` crop |
| P-TrashSchedule-4 | medium | fill | Content does not grow | L-6x12 emptyBottom 129; Showcase 2x8 gap 69 |
| P-TrashSchedule-5 | medium | content | "0 DAYS" and "1 DAY" instead of Today and Tomorrow; pickup day maps to alarm and pulses red all day (G-TYPE-2) | `TrashScheduleTile.tsx:35, 41-42` |
| P-TrashSchedule-6 | low | consistency | Left-aligned while the adjacent Mailbox centers | `sampleLayouts.ts:295-296, 407-408` |

Content by size:
- S: relative day as hero ("Tomorrow", "Sat", "2 days"), bin type as icon plus word, date on the same line.
- M: next 3 pickups by type (needs the integration's full schedule; the tile reads only next_date and next_type).
- W/L: W only: hero block left, 7-day strip with day names right (computed from next_date; only the next pickup can be marked).
- XL: not supported.

Sizes: S, W (default S); M only with the full schedule.
Anatomy: header pill only for urgency ("Tonight", "Today"); hero relative day; bin type directly under it.
Merge: days look of the Countdown pane with a category tag slot.
Fixes: `parseHaDate` for local date-only parsing (also `CountdownTile.tsx:33`); bin type into the body with a type icon; Today/Tomorrow words; pickup day is warn at most (day-before evening reminder as the attention case); left alignment shared with Mailbox.
Effort: S.
Direction: A vs B: hero face (A: mono at the 30/36/44px steps; B: Barlow 600 at about 40/48/64px, re-measure the 0.6 fit factor before trusting the fit rule, 5.6). Layout and slots neutral.

#### GeneratorTile
Verdict: the state lives only in a 10px pill and the fuel bar is unlabeled, so the body reads as an anonymous progress bar plus two footnotes; templates stretch it to 10 rows.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Generator-1 | high | hierarchy | State (Standby, Running, Exercising, Fault) only in the header pill; no hero | `GeneratorTile.tsx:47` |
| P-Generator-2 | high | content | Fuel bar has no label: "78%" of what (G-DATA-10) | `GeneratorTile.tsx:49-57` |
| P-Generator-3 | high | fill | Fixed block centered; templates stretch it to 10 rows (G-COMP-2) | L-6x12 emptyBottom 128; Homestead 3x10, Showcase 4x10 gap 97 |
| P-Generator-4 | medium | color | running maps to alarm: red border, pill and pulse for the whole outage (G-TYPE-2) | `GeneratorTile.tsx:31-33` |
| P-Generator-5 | medium | content | "RUNTIME 42.5 hr" ambiguous; "LAST RUN MAY 10" drops the time although last_run carries 14:20 | `GeneratorTile.tsx:14, 58-68` |
| P-Generator-6 | medium | consistency | Fuel bar duplicates the Vehicle battery bar (and a third copy in VehicleModal) | `components.css:2658-2688, 4930-4965, 6120-6155` |
| P-Generator-7 | low | typography | 14px 700-weight mono "78%" is synthetic bold (G-TYPE-7) | `main.tsx:28`; `tokens.css:59-62` |

Content by size:
- S: state hero ("Standby", with "since" when running), labeled fuel bar, one fact line ("Exercised 4d ago · 42.5 engine hrs").
- M: state hero; fuel as a vertical tank (Tank look) on the left; facts on the right: last run, engine hours, next exercise and battery if present.
- W/L: W only: three columns: state hero | labeled fuel bar | facts.
- XL: not supported (a fuel trend needs a separate fuel sensor; `fuel_level` is an attribute and history parses state only).

Sizes: S, M (tank look), W (default S; M with the tank look in Homestead Ops beside the tanks, so the height is earned).
Anatomy: header pill only when abnormal (Fault, Low fuel); state word as hero; LevelBar; facts.
Merge: one equipment pane with Vehicle (state, primary level, facts, actions), with a level slot that reads an entity or an attribute.
Fixes: state hero, pill only for Fault or Low fuel; "Fuel" label and the shared LevelBar; "Engine hrs"; relative last run with time; running is `active`, fault is alarm, exercising idle or active; mono weight fix (C25).
Effort: M.
Direction: neutral.

#### MailboxTile
Verdict: two clean counts that work at 3x4, but center alignment breaks from every neighbor, the last delivery has no day, and there is no data to fill larger sizes.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Mailbox-1 | medium | alignment | Centered composition while Trash beside or above it and the rest of the group left-align | `components.css:2724-2729, 2743-2748` |
| P-Mailbox-2 | medium | content | "LAST: 11:30 AM" has no day | `MailboxTile.tsx:11-18` |
| P-Mailbox-3 | medium | fill | Content does not grow; at W the two counts drift apart | L-6x12 emptyBottom 125; L crop counts at x 175 and 505 |
| P-Mailbox-4 | low | content | Empty state "0 PACKAGES 0 MAIL" plus an EMPTY pill says the same thing three times | `MailboxTile.tsx:30-37` |
| P-Mailbox-5 | low | hierarchy | 22px heroes next to Trash's 32px | `components.css:2730-2736` vs `2632-2638` |

Content by size:
- S: left-aligned hero counts with labels under them, relative last delivery with the day ("today 11:30", "Tue 14:02").
- M: not supported without new data (the Mail and Packages integration adds per-carrier counts and the USPS image).
- W/L: only with carrier data; otherwise cap at S.
- XL: not supported.

Sizes: S (default S); W only with carrier data.
Anatomy: header pill only when there is something ("3 new"); counts side by side; footer age.
Merge: counts look of the Grid pane, once metric slots can read attributes.
Fixes: left-align; relative age plus day from `time.ts`; one-line zero state and no EMPTY pill; shared hero step; default S.
Effort: S.
Direction: neutral.

#### VehicleTile
Verdict: a compact battery bar and four small buttons defaulted into a 4x10 box; emoji lock glyphs, a house icon, a cryptic "CLIM" and a lock highlight that never changes after a tap undermine the controls.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Vehicle-1 | high | fill | Registry default 4x10 for about 75px of content; Showcase uses the same slot; the template comment claims the opposite | `tileRegistry.tsx:1396-1397`; `sampleLayouts.ts:468-469`; default gap 98 |
| P-Vehicle-2 | high | iconography | Lock and unlock are color emoji (about 10px, amber, platform-dependent; G-TYPE-10) | `VehicleTile.tsx:105, 113` |
| P-Vehicle-3 | high | hierarchy | "Can I drive" (battery 13px regular, range 11px) barely larger than 10px button labels | `components.css:4955-4970`; `VehicleTile.tsx:80` |
| P-Vehicle-4 | medium | data | Lock and climate highlight read the sensor's attributes before the lock and climate entities, so after Unlock the highlight does not change | `VehicleTile.tsx:43-44`; `MockHass.ts:546-547, 731-735` |
| P-Vehicle-5 | medium | iconography | Default icon mdiHome; the curated set has no car | `tileRegistry.tsx:1400` |
| P-Vehicle-6 | medium | content | "CLIM" abbreviation; separate Lock and Unlock buttons with the current state highlighted mix state and command (G-DATA-13) | `VehicleTile.tsx:99-125` |
| P-Vehicle-7 | medium | interaction | Buttons 26px tall; a near miss opens the modal (G-DEV-2) | `components.css:4976-4985`; `VehicleTile.tsx:81` |
| P-Vehicle-8 | medium | data | With no startService, Start confirms and then calls `button.press` on the vehicle sensor, which HA rejects | `VehicleTile.tsx:59-63`; `tileRegistry.tsx:1399` |
| P-Vehicle-9 | low | interaction | Lock, Unlock and CLIM render and silently no-op when their entity is unset | `VehicleTile.tsx:51, 67, 99-125` |
| P-Vehicle-10 | low | interaction | Enter on an inner button opens the modal (G-DEV-3) | `BaseTile.tsx:20-26`; `VehicleTile.tsx:50, 56, 66` |

Content by size:
- S: battery % and range hero row, full-width LevelBar, one lock-state chip; Start and climate move to the modal.
- M: hero and bar on top, facts (lock, climate, charging) in the middle, control row pinned bottom (Lock, Start, Climate) at `--touch-min`.
- W/L: left half hero, bar and facts; right half 2x2 control grid with full-size buttons.
- XL: only when the extra attributes exist (odometer, tire pressure, fuel, which VehicleModal reads but the demo lacks).

Sizes: S, M, W, L (default M; S in templates where space is short). **Resolved:** the review's 3x7 maps to M.
Anatomy: header car icon and a state pill (Parked, Driving, Charging; driving is `active`, not warn); hero range or battery; LevelBar; controls in the footer.
Merge: equipment pane shared with Generator.
Fixes: default M and fix the Showcase slot and stale comment; mdiCar or mdiCarElectric in `iconLookup.ts`; mdi lock icons with text labels; entity state before attributes; "Climate"; hide unwired controls; lock as one state toggle (A may keep explicit Lock/Unlock commands); confirm Unlock like Start (D8); fix the Start default target; key handling (C9).
Effort: M.
Direction: A vs B: lock control (A may keep explicit Lock and Unlock commands; B uses one labeled state toggle). Unlock confirms under both (D8).

### 7.9 HeaderTile (three reviews merged)

Three group reviews evaluated HeaderTile (environment, lists, homestead). Their findings are merged here.

Verdict: a clean 18px section label that does its job at 12x2, but every template spends status colors on it as decoration, it carries no information, it sits apart from the panes it introduces, it gets no edit chrome, and the Welcome tab misuses it as bodiless callout cards.

| ID | Sev | Category | Issue | Evidence |
|---|---|---|---|---|
| P-Header-1 | high | color | Status colors used as decoration in every template (10 of 18 headers info blue; HOUSE STATUS, SECURITY, LAND & ANIMALS amber; ENERGY, HOUSEHOLD, CLIMATE green); an amber HOUSE STATUS rule sits directly above two red alarm panes; the accent options include alarm (G-COMP-11) | `sampleLayouts.ts:147-479` (e.g. 366, 433 warn; 411, 471 ok); `components.css:3485-3496`; `showcase-1440.png` |
| P-Header-2 | medium | spacing | Text centered in a 48px cell: about 17px from baseline to rule, 8px from rule to panes, so the header binds to neither section | `components.css:3463-3470`; `showcase-tiles/00-HeaderTile.png` |
| P-Header-3 | medium | content | Carries no information: a section with an active alarm looks identical to a calm one; the subtitle prop exists but no template uses it, and there is no right-hand slot | `HeaderTile.tsx:5, 12-17`; `tileRegistry.tsx:1702`; `sampleLayouts.ts:491-493` |
| P-Header-4 | medium | interaction | Draggable and resizable with no min or max; resizing makes a large empty box | `tileRegistry.tsx:1693-1714`; `DashboardGrid.tsx:127` |
| P-Header-5 | medium | interaction | Edit chrome targets `.tile` only, so headers get no dashed or selection outline in edit mode | `components.css:6968-6977`; `edit-banner-1440` |
| P-Header-6 | medium | consistency | The Welcome tab (active on a fresh install) uses HeaderTiles as 4x5 callout cards with subtitles and no surface (G-DATA-14) | `sampleLayouts.ts:94-123` |
| P-Header-7 | low | typography | Text stored uppercase although CSS already uppercases it (G-TYPE-5); `font-size: 18px` redeclared after the headline shorthand would pin the size if the token changes | `components.css:3472-3476`; `tokens.css:54` |
| P-Header-8 | low | alignment | Title inset 12px while pane content starts at 14px | template metrics |
| P-Header-9 | low | hierarchy | 2px colored rules plus pane borders plus status borders stack many lines per screen (8 colored rules in Showcase) | `showcase-1440.png` |

Content by size: full width only. Title left (optional one-line subtitle; it fits the 46px inner height, as the Welcome "GET STARTED" header shows); optional rollup pill on the right from the panes between this header and the next (R21).

Sizes: HEADER (12x2) only; lock width and height in the registry (`sizes: ['HEADER']`, 5.8). **Resolved:** the lists review's 6x2 half-width headers for side-by-side sections are deferred until sections are first-class (Later, no change number yet); the environment and homestead reviews' full-width-only position holds for PR4.
Anatomy: title anchored bottom-left (`justify-content: flex-end`) with a neutral 1px rule directly under it and more space above than below, so the header binds to the section below; title inset 14px to match pane content; rollup pill right-aligned.
Merge: not a pane. Long term a section primitive of the grid (no BaseTile, not resizable); section membership derives from the canonical y range down to the next header.
Fixes: recolor template headers to the neutral `default` accent (already the registry default, so the fix is in the templates, C1) and stop the `accent` prop accepting status names (C26); bottom-anchor the text; lock the size; extend edit outlines to `.grid-tile > .header-tile`; natural-case text; remove the redundant `font-size`; rebuild Welcome with real surfaces (C33); rollup pill via a pure `deriveStatus` per registry entry (G-COMP-11).
Effort: S for color, spacing, lock and edit chrome; M with the rollup pill (it needs layout-store access from inside the tile plus entity collection, as `AlarmChips.tsx:22` does).
Direction: neutral (label case changes globally in C24 and C29, not per pane).

### 7.10 Registry spec table

One row per registry type, in section 7 order. This is the input for C18 (`PaneSizeSpec`), C4 (`phone`), C5 (interim defaults) and C19 (look families). Sizes come from the section 7 Sizes lines; a class marked "(after Cn)" or "(compact, C17)" joins `sizes` when that change ships, and until then the editor offers only classes that pass the fill harness with no overflow (5.14). `grows` is the FlexKind of the default look (5.7). Phone values are the device review's class table (`edsrc/dev-spec.md` section 6: chip-half and square-half are `half`, the rest `full`); rows marked "editor-derived" are types that table does not list. The interim default is what C5 ships before C9, C16, C17 and C19; every interim default fits its measured content today. Six rows were corrected after S0 was measured in the browser (Network, Starlink, HistoryBars, Heatmap, StatusList, Irrigation: the reason is in each row); do not revert them from the Default column without re-measuring.

| Type | Sizes | Default | grows | phone | Look family (C19) | Interim default (C5) |
|---|---|---|---|---|---|---|
| Value | S; M, W, L as the trend look (after C16) | S | hero; trend look: trend | half (chip-half) | Measurement (number, host) | S |
| Status | S; M, W (after C16) | S | hero; trend after C16 | half (chip-half) | State | S |
| Alarm | S, W | S | none | half (chip-half) | State (alert look) | S |
| Toggle | S | S | none | half (chip-half) | Action (switch) | S |
| Button | S, M, W | S | attrs | full (control-chip) | Action (button) | S |
| SceneButton | S; W as a multi-scene look (later) | S | none | full (control-chip) | Action (scene) | S |
| Person | S; W (after C16) | S | none | half (chip-half) | Group (single person) | S |
| Countdown | S, W | S | hero | half (chip-half) | Countdown | S |
| Setpoint | S, M, W, L | S | attrs | full (control-chip) | Climate (compact) | S |
| Slider | S, M, W | S | attrs | full (control-chip) | Light (dimmer) | S |
| ColorPicker | S (compact, C17), M, W, L, XL | M | attrs | full (editor-derived) | Light (color) | M |
| LightFan | S (after C9), M, W | S | attrs | full (chip-full) | none (device composite) | M until C9, then S |
| Curtain | S (compact, C17), M, W, L | M | visual | full (control-full) | Cover | M |
| Blinds | S (compact, C17), M, W, L, XL | M | visual | full (control-full) | Cover | M |
| Vacuum | S, M, W | S | attrs | full (control-full) | none | S |
| MediaPlayer | S (compact, C17), M, W, L, XL | M | visual | full (control-full) | none | M |
| Tank | S, M; W, L, XL (after C17 lifts the cap) | M | visual | full (chip-full as the Bar look; half once stacked) | Measurement (tank) | M |
| Gauge | S, M; W, L, XL with secondary content (after C17) | M | visual | half (square-half) | Measurement (arc) | M |
| Donut | S, M; W, L, XL only with secondary content | M | visual | half (square-half) | Measurement (ring) | M |
| Bar | S, W; M, L with the trend block (after C16) | S | trend | full (chip-full) | Measurement (bar) | S |
| Sparkline | S, M, W, L (until merged) | S | trend | full (chip-full) | History (line, S) | S |
| HistoryBars | S, M, W, L, XL, BANNER | L | visual (grows after C17) | full (chart-full) | History (bars) | M until C17 (S clips the base of the bars by 15px) |
| Heatmap | S (compact, C17), M, W, L, XL, BANNER | M | visual | full (chart-full) | History (calendar) | T until C17 (the square cells make the grid 18px too tall for M at 336px wide; T fits at every width) |
| Plot | S (compact, C17), M, W, L, XL, BANNER | L | visual | full (chart-full) | History (line) | L |
| Clock | S, M, W, L, XL (W and L need the sun block; `sizesWhen`, sun slot defaults to `sun.sun`) | S | hero | half (chip-half) | none (Sky look host later) | S |
| Weather | S (compact, C17), M, W, L, XL | L (M where space is short) | forecast | full (media-full) | none (hosts the Wind look) | L |
| WindCompass | S (compact, C17), M, W, L, XL | M | visual | half (square-half) | none (Wind look of Weather later) | M |
| SunMoon | S (compact, C17), M, W, L, XL | M | visual | half (square-half) | none (Sky look of Clock later) | M |
| WeatherRadar | M, L, XL | XL | visual | full (media-full) | none (Embed preset later) | M until C17 removes the frame aspect-ratio |
| Timer | S (compact, C17), M, W, L, XL | M | visual | half (editor-derived, as Countdown) | Countdown | M |
| Camera | S, M, W, L, XL | XL (M for secondary feeds) | visual | full (media-full) | none (media frame) | XL |
| AreaList | S, M, W, L, XL | L | list | full (list-full) | Group (table) | L |
| MultiMetric | S, M, W, L, XL, BAND | W | trend | full (list-full) | Group (grid) | W |
| StatusList | S, M, T, W, L, XL | M | list | full (list-full) | Group (list) | S (the default is 1 entry; S holds 3 rows, 4 or more need M) |
| PresenceList | S, M, W, L, XL | S for 2 people; M for 3 or more until C17 | list | full (list-full) | Group (people) | S (2 people), M (3 or more) |
| Calendar | S (compact, C17), M, T, W, L, XL | M | list | full (list-full) | none | M |
| TodoList | S (compact, C17), M, T, W, L, XL | M | list | full (list-full) | none | M |
| NotificationFeed | S (compact, C17), M, T, W, L, XL | M | list | full (list-full) | none | M |
| WeeklyDigest | S (teaser), M (excerpt), L, XL; all need the excerpt mode (C1) | L | list | full (text-full) | none | excluded until the excerpt ships |
| Network | S, M, W, L, XL | S | trend | full (chip-full) | Connection (base) | M until the Connection restructure (S clips 8px) |
| ServerStats | S, M, W, L, XL | S | trend | full (editor-derived, as Network) | Host | S |
| NAS | S (compact, C17), M, W, L, XL | M | visual | full (list-full) | Host (storage preset) | M |
| SpeedTest | S (after the Connection restructure, C19), M, W, L, XL | S | trend | full (chip-full) | Connection (preset) | M |
| Starlink | S, M, W, L, XL | S | trend | full (editor-derived, as Network) | Connection (preset) | M until the Connection restructure (S clips 7px) |
| UDM | S, M, W, L, XL | S | trend | full (editor-derived, as Network) | Connection (preset) | S |
| Homelab | S (compact, C17), M, T, W, L, XL | M | list | full (list-full) | Host (multi-host) | M |
| EnergyFlow | S, M, W, L, XL | L (XL where the template has room) | visual | full (chart-full) | Energy (flow, host) | L |
| Sankey | L, XL as the ribbon look (W possible); S, M through the list and summary looks (C19) | L | visual | full (chart-full) | Energy (sankey) | L |
| ClimateThermostat | S (compact, C17), M, W, L, XL | M | attrs | full (control-full) | Climate (full) | M (shows whole button groups only: all three from 299px wide, Mode and Fan at 242 to 282px, Mode alone at 175px) |
| AirPurifier | S (compact, C17), M, W, L, XL | M | trend | full (control-full) | none (fan plus air-quality composite) | M |
| HVACSchedule | S (compact, C17), M, W, L, XL, BANNER | L (M in a comfort row) | visual | full (chart-full) | Climate (schedule) | L |
| Appliance | S, M, W, L; XL with a power slot (`sizesWhen`) | S | visual | full (editor-derived) | Appliance (host) | S |
| Laundry | S (compact, C17), M, W, L, XL | M | list | full (list-full) | Appliance (group) | M |
| Irrigation | S, M, T, W, L | M (4 zones; S for 2) | list | full (list-full) | Group (switch list) | S (the default is 2 zones; 3 or more need M) |
| Beehive | S, M, W, L, XL | M (S where a band is short) | trend | full (chip-full) | none (standalone for PR4) | S until C16 |
| TrashSchedule | S, W; M with the full schedule (`sizesWhen`) | S | list | half (chip-half) | Countdown (days) | S |
| Generator | S, W; M as the tank look (`looks`) | S | attrs | full (chip-full) | equipment | S |
| Mailbox | S; W with carrier data (`sizesWhen`) | S | none | half (chip-half) | Group (counts) | S |
| Vehicle | S, M, W, L | M (S where a band is short) | attrs | full (chip-full) | equipment | S until C17 |
| Header | HEADER | HEADER | none | full (editor-derived) | none (section primitive) | HEADER |

Type counts: 60 rows (59 measured types plus HeaderTile). Families: Measurement 5, History 4, State 2, Action 3, Light 2, Cover 2, Climate 3, Connection 4, Host 3, Group 7, Countdown 3, Energy 2, Appliance 2, equipment 2 (44 types); 16 types stay outside a family for PR4 (marked none).

---

## 8. Prioritized change list

Buckets, in shipping order: **Quick wins** (can ship now, small PRs), **PR4** (editor and entity model), **PR5** (restyle, direction-dependent), **Later**. Inside each bucket, items are ordered by how much they reduce the owner's complaint (forced-equal panes that look empty or cut off). Effort: S under a day, M one to three days, L more. File paths are relative to `C:/ClaudeProjects/realm`; tile files live in `src/components/tiles/`.

Top five by impact on the complaint: C1 (Showcase re-cut), C3 (anchor legacy bodies, top-align lists), C17 (flex slots and tile migrations), C2 (re-cut the other two templates), C15 (size foundation).

### 8.1 Quick wins (can ship now, small PR)

**C1. Re-cut Showcase to the grammar.** Effort S to M (S for the layout; the WeeklyDigest excerpt adds about a day).
- What: rewrite the Showcase layout on the 3x4 cell (5.2) as the band table below. Seven sections (R20): Security merges into House status, which goes first so active alarms sit at y 169 to 385. Environment becomes two h8 bands; the Clock moves to Household. Systems stays four M panes until C34. WeeklyDigest ships its excerpt mode in C1 at L (first heading block, bottom fade, "Read more" into the C23 modal; `WeeklyDigestTile.tsx` and `components.css:3080-3089`), otherwise it leaves Showcase until the excerpt lands and a 24h Plot L takes its slot. All header accents `default`; add `sensor.outdoor_humidity` = 62 (device_class humidity), the one new demo sensor; Camera placeholder text matches its label.
- Result: 102 rows (118 today), 7 headers (8 today), 39 panes (36 today). The three new panes use entities MockHass already has: a 24h outdoor-temp Plot, a Smoke alarm on `binary_sensor.smoke_basement` and Irrigation with all 4 zones. Estimated empty share about 22% (37% today), computed from measured content heights (template props where present, elastic panes at their measured 12 to 19px of empty band, Camera counted as filled, the Digest excerpt assumed to fill). Measure it with `capture.cjs` after the re-cut and record the result as the Showcase budget (5.14).
- Why: G-COMP-1, G-COMP-2, G-COMP-3, G-COMP-10, G-COMP-11, G-COMP-13, G-DATA-12; P-Header-1, P-Value-6, P-Alarm-5, P-Weather-3, P-Camera-5, P-Generator-3, P-AirPurifier-1, P-ClimateThermostat-1, P-Clock-2, P-WeeklyDigest-1.
- Files: `src/edit/sampleLayouts.ts`, `src/hass/MockHass.ts`, `src/components/tiles/WeeklyDigestTile.tsx`, `src/styles/components.css:3080-3089`.

Showcase band table (x in grid columns; "A over B" is an S + S stack in one 3-wide column, R17):

| Section | Band | Panes left to right (class, x) |
|---|---|---|
| House status | h8 | Water Leak S over Sump High S, x0; Entry points (StatusList) M, x3; Smoke (Alarm) S over Garage door (Button) S, x6; Bedroom blinds M, x9 |
| House status | h12 | Front Porch Camera XL, x0; Backyard Camera XL, x6 (matched 6/6 pair, R19) |
| Environment | h8 | Weather L, x0; Presence M, x6 (3 people measure 91px against S capacity 86); Notifications M, x9 |
| Environment | h8 | SunMoon M, x0; Wind M, x3; Outdoor Temp S over Humidity S, x6; 24h outdoor-temp Plot M (new), x9 |
| Household | h8 | Calendar M, x0; Laundry M, x3; Vehicle S over Clock S, x6; Mailbox S over Trash S, x9 |
| Comfort | h8 | HVACSchedule L, x0 (the band's hero goes at x0, R19); Thermostat M, x6; AirPurifier M, x9 |
| Energy | h12 | EnergyFlow XL, x0; Sankey XL, x6 (matched pair) |
| Energy | h8 | Fuel oil Tank M, x0; Propane Tank M, x3; Boiler Gauge M, x6; UPS Donut M, x9 |
| Homestead | h8 | WeeklyDigest L (excerpt), x0; Irrigation M (4 zones), x6; Beehive S over Generator S, x9 |
| Systems | h8 | Network M, x0; SpeedTest M, x3; NAS M, x6; Homelab M, x9 |

Rows: 7 headers x 2 + bands (8 + 12 + 8 + 8 + 8 + 8 + 12 + 8 + 8 + 8) = 14 + 88 = 102. Every class above fits its measured content at 1368 (5.2 fit table); no band has a hole, and no band uses thirds (R22).

**As built (S0, measured 2026-12-24).** "Fits at 1368" did not hold at narrower widths, so three things landed with the re-cut:
- The Thermostat at M only holds its three chip rows from 299px wide. Below that the Mode row wraps and Preset, then Fan, were pushed out of the pane (40px over at a 1152 or 992 grid, 106px at 175px). The tile now shows whole button groups only, in the order Mode, Fan, Preset, and drops the rest out of view (`.thermo-tile__modes` in `components.css`); the detail modal always has all three. Measured: three groups at 1368 and 1220 grids (pane 336 and 299px), Mode and Fan at 1152 and 992 (282 and 242px), Mode alone on a 175px phone half.
- md moved to 900 (the first part of C4), because at 8 columns a 768 tablet rendered quarter panes at 178px and Calendar, Laundry, Thermostat and NAS were cut. With 6 columns the three templates have no overflow at 768.
- List panes drop rows that do not fit instead of cutting one in half (C3).

Clip audit after S0 (`.tile__body` scroll size against client size, every pane of the three templates): no overflow at viewports 1440, 1250, 1184, 1024, 900 and 768. At 390 these still overflow sideways until the C4 `phone` hint makes them full width: Laundry 17px (Showcase), NAS 14px (all three), Tank 6px (Showcase, Homestead). At 390 the Calendar shows 3 of its 4 events and the Thermostat shows Mode only; both are whole rows, not cuts.

Measured empty-band share at 1440 (`capture.cjs`, formula of 2.3, panes only): Showcase 22.4%, Smart Home Starter 35.4%, Homestead Ops 26.8% (before the re-cut: 37.1%, 46.0%, 38.3%). These are the starting budgets for 5.14.

**C2. Re-cut Smart Home Starter and Homestead Ops.** Effort S to M.
- What: same grammar; no rewrite was verified, so do it after C1 with the template pass (5.14). Known issues: Starter stacks two AlarmTiles at 3x5 and 3x6, gives Weather 5x11 (its content fits M) and Presence 4x11 (99px gap under the header); Homestead stretches Generator to 3x10 beside the tanks (use M with the tank look), stacks Trash and Mailbox with mixed alignment, places a Heatmap that duplicates HistoryBars for the same entity (keep one, 7.3), puts WeeklyDigest at 5x11, and leaves a 2-column hole at 768 and 1024; both use status-colored headers.
- Why: G-COMP-2, G-COMP-3, G-COMP-6; P-Alarm-5, P-PresenceList-1, P-Generator-3, P-TrashSchedule-6, P-Mailbox-1, P-Header-1.
- Files: `src/edit/sampleLayouts.ts`.

**C3. Anchor legacy bodies and top-align lists.** Effort S.
- What: `.tile__body` uses auto-margin centering (first child `margin-top: auto`, last child `margin-bottom: auto`, `justify-content: flex-start`) so overflow is cut at the bottom only and never hides the hero; list panes top-align with whole rows. Not plain start alignment (that merges two bands into one 280px band under ValueTile at 6x12).
- Why: G-COMP-1, G-DATA-5; P-Calendar-2, P-TodoList-2, P-Homelab-1, P-Weather-1, P-ClimateThermostat-2, P-Laundry-2, P-Curtain-2, P-Blinds-1 (partly); P-WeatherRadar-1 and P-Heatmap-1 (partly; aspect-ratio removal in C17: C3 only moves their clip from the top to the bottom, because the overflow comes from `aspect-ratio` on the radar frame, `components.css:5161`, and the square heatmap cells, `:2347`; deleting the heatmap rule alone would collapse the cells until C17 gives the grid row definitions).
- Files: `src/styles/components.css:266-276` plus the list tile classes.
- As built: whole rows are done in CSS for AreaList, StatusList, PresenceList, Calendar, TodoList, Irrigation and Homelab. The list may shrink to the body and wraps its rows like a multi-column list whose second column is out of view, so a row either shows completely or not at all (checked in Chromium and WebKit). Not covered: "+N more" (needs the ListSlot row count, C17) and NotificationFeed, which still scrolls inside its own 200px cap until it moves to the ListSlot. The Thermostat uses the same trick for its button groups.

**C4. Breakpoints: md at 900, fillRows, XL to h8 at xs.** Effort S.
- Status: the md threshold landed with S0 (C1 and C2 clip at 768 without it; see "As built" under the C1 band table). Still open: `fillRows`, XL to h8 at xs, and the `phone` hint. The `phone` hint is what clears the remaining 390 overflows (Laundry, NAS, Tank, and MediaPlayer at its M default, which overflows 40px sideways at 175px). Reflow also splits S + S stacks on narrow layouts because it orders by row, then column (Showcase House status at 6 and 4 columns: Water Leak, Entry points, Smoke, Blinds, then Sump High and Garage door); keep a stack together when this step touches `reflow()`.
- What: raise the md threshold from 720 to 900 so a 768 portrait tablet uses sm (6 columns); a `fillRows` post-pass after reflow so uneven pairs leave no holes; XL panes drop to h8 at xs; registry `phone: 'half' | 'full'` per the 7.10 phone column.
- Why: G-COMP-5, G-COMP-6, G-DEV-6; P-Tank-2, P-NAS-2, P-Appliance-6, P-TrashSchedule-3, P-NotificationFeed-5.
- Files: `src/layout/grid.ts`, `src/layout/DashboardGrid.tsx`, `src/edit/tileRegistry.tsx`.

**C5. Registry defaults and stale size comments.** Effort S.
- What: every type's default becomes the "interim default" column of the registry spec table (7.10), not the final default. The cases that differ: SpeedTest, NAS and AirPurifier M; LightFan M until C9 deletes the legacy CSS (154px today, `sheets/LightFanTile.png` overflows at 3x5), then S; Vehicle S until C17 and Beehive S until C16 (their M plans need the control row and the trend); HistoryBars S until it grows (C17); WeatherRadar M until C17 removes the frame aspect-ratio; PresenceList M for 3 or more people; WeeklyDigest excluded until its excerpt ships (C1). The final defaults replace the interim ones as C9, C16, C17 and C19 land. Shipping C9 before C5 would remove the LightFan exception (27 types have no `defaultRowSpan` today and land at h7); fix the stale comments (`sampleLayouts.ts:458-460, 468-469`; the margin-less row math in `src/edit/types.ts:85-89`).
- Why: G-COMP-2, G-EDIT-1, G-DEV-6; P-AreaList-1, P-Vehicle-1, P-Bar-5, P-WindCompass-7, P-HVACSchedule-7, P-NAS-10, P-StatusList-1, P-MultiMetric-3.
- Files: `src/edit/tileRegistry.tsx`, `src/edit/types.ts`, `src/edit/sampleLayouts.ts`.

**C6. One offline classifier and a demo label.** Effort M.
- What: every pane routes its entities through the display-state classifier (`src/hass/entityDisplayState.ts`, extended): unavailable, unknown and not-found become stale or missing before any on/off or threshold mapping, never ok or alarm; demo values are labeled on a live install.
- Why: G-DATA-1, G-DATA-2; P-Alarm-1, P-Donut-2, P-Setpoint-2, P-Slider-5, P-Toggle-5, P-Button-5, P-Curtain-3, P-Blinds-2, P-Network-6, P-NAS-5, P-UDM-5, P-Beehive-4, P-Homelab-5, P-ServerStats-8, P-WindCompass-3, P-SceneButton-6, P-LightFan-3.
- Files: `src/hass/entityDisplayState.ts`, about 30 tile files.

**C7. Status remaps: activity is `active`, not alarm or warn.** Effort M.
- What: rename `info` to `active` and use it for running, recording, heating, playing, driving, home; paused and expired become idle; pickup day warn at most; `ok` only when a rule was evaluated; no thresholds means idle (R7).
- Why: G-TYPE-2, G-TYPE-3, G-COMP-13; P-Value-3, P-Gauge-3, P-Camera-2, P-Generator-4, P-TrashSchedule-5, P-Countdown-2, P-Setpoint-7, P-MediaPlayer-7, P-Vacuum-3, P-Timer-4, P-SceneButton-3, P-Beehive-5, P-AirPurifier-5, P-HVACSchedule-5, P-Person-6, P-LightFan-2 (on-state slabs move from warn to active; `components.css:2952-2966`).
- Files: `src/types.ts` (TileStatus), `src/styles/components.css:149-177`, tile files.

**C8. Demo data: relative timestamps and MockHass fixes.** Effort S to M.
- What: `rel()`/`relDate()` relative to page load for countdown, timer, speedtest, calendar, notifications, trash, generator, mailbox and forecast; staggered `last_changed`; sun state and HVAC hour from the local clock; mean-reverting `fakeHistory`; todo state matches the open items; add `fan_speed_list`, `percentage_step`, media `volume_level`/`source`/`media_position_updated_at`.
- Why: G-DATA-3, G-DATA-12; P-Countdown-1, P-Timer-6, P-SpeedTest-2, P-Calendar-3, P-NotificationFeed-4, P-Sparkline-3, P-Plot-3, P-TodoList-6.
- Files: `src/hass/MockHass.ts`.

**C9. Small correctness fixes.** Effort M (many one-line items).
- What: BaseTile key handling ignores events from inner controls; units rendered verbatim (remove `text-transform` on unit classes); Weather units (PSI, mph, mi) from the entity; `stateText()` quick fix for weather conditions and climate modes; ClockTile fallback order and comment; delete dead CSS (LightFan legacy block `components.css:4513-4632`, hand-rolled plot CSS `1215-1295` including `.plot-tile__axis-label`); StatusList label bug; local parsing of date-only strings (Trash, Calendar, Countdown); Sparkline dash animation; Appliance remaining-time guard; Vehicle entity-before-attribute and Start target; ColorPicker swatch and saturation. Chart correctness: Sankey ribbons as src_i x con_j / total at both ends on one shared scale, with an Unmetered node for the remainder; the sun placed on its arc by time fraction; Heatmap color range from the data min to max, unit in the legend; Wind bearing as a rim marker instead of the wedge; Generator "Fuel" label.
- Why: G-DEV-3, G-TYPE-11, G-DATA-9, G-DATA-11; P-LightFan-1, P-Plot-9, P-StatusList-5, P-TrashSchedule-1, P-Calendar-7, P-Sparkline-1, P-Weather-5, P-Value-4, P-Network-5, P-ClimateThermostat-4, P-Vehicle-4, P-Vehicle-8, P-Vehicle-10, P-Appliance-7, P-ColorPicker-1, P-ColorPicker-2, P-Sankey-1, P-Sankey-2, P-SunMoon-1, P-Heatmap-2, P-WindCompass-2, P-Generator-2.
- Files: `src/components/tiles/BaseTile.tsx`, `src/styles/components.css`, the named tiles, `src/components/tiles/SankeyTile.tsx:18-21, 91-95`, `SunMoonTile.tsx:46-49, 59`, `HeatmapTile.tsx:42, 52-53`, `WindCompassTile.tsx:45-53`, `GeneratorTile.tsx:49-57`.

**C10. Icons.** Effort S.
- What: add mdiCar/mdiCarElectric, mdiWashingMachine, mdiTumbleDryer, mdiDishwasher, mdiHomeLightningBolt, mdiGrid, mdiSpeedometer, mdiSprinklerVariant and the mdiMoon phases to the curated library first (a direct default swap resolves to no icon), then change defaults; replace emoji and Unicode glyphs (moon, locks, timer, checkboxes, status dots).
- Why: G-TYPE-10; P-Vehicle-2, P-Vehicle-5, P-SunMoon-3, P-Timer-3, P-TodoList-4, P-StatusList-6, P-Laundry-4, P-Appliance-5, P-EnergyFlow-8, P-Heatmap-4, P-NAS-9, P-Homelab-8, P-Irrigation-8, P-Curtain-7, P-Status-6.
- Files: `src/edit/iconLookup.ts`, `src/edit/tileRegistry.tsx`, the named tiles.

**C11. Touch targets.** Effort M.
- What: `--touch-min` (32px fine, 44px coarse), hover rules inside `(hover: hover)`, and the small controls rebuilt on it (setpoint and thermostat steppers, slider thumb, toggle switch, mode chips, vehicle buttons, irrigation rows, area toggles, timer buttons, todo rows); a details button for multi-control panes instead of whole-pane clicks.
- Why: G-DEV-2; P-Setpoint-4, P-Slider-3, P-Toggle-7, P-Button-3, P-ClimateThermostat-3, P-Vehicle-7, P-Irrigation-3, P-AreaList-6, P-Timer-2, P-TodoList-5, P-Vacuum-5.
- Files: `src/styles/tokens.css`, `src/styles/components.css`, `src/components/tiles/BaseTile.tsx` (the 44px details button, R13), the named tiles.

**C12. HA menu button and narrow mode.** Effort S. Why: G-DEV-4. Files: `src/components/Shell.tsx`, `src/main.tsx` (RealmPanel class at :61; add a `narrow` setter beside the hass setter at :71).

**C13. Split the faint token (text vs stroke) and give stale a second cue.** Effort S. What: `--text-faint` #808ca4 for text, `--stroke-faint` #6b7791 for chart strokes and borders (unchanged look); stale pills get a 1px #64748b border or a clock glyph so they differ from idle. Why: G-TYPE-6; P-MultiMetric-4. Files: `src/styles/tokens.css`, `src/styles/components.css`.

**C14. Reduced motion.** Effort S. What: one `prefers-reduced-motion` block that stops the alarm pulse, REC dot, equalizer, radar sweep, flow dashes, vacuum and laundry spins (static equivalents kept). Why: G-TYPE-14; P-Alarm-6, P-MediaPlayer-8, P-WeatherRadar-7, P-Camera-2. Files: `src/styles/components.css`.

### 8.2 PR4: editor and entity model

**C15. Size foundation and fill harness (S1).** Effort M.
- What: the `.pane` wrapper with `container: pane / size`; `paneSize.ts`, PaneContext and `data-pane`, `data-pane-h`, `data-pane-w` attributes from measured px; BaseTile slot props (backward compatible); ROW_HEIGHT and GRID_MARGIN into `grid.ts`; the dev-only `#/__panes` harness, Playwright fill spec and budgets; move the three capture scripts into the repo; add the 5.6 token names (`--hero-short`, `--hero-regular`, `--hero-tall`, `--fs-hero-min`, `--fs-hero-max`, `--fs-micro`, `--unit-gap`, `--canvas-scale` at 1) to `tokens.css` with Direction A values as interim; no literal migration (that stays C24). C25 then changes values only.
- Why: G-COMP-7, G-COMP-1; RC3; the base for every "Content by size" plan in section 7.
- Files: `src/layout/paneSize.ts` (new), `src/layout/PaneContext.ts` (new), `src/layout/DashboardGrid.tsx`, `src/layout/grid.ts`, `src/components/tiles/BaseTile.tsx`, `src/styles/tokens.css`, `src/styles/components.css`, `tests/pane-fill.spec.ts`.

**C16. History plumbing (S3).** Effort M to L.
- What: 5.13: pure cache reads, one raw `(t, v)` series per entity resampled into time buckets, append on state change instead of clearing, shared in-flight promises, a window parameter, `useStateHistory` for on/off and zone timelines, websocket history; check the `main.tsx:95` callApi parameters (live history may be empty today).
- Why: G-DATA-6, G-COMP-4; P-Plot-1, P-Plot-2, P-HistoryBars-2, P-Value-8, P-MultiMetric-5, plus every M, W/L or XL plan in section 7 that says "needs C16".
- Files: `src/main.tsx:36-54, 89-110`, `src/hass/HassStore.ts`, `src/hass/useHistory.ts`, `src/state/history.ts`.

**C17. Flex slots, tile migrations, caps and compact modes (S4).** Effort L.
- What: Hero, TrendSlot, ListSlot, AttrSlot (5.7); pane-scoped chart containers; remove the caps (tank, gauge, donut, sparkline, history bars, plot min-height, curtain, wind, timer, media art, square heatmap cells, radar aspect); compact modes for S and narrow panes; migrate the representative tiles (Value, Presence, Vehicle, AirPurifier, Tank, Weather), then the rest group by group per section 7, tightening budgets each time.
- Why: G-COMP-1, G-COMP-4, G-COMP-7, G-COMP-8, G-COMP-9, G-TYPE-1, G-DATA-11, G-DATA-13. Fill, overflow and alignment: P-Value-1, P-Tank-1, P-Gauge-1, P-Donut-1, P-Bar-1, P-HistoryBars-1, P-Heatmap-1 (cells get row definitions when the square aspect goes), P-WeatherRadar-1 (frame aspect-ratio removed), P-Weather-2, P-Network-1, P-AirPurifier-1, P-Appliance-1, P-Irrigation-1, P-Beehive-1, P-Status-2, P-Toggle-1, P-Button-2, P-SceneButton-2, P-Person-2, P-Setpoint-1, P-Slider-1, P-Curtain-1, P-Vacuum-1, P-MediaPlayer-1, P-Sparkline-2, P-WindCompass-1, P-WeatherRadar-2, P-Timer-1, P-Camera-1, P-AreaList-2, P-MultiMetric-1, P-Network-2, P-ServerStats-1, P-NAS-1, P-SpeedTest-1, P-Starlink-1, P-UDM-1, P-EnergyFlow-1, P-Sankey-3, P-Appliance-2, P-Laundry-1, P-SunMoon-2. Hierarchy and content delivered through Hero and slots: P-Button-1, P-Setpoint-3, P-Slider-2, P-Vacuum-2, P-AirPurifier-2, P-Appliance-3. Hero sizes are interim (Direction A) values until D12 (C25).
- Files: `src/components/pane/` (new), `src/components/tiles/*`, `src/styles/components.css`.

**C18. Supported sizes, snapping, Inspector and Tidy (S2).** Effort M.
- What: `PaneSizeSpec` (`sizes`, `default`, `grows`, `phone`, plus `looks` and `sizesWhen`, 5.8) for all 60 types, filled from the registry spec table (7.10); class-pair snapping in the editor (5.9); Inspector class buttons with plain size words; keyboard steps; Tidy sizes that keep sections aligned; HeaderTile locked to HEADER.
- Why: G-EDIT-1, G-EDIT-5, G-COMP-3; P-Header-4.
- Files: `src/edit/tileRegistry.tsx`, `src/layout/snap.ts` (new), `src/edit/Inspector.tsx`, `src/edit/sizeFit.ts` (new), `src/edit/EditModeBanner.tsx`.

**C19. Look merge with primary placement.** Effort L.
- What: the merge families (Measurement, History, State, Action, Light, Cover, Climate, Connection, Host, Group, Countdown, Energy, Appliance, equipment; type-to-family map in the 7.10 look family column), each a look of one pane, each look carrying its own `PaneSizeSpec` (5.8); the look switcher picks the renderer and the primary placement (top, side, visual).
- Why: G-EDIT-6; the "Merge" lines in section 7 (for example P-Sankey-7, P-Irrigation-6, P-SpeedTest-9, P-Generator-6).
- Files: `src/edit/tileRegistry.tsx`, `src/components/tiles/*`.

**C20. Format modules, MissingState and HassLike.** Effort M.
- What: `src/format/value.ts` (one decimals resolver), `time.ts` (locale-aware, relative ages, `parseHaDate`), `stateText.ts` (device_class words); MissingState with its 7 kinds; HassLike extended with optional `locale`, `entities`, `formatEntityState`, `callWS`.
- Why: G-DATA-4, G-DATA-7, G-DATA-8, G-DATA-9, G-TYPE-11; P-Value-7, P-Alarm-7, P-Status-1, P-ServerStats-6, P-SpeedTest-4, P-Clock-5, P-SunMoon-7, P-Mailbox-2, P-Generator-5, P-PresenceList-3, P-Person-4, P-Weather-6, P-ClimateThermostat-6, P-Appliance-9, P-Starlink-6, P-HistoryBars-5.
- Files: `src/format/*` (new), `src/main.tsx:36-40`, `src/types.ts`.

**C21. Live data sources.** Effort L.
- What: weather forecast subscription; calendar REST events; todo items over websocket; notifications from the logbook or `persistent_notification`; numeric entity slots for the Connection presets; device slots for appliances and laundry; a schedule adapter for HVACSchedule; `hass.config` for radar presets; `hass.areas`/`hass.devices` for the device drop.
- Why: G-DATA-4; P-Weather-4, P-Calendar-1, P-TodoList-1, P-NotificationFeed-1, P-Network-8, P-SpeedTest-7, P-Appliance-4, P-Laundry-6, P-HVACSchedule-1, P-WeatherRadar-4.
- Files: `src/hass/HassStore.ts`, `src/main.tsx`, `src/hass/MockHass.ts`, the named tiles.

**C22. Edit chrome, list mode and per-device overrides.** Effort M.
- What: selection chrome off the header; no type names, mdi ids or px in copy; edit outlines for headers; list-mode editing below about 900px of canvas; inspector as an overlay sheet on tablets; per-pane, per-device visibility and size overrides replacing the dead per-breakpoint layouts.
- Why: G-EDIT-2, G-EDIT-3, G-EDIT-4; P-Header-5.
- Files: `src/edit/EditableTile.tsx`, `src/edit/Inspector.tsx`, `src/edit/EditModeBanner.tsx`, `src/layout/DashboardGrid.tsx`, `src/state/dashboardStore.ts`.

**C23. Shared list modal.** Effort M. What: "+N more" and pane clicks on list and text panes open one shared list or detail modal (agenda, full digest, people, metrics). Why: G-DATA-5; P-Calendar-8, P-WeeklyDigest-6, P-PresenceList-7, P-MultiMetric-6, P-AreaList-9, P-Appliance-8. Files: new modal component, `src/components/EntityDetailModal.tsx`.

### 8.3 PR5: restyle (direction-dependent)

**C24. Tokens, mechanical migration, stylelint, natural case.** Effort L.
- What: replace 155 literal font-sizes and 141 letter-spacings with tokens; `--series-*` (with `--series-up` per D10), `--mode-*`, `--edit` and `--fill-normal` (D2) tokens; a stylelint rule against literals outside `tokens.css`; author and store natural case, uppercase only through CSS in Direction A, migrating saved labels that exactly equal a shipped default.
- Why: G-TYPE-4, G-TYPE-5, G-TYPE-13, G-DATA-10, G-TYPE-2; P-Countdown-4, P-AreaList-7, P-ClimateThermostat-7, P-Plot-6, P-Heatmap-7, P-SceneButton-8, P-LightFan-7, P-ServerStats-9, P-UDM-4, P-Header-7, P-Irrigation-9, P-Network-4, P-SpeedTest-5, P-ServerStats-4.
- Files: `src/styles/tokens.css`, `src/styles/components.css`, `src/edit/sampleLayouts.ts`, tiles with `toUpperCase()`.

**C25. Hero and type scale, mono weight, chart text.** Effort M.
- What: hero step values (5.6), mono at a real weight, chart labels as HTML at `--fs-micro` or above, prose voice for list and text panes.
- Why: G-TYPE-1, G-TYPE-7, G-TYPE-8, G-TYPE-12; P-Value-2, P-Bar-3, P-Alarm-3, P-Slider-4, P-NAS-3, P-Mailbox-5, P-Beehive-2, P-Vehicle-3, P-Gauge-2, P-EnergyFlow-2, P-WindCompass-6, P-Generator-7, P-WeeklyDigest-2, P-Weather-7, P-NAS-7.
- Files: `src/styles/tokens.css`, `src/styles/components.css`, `src/main.tsx:28` (font request).

**C26. Pill and meta, neutral headers, rollups, gray when normal.** Effort M.
- What: one pill for attention (R8), counts and ages to the meta slot, the body never repeats the pill; header rollup pills (R21); `accent` stops accepting status names; gray-when-normal only if D1 says so.
- Why: G-TYPE-9, G-TYPE-3, G-COMP-11; P-Tank-6, P-Alarm-2, P-Person-1, P-Countdown-3, P-SceneButton-1, P-Slider-6, P-LightFan-5, P-Heatmap-5, P-AirPurifier-4, P-StatusList-2, P-PresenceList-6, P-NotificationFeed-3, P-ServerStats-2, P-Homelab-3, P-Irrigation-2, P-TrashSchedule-2, P-Generator-1, P-Header-3.
- Files: `src/components/tiles/BaseTile.tsx`, `src/components/tiles/HeaderTile.tsx`, the named tiles.

**C27. Merge the nav into the top bar (D6).** Effort M. Why: G-COMP-12 (saves about 56px above the first pane). Files: `src/components/Shell.tsx`, `src/edit/TabBar.tsx`, `src/styles/components.css:3303-3311`.

**C28. Desktop canvas scale (D7).** Effort M. What: `--canvas-scale` on the host from `canvasScale.ts`; scale only above a 1680 viewport, clamped to 1.33, with the max-width becoming 1400px x scale; top bar aligned to the content column; ship with C24. Why: G-DEV-1 (desktop part); P-Clock-1. Files: `src/layout/canvasScale.ts` (new), `src/styles/components.css:72`, `src/styles/tokens.css`.

**C29. Direction pass (D12).** Effort L. What: token values for the chosen direction (replacing the interim Direction A values from C15) and the pane variants on the section 7 "Direction:" lines that are not "neutral": EnergyFlow node style, ClimateThermostat XL hero, Appliance and Laundry art, the hero face (Value, Status, Alarm, Toggle, Countdown, Clock, Trash; re-measure the 0.6 fit factor under B), list row height (+8px under B), LightFan button labels, Irrigation W rows or cards, Vehicle lock buttons, ServerStats W/L meters, label case. Why: D12 and the section 7 Direction lines. Files: `src/styles/tokens.css`, `src/styles/components.css`, the named tiles.

### 8.4 Later

**C30. Device profiles: wall, TV, phone.** Effort L. What: wall (forced; scale rule per 5.11: 1.15 only while containerW / 1.15 >= 1024, wall role tokens always; kiosk chrome; one-screen tabs), tv (forced; innerWidth / 1024, or / 1200 at about 2m; 12 columns; fit-to-screen), phone (inferred under 600px: collapsible sections remembered per device, one-row top bar with a 44px HA menu button; heights stay on the grammar, XL to h8 is already in C4). Why: G-DEV-1, G-DEV-6, G-DEV-7. Files: `src/layout/canvasScale.ts`, `src/components/Shell.tsx`, `src/state/dashboardStore.ts`.

**C31. Band reflow with `minPx`, then an lg 960 guard.** Effort M. Why: G-COMP-6, G-DEV-5 (a 1024 tablet or a laptop with the HA sidebar drops to 8 columns). Files: `src/layout/grid.ts`, `src/edit/tileRegistry.tsx`.

**C32. Long-range statistics.** Effort L. What: `recorder/statistics_during_period` for 7 to 30 day content (Beehive weight gain, Tank days-to-low, HistoryBars and Heatmap dates, SpeedTest 7-day chart, Plot 7d window). Why: G-COMP-4; P-Beehive-3 and the XL plans of Tank, HistoryBars, Heatmap, SpeedTest and Plot. Files: `src/hass/HassStore.ts`, `src/main.tsx`.

**C33. Welcome tab (D11).** Effort S to M. What: real cards with one working button each, truthful copy, dismissible. Why: G-DATA-14; P-Header-6. Files: `src/edit/sampleLayouts.ts:72-134`.

**C34. Systems as an h4 strip.** Effort S. What: once SpeedTest, NAS and Homelab have compact modes (C17), Showcase Systems becomes one h4 band of S panes. Why: G-COMP-10. Files: `src/edit/sampleLayouts.ts`.

---

## 9. Owner decisions

Each item states the editor's recommendation; nothing here is decided.

**D1. Gray when normal (ISA-101 style).**
Recommendation: yes, but preview on Showcase first (C7 ships the semantics either way; C26 applies the look).
- Pros: alarms become the only color on a calm page (G-COMP-13 counts 10 green bars competing with two alarms); fits Realm's SCADA heritage and the owner's BAS practice; works for both directions.
- Cons: removes about 10 green bars the owner may like; a quiet page can read as "dead" to family members; needs a clear stale cue so gray-normal and gray-stale differ (G-TYPE-6).

**D2. Healthy fill color: green or accent cyan.**
Recommendation: one `--fill-normal` token for utilization bars, rings and tank liquid, aliased to the accent cyan (#22d3ee) so the look barely changes; green only for evaluated-ok text.
- Pros: one healthy color across Systems (today sky blue in ServerStats, green in Homelab and NAS); green stops implying "checked and fine" on a plain level; keeps the colors the owner likes (network review's advice).
- Cons: cyan is also the interactive accent, and one review flagged cyan on non-interactive data (calendar times); a separate token name lets the two drift apart later if that matters. Tank liquid blue (P-Tank-7) loses its liquid cue.

**D3. Cell height: 4 rows (104px S) or 5 rows (132px S).**
Recommendation: 4.
- Pros of 4: 26 measured types already fit S (86px capacity, 5.2); denser pages; matches today's rowHeight math; S + S = M stacks exactly.
- Cons of 4: compact modes are required for six types (SpeedTest, NAS, AirPurifier, ColorPicker, MediaPlayer, NotificationFeed); less air for Direction B.
- Pros of 5: those six fit S without compact modes; roomier for B. Cons: single values get emptier again (the complaint); M becomes 272px, so more types need flex content. Switching is one constant (`CELL_H`).

**D4. Attention-first section order.**
Recommendation: yes: House Status first on Showcase and every template (R20).
- Pros: active alarms move from y 786 (below the fold of a 900px laptop) to y 169 to 385.
- Cons: the page opens on "problems" rather than the friendlier Environment band; on a calm day the first section is all quiet panes (mitigated by D1 and rollup pills).

**D5. Thirds (4|4|4, 4|8).**
Recommendation: quarters only in templates; allow thirds in the editor as desktop-only with a warning (R22).
- Pros: no reflow holes at md (G-COMP-6); page-wide gutters at 3, 6 and 9 (R19).
- Cons: some content (three equal comfort panes) looks more natural in thirds; owners who use thirds must maintain a hand-made md layout.

**D6. Merge the nav into the top bar.**
Recommendation: yes (C27).
- Pros: saves about 56px before the first pane (169px today); moves the Components catalog out of primary nav; alarm chips stay visible.
- Cons: the phone bar is already full, so tabs need a scroller or dropdown there; a larger Shell change than any quick win.

**D7. Desktop scale bound, and wall/TV as forced profiles.**
Recommendation: 1.33 upper bound for desktop, applied only above a 1680 viewport; wall and TV as explicit per-device profiles, never auto-detected.
- Pros: a 2560 desk monitor at arm's length gets modestly larger panes without double-size type; width cannot tell a 1080p TV from a 1920 laptop, and auto-wall would misfire on a landscape phone.
- Cons: a 2x bound fills large monitors more completely; per-device profiles are a setting someone must set on each screen.

**D8. Confirm before starting an irrigation zone and before vehicle unlock.**
Recommendation: yes for vehicle unlock (a confirm sheet, as Start already has); for irrigation, a press-and-hold or confirm on touch profiles only, never for stop.
- Pros: both are remote-physical actions; Irrigation rows are 23px text a brushed tablet can trigger (P-Irrigation-3); garage Open and vehicle Start already confirm, so Unlock is the odd one out.
- Cons: an extra step for frequent actions; hold gestures are less discoverable.

**D9. Air purifier airflow glow.**
Recommendation: move it off the text (pane-wide, behind the hero) and stop it under reduced motion; remove it if it still reads as a smudge.
- Pros: keeps a bit of life the owner may like. Cons: decoration on an always-on display; one more animation to maintain. (The skeptic pass found the defect is placement, not the glow itself.)

**D10. Move `--series-up` off amber.**
Recommendation: yes, to #a78bfa (violet).
- Pros: amber means warn everywhere else; healthy upload arrows and upload series stop looking like warnings (P-Network-4, P-SpeedTest-5).
- Cons: changes a color in charts the owner likes; violet is new to the palette.

**D11. Welcome tab: permanent or dismissible.**
Recommendation: dismissible ("Hide welcome") with real cards (C33).
- Pros: first-run guidance without a permanent tab of fake cards; truthful copy.
- Cons: hidden help is harder to find again (needs a way back, for example in the edit menu).

**D12. Direction A or B.**
Direction A keeps the SCADA identity (Share Tech Mono values, uppercase condensed labels, boxed energy nodes, dense rows, heroes 30/36/44px). Direction B moves to sans heroes (Barlow 600, about 40/48/64px), sentence case, round icon nodes like HA's energy card, an arc dial for the thermostat.
Recommendation: decide after C17 lands, on real panes; lean A for desktop and B-sized heroes on the wall profile. C1 to C23 are direction-neutral in mechanism; C17's hero sizes are interim values until D12 (C15 seeds the tokens with Direction A values, C25 and C29 change values only), so nothing waits on this. Pane-level differences are on the section 7 "Direction:" lines.
- Pros of A: matches the owner's BAS background and the ISA-101 rules above; smaller restyle; denser panes fill better at S.
- Cons of A: uppercase mono reads as "control room" to family users; smaller heroes at a distance.
- Pros of B: friendlier and more glanceable on wall and TV; closer to HA's own look. Cons: larger restyle (fonts, weights, label case migration); taller rows (+8px) reduce what fits per class.

---

## 10. Appendix: refuted claims

Claims from the reviews that the verification passes rejected or corrected. Kept so later sessions do not reintroduce them. Grouped by source; one line each.

### 10.1 Page composition and sizing
- "44% of Showcase is empty": area-weighted bands, not area; corrected to 37.3% (Starter 46.4%, Homestead 38.4%).
- "The edit canvas truncates the Weather pill to PARTL": the pane is wide enough; the edit buttons cover the pill.
- "WIKI says tiles scale up cleanly at 2560": it is an unchecked QA item, not a claim; the check currently fails.
- "Make phone reflow class-based": `scaleWidth` already sends w3 to half and w6 to full at xs; only the XL height drop is new.
- "Tank, Gauge and Donut stop at a width bound": they stop at CSS caps (200/200/160px).
- "Weather is L": its full 3-day content (198px) fits M.
- "About a dozen green borders, all four Systems panes": 10 green; Homelab has none.
- "Two sections hold one band": six of eight Showcase sections are single bands.
- "26 types lack defaultRowSpan": 27.
- "Rewrite keeps House Status above the fold, so reordering is optional": a 900px laptop browser has about 790px of viewport; Sump High falls below it.
- "Rewrite Systems: SpeedTest S, Homelab L at x6, WeeklyDigest M": SpeedTest needs 89px vs 86; WeeklyDigest overflows at M; Homelab L at x6 breaks R19.
- "Value fits S and W": a wide value-only pane repeats the Clock 6x4 problem.
- "ClockTile container queries at components.css:1187-1213": the block starts at 1184 and uses cq units without `@container` rules.
- "AirPurifier is camera-adjacent": it is in the Comfort band.
- "Phone clipping comes from desktop heights": it comes from 175px widths; kept heights explain page length.

### 10.2 Type, color, status and icons
- "Each section name changes color across templates": each name keeps its color; the colors are arbitrary.
- "156 literal font-sizes": 155 (plus two clamp() values).
- "Seven ad hoc primary-number sizes": eight (Countdown's 18px too).
- "ClockTile is the pattern to generalize": it proves the mechanism, not the outcome (36px cap, emptyBottom 128).
- "An 18cqw width term fixes the phone '47.(' clip": the clip is the Tank SVG's `flex-shrink: 0`; a 28px floor would clip more.
- "Size containment on `.tile__body` is safe": only inside the grid; ComponentsDemo, the detail modal and EntityDetail collapse.
- "Hide the meta slot with `@container` on the body": the header is a sibling of the body; the container must be the pane.
- "Gauge value fixed while the arc scales": the arc is capped too; size the value from the dial.
- "Gauge tick about 6px at S, 13px at L": about 7.3px and 15.6px; the conclusion holds.
- "WeeklyDigest text is clipped mid-word": cut at a line boundary inside an unmarked scroll region.
- "'▶' renders as color emoji on mobile": not verified; downgraded to "may"; mdiPlay still right.
- "Swap defaults to mdiCar, mdiWashingMachine, mdiDishwasher": they are not in the curated library; add them first.
- "Add a `--state-active` alias for info": redundant; rename info to active; proposed mode-cool shares info's hue.
- "Set `--on-surface-faint` to #808ca4": also brightens chart strokes; split text and stroke tokens.
- "Stale pill text in muted": makes stale and idle identical; needs a second cue.
- "TV scale from a media query": width cannot tell a TV from a laptop; per-device setting.
- "Only max-width media queries; every status hue at least 6.5:1": one min-width query exists; info is 6.49; no change.

### 10.3 Devices
- "Garage Open and vehicle Start are unconfirmed": both already confirm; Unlock does not (D8).
- "20px chips with 2px gaps fail WCAG 2.5.8": single rows pass via the spacing exception; wrapped rows fail.
- "Lower lg to 960 for a 1024 kiosk tablet": w2 panes become 159px; only safe with a `minPx` guard (C31).
- "Primary values are half the TV size needed": only ValueTile's 17px is about half; Weather exceeds the floor.
- "TV labels at 22px meet legibility": about 11 arcmin at 3m; the target needs about 31px at 1920.
- "Wall heroes of 40/48px meet glance legibility": about 10.8 and 12.9 arcmin at 1.5m; 16 arcmin needs about 60px.
- "One scale variable drives every profile": roles need different multipliers; scale plus role overrides.
- "Auto-select wall from coarse pointer and 600px+": a landscape phone or handheld iPad would get kiosk chrome; force per device.
- "Sub-10px text in nine places": six are SVG text that renders about 14px at 680px; `.plot-tile__axis-label` is dead CSS.
- "Only ClockTile responds to its size": Plot resizes via ResizeObserver; SVGs scale geometry; only Clock sizes type.
- "The Energy header is cut at the 1080 fold": the header is visible; the panes below it are cut.
- "Pages get 33% longer on tablets": true for two templates; Homestead grows 8%.

### 10.4 Implementation spec
- "Start-aligning legacy bodies turns two bands into at most one smaller band": it makes one 280px band under ValueTile at 6x12 (hence auto margins, C3).
- "Resizing moves in detents live": RGL draws the raw pointer size; only the placeholder snaps.
- "W_STEPS [2, 3, 4, 6, 8, 12] are required": any width composes; the grammar decides widths instead.
- "Weather min 3x6 with a 6x4 strip": a single min cannot express that.
- "3x5 and 4x6 are strips": only on the 1368 grid; with the HA sidebar they are stacked (hence class-based strips, 5.3).
- "Make each chart wrapper a size container": unscoped, it collapses /components; scope it inside `@container pane`.
- "The air purifier radial is a smudge; drop it": the defect is placement; dropping it is D9.
- "Unknown whether RGL renders live px during resize": resolved: it does.
- "The live weather forecast is likely empty": firmed up: removed in HA 2024.3 (verify the owner's version).

### 10.5 Content, copy and demo data
- "Blinds slats only fill the top band": the graphic is already correct (60% open covers the top 40%).
- "The moon is the only color glyph": the vehicle locks are emoji too.
- "Add Tile is the only title-cased heading": the inspector title and palette names are title case too.
- "Laundry shows Heavy Duty and Normal": Normal is the dishwasher's cycle.
- "Weather wind and the compass sit in the same row": different rows; Weather shows only 8 mph.
- "36 files render pill unavail": 34.
- "10 formatter call sites hardcode en-US": 13 call sites in 10 files.
- "useHistory used only by Plot, Sparkline and the modal": HistoryBars too.
- "Precision rules differ across the PR4 looks as listed": corrected per look; Tank hardcodes 1 decimal.
- "The edit banner has nine buttons": ten.
- "Offline-as-normal makes empty-state work moot": it is a prerequisite.
- "The generator fuel bar lacks a unit": it lacks a noun (Fuel).
- "Safety reads Detected/Clear, presence Occupied/Clear": HA reads Unsafe/Safe and Home/Away; binary_sensor lock is inverted.
- "Mailbox with an old delivery shows No new mail": contradicts non-zero counts; keep counts, drop the NEW pill.
- "Tablet rows 40px, phone 44px": wall tablets are touch devices; use read-only and tappable heights per class.
- "Decimals by the live value's magnitude": flips when crossing 100; memoize per entity.
- "Any value pane goes stale on old last_updated": since HA 2024.3 unchanged reports bump last_reported; staleness is opt-in.

### 10.6 Pane reviews

Format: refuted claim (what the verification found).

- Single values: no hero token exists (24px `--type-value-lg` does); phone panes keep full width (w3 goes half at xs); palette previews an expired countdown (the palette has no previews); 2x2 Toggle and Person forms (`.tile` min-height 64px forbids h2); Countdown 6x3 (body too short for a 44px button); Button 3x5 default (needs a hero under 28px); Value header lopsided next to Alarm/Button/Person (not in that row); Mailbox and Trash heroes 24 to 28px (22 and 32); Person W uses 160px (about 90px); GPS accuracy needs a second entity (it is on the person); title-case zone names (would corrupt custom zones); Value XL time axis from current data (needs C16); HeaderTile outranks every hero (only the 17px ones); Value W occupies 95px (about 50px).
- Controls: no control reaches 44px (LightFan slabs are 67px); Blinds and LightFan avoid bands (LightFan has one bottom band); container-type on `.tile__body` (collapses /components); height-only hero clamp (overflows narrow panes); size thresholds leaving 110 to 199px undefined (mid tier added); LightFan overflows at its default (real default 4x7 fits); LightFan slabs the loudest objects (the leak alarm competes); no fan pane exists (AirPurifier is one); remove Blinds min-height (must be 0, not removed); Blinds gutters 190px (170 to 180); Curtain default from Showcase (that pane is Blinds); vacuum fan_speed_list in the mock (it is not); media volume in the mock (it is not); color-temp range in the mock (it is not); Starter climate pick line and color (line 41, `--on-surface-variant`); stacked W mode segment (does not fit; 2x2).
- Charts: gauge ticks blue (muted); 5px gauge clearance (12 to 15px); six panes take thresholds (seven); HistoryBars and BarTile line numbers (files are shorter; corrected); add high-is-bad (already supported); tank fills 3x10 (capped at 175px); no pill on Bar in that row (Bar is not in that row); heatmap row counts (rows cut at the top too); Homestead heatmap bands 35px (25 and 28); unavailable Donut shows ALARM text (no text; red border and raw state); HistoryBars live without attributeKey (the default sets it; fallback on every real sensor); mdiGrid icon (not in the lookup until C10); tick sizes 5/12px (7/15px); Plot registry and fetch line numbers (corrected).
- Environment: Clock pinned top-left (vertically centered); nothing between 11px and 36px in Weather (14px stats exist); color pause glyph (ClearType fringes); compass clips at its default (fits at 3x7); radar "overflow by 23px" (emptyBottom, not overflow); gusts are modal-only (not read anywhere); camera full image only between 1.4:1 and 2.2:1 (replaced by a three-way fit rule); L threshold on the body would never show Weather's chart (thresholds on the pane).
- Lists: make the header accent neutral (already the default); header evidence lines (they were tile specs, and CLIMATE is a Starter header); Calendar fallback clips (fits with no slack); pills count rendered rows ("3 left" counts all open items); every phone row wraps (2 of 5); `container-type: size` on the body (collapses /components); Notification caps bind (they do not in any capture); MultiMetric `auto-fit` 4 across (wraps the 4th); "keep" 6x6 and 3x6 defaults (they have none); AreaList drops cells at 3 columns (all 4 fit at 336px); Todo 4x8 for 5 open rows (3 open); AreaList row 28px (32px).
- Network: all values 17px (Starlink 14, NAS 13, ServerStats 11, Homelab 10); largest number 17px everywhere (only Network and SpeedTest); Network modal plots "online" (blank chart); ServerStats alarm only an 11px number (the bar turns red too); ServerStats values smallest (ping and NAS stats are 11px too); NAS labels and values same weight (label heavier); Homelab missing shows a green bar (0% width, no green visible); "net-review" evidence file (not a file); NAS unit size (185x66); bar coordinates (sheet vs crop; 550px right); SpeedTest gap 550px (527px); 5 to 7 font styles per pane (4 to 7); ServerStats healthy is cyan (it is sky blue info); template comment lines (458-460); Homelab name weight (same weight, size differs).
- Energy and climate: GRID-to-CIRCUITS ribbon swells (it tapers; HOME ribbons swell); phone pane widths 374/183 (358/175); 14px PM off-scale (equals a token, hardcoded); self-supply 71% (60%); 1-2h, 6h and current-cycle trends available (24h only); only solar has a role color (grid matches too; battery is off-role); Laundry label hardcoded (the cell kind is); idle dryer fillW evidence (cells center content); Appliance 70px list (46 to 50px); thermostat rows use 40% at default (63% at 4x13); heating encoded four times (the HEAT button tracks mode); controls 18px at 4360 (20px; AirPurifier presets at 4475); only Thermostat and AirPurifier set status (Appliance too); XS 2x4 for phone (key on rendered px); HVAC cursor uses the alarm color (warn amber); thermostat S loses the target and humidity (mode row visible).
- Homestead: bodies 50 to 110px (30 to 60px); Mailbox and Trash side by side in both templates (stacked in Homestead); hive weight trend available now (24h only); tablet hole only at 768 (1024 landscape too); irrigation 3x(3 + zones) default (does not fit 40px rows); irrigation S fills acceptably (still centered); Beehive W right fifth empty (30%); brood thresholds a prop (unreachable from the dashboard); Generator stretched to match tanks (Homestead only); Vehicle icon and size line numbers (1400, 1396-1397); battery the smallest text (buttons are 10px); Mailbox merges cleanly into MultiMetric (needs attribute slots); headers 12x3 with subtitle (fits 12x2); header summary effort S (status is computed inside tiles; M).
