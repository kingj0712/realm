# Realm visual language

The single reference for how Realm looks and feels. Implementation work follows this document for aesthetics. `pane-evaluation.md` stays the reference for sizing mechanics, registry metadata and per-pane findings. Where the two disagree, section 11 says which one wins, so they do not drift apart.

**Status.** Design-lead recommendation, written 2026-12-24 by the design agent from seven research reviews (industrial HMI practice, dashboards, typography, spacing, color, exemplars, interaction). Each review was checked by a second reviewer; unsupported claims are dropped and the checkers' corrections and additions are applied. A critic pass on the same day (frame arithmetic, hierarchy, alarm visibility, touch, accessibility, edit mode and devices) is applied in place; where a critic's fix was not taken, the reason is in "Considered and kept" at the end of section 11. Nothing here is an owner decision. Items that change a look the owner said he likes, or that `pane-evaluation.md` section 9 lists as his call, are marked **OWNER** and need a preview on the Showcase tab before they ship.

**Conventions.**

- Sizes are base px at canvas scale 1 unless a device is named. Every size token is multiplied by `--canvas-scale` the way `pane-evaluation.md` 5.6 does it; the `calc()` is left out below for readability.
- "Pane" means a tile. Token names follow `src/styles/tokens.css`; names introduced in `pane-evaluation.md` 5.6 are kept unless section 11 says otherwise.
- Contrast figures are WCAG 2 ratios computed from the token hexes against the pane surface `#14171b` unless another surface is named.
- "Verify" marks a value derived on paper that needs a look on the real screen.
- Palette hexes do not change anywhere in this document. What changes is where each color is spent.

**Evidence caveats.**

- ISA-101, ISA-TR101.02, ISA-18.2, EEMUA 191 and 201, NUREG-0700 and ISO 9241-303 are paywalled or were not opened. They are used only through their public contents pages, Hollifield's ISA article, the ASM Consortium paper, the FAA Human Factors Design Standard and vendor documentation.
- AIGA was searched by every reviewer. It publishes nothing on operator displays, dashboards, dark interfaces or density. The AIGA pieces that did help are cited where they apply: Eye on Design on monospaced type, on the limits of legibility research and on borrowing from science fiction, and the AIGA Design Educators piece on accessibility testing.
- Pixel values are this spec's derivations from the fixed grid (3 columns by 4 rows per cell, pane heights 104, 216 and 328px, 8px gutters). The relationships behind them are sourced; the numbers are not.
- No candidate typeface has been rendered on a real Realm pane yet. The critics rendered the candidates in a 1x mockup of this spec; widths quoted as "measured" come from that render. Section 3 makes a decision and sets the test that can overturn it.
- The captures in `C:/ClaudeProjects/realm-eval/eval` date from 2026-12-10. `components.css` has moved since (list panes are already top-anchored), so re-capture before using any "today" figure as a baseline.

**Decisions at a glance.**

1. Faces: Barlow Semi Condensed for labels, Barlow for sentences, IBM Plex Mono for numerals, with JetBrains Mono as the runner-up. Real weights only, one mono per product (3.1).
2. Type: nine sizes. Hero numeral 32, 44 or 56 by pane height; a hero state word sits one rung lower (24, 32, 44). Fit is stepped, never continuous (3.4, 3.6).
3. Frame: top inset 8 and side insets 12 on every pane, a 20px header row, bodies of 64, 168 and 280px. One frame table covers every device and pointer class (4.3, 4.6).
4. Ladder: 4, 8 and 16 inside a pane, an 8px gutter, a 32px split (4.1).
5. Surfaces: fixed roles on the six existing tones, three hairlines and one 3:1 stroke, radii 2, 4, 8, no glow (5).
6. Color: six meanings. Neutral chrome, colored instruments. Sky is the process, cyan is the operator, green only inside an instrument whose limits are met (6.1).
7. Status: a 4px tab for Priority 1 and 2, a tinted pane for an active Priority 1, a dashed edge for untrusted data, one priority glyph with a mark (6.2, 7.7).
8. Context: every number gets a range strip, limit ticks, a banded trend or a time (7.1 to 7.4).
9. Controls: 32px (48 on touch), stroked, in the footer. A solid lit lamp, 32 or 36px, is state and control. The pane body opens the faceplate (7.6).
10. Motion: five durations. Blinking means unacknowledged. Loops are bound to data. Full, Calm, Off (8).
11. Edit mode: no layout shift, accent only, a dock and a panel over the page (9).
12. Devices: canvas scales snapped to whole device pixels. Wall heroes 44, 64, 80 and TV heroes 36, 56, 72, so a short pane keeps its context on every screen. TV at 1.75. A device menu on every profile (10).

---

## 1. Design intent

Realm should feel like a well-built instrument panel for a house: dense, calm, exact, and a pleasure to glance at. At rest the page is neutral near-black with quiet labels and bright live numbers, so the only saturated things on screen are the instruments (tank levels, flows, gauges, lit lamps) and anything that needs attention. Every number sits against something that gives it meaning: a normal range, a limit, a setpoint, a trend or a time. Structure comes from one pane frame, one left edge and one spacing ladder, so a band of panes reads as a row of instruments and not as a pile of cards. The fun is in precise flat graphics that move when the house does something, never in gloss, glow or decoration that is not bound to data. Realm must not become a soft consumer card UI (large radii, pastel tints, content floating in the middle of a box), a SaaS KPI wall (bare bold numbers), a control room grayed out until it looks dead, or science fiction set dressing. A family member should read it without training, and a controls engineer should recognize the discipline in it.

---

## 2. Principles

Each principle is one rule, the reason, and where it comes from. Later sections turn them into values.

**V1. Normal is quiet, and each color has one meaning.**
At rest the chrome is neutral: no status bar, no tinted header icon, no green pill, neutral section rules. Saturated color appears in three places only: instrument graphics (live data), abnormal states, and the operator accent. Plant practice removes normal-state hue entirely; Realm keeps color inside its instruments because a home board is glanced at, nobody is on shift, and the owner likes the palette. Test: a capture of a calm page has no amber or red outside instrument plot areas, and a squint at an alarm page finds the alarm first.
Sources: [Hollifield, ISA][isa-hmi]; [ASM Consortium][asm-gray]; [Opto 22][opto22]; [Few, color rules][few-color]; [Inductive Automation][ign-hphmi]; [Astro status system][astro-status]; [EEMUA 201 contents][eemua-201] (figure titles only).

**V2. Every number is shown against something.**
A bare value makes the reader remember what normal is. Each numeric pane carries one piece of context chosen by data type (range strip, limit ticks, delta, projection or time in state) and a trend where rate of change matters. Where no comparison exists, the pane gets no filler and is capped small instead.
Sources: [Hollifield, ISA][isa-hmi]; [Ignition moving analog indicator][ign-mai]; [Few, common pitfalls][few-pitfalls]; [Few, bullet graph][few-bullet]; [Tufte, sparklines][tufte-spark]; [Opto 22][opto22].

**V3. Data outranks chrome, by luminance and by size.**
One luminance ladder: structure, context, labels, data marks, live values, abnormal. One size ladder: the hero is at least 2.5 times its label (2 times on TV, where the label is raised to the arcminute floor, 3.7). No static label is brighter than `--on-surface-variant`; tone 1 is for live values, the active item (the lit tab, the title of the open sheet), operator tags and control labels. No section header or tag is larger than a secondary value (20px).
Sources: [ASM Consortium][asm-gray]; [NN/g, visual hierarchy][nng-hierarchy]; [WCAG 1.4.11][wcag-nontext]; [Tufte][tufte-spark]; [APCA][apca].

**V4. Status is a shape, a mark and a word, never a hue alone.**
Under a full deuteranopia simulation `--status-ok` and `--status-alarm` land on nearly the same olive (color review, two models; this is the worst case, roughly 1% of men, with partial deficiency far more common). Every abnormal state uses one reusable indicator: a priority shape with a mark, in the status color, plus plain words in the pane body. Narrow panes keep the glyph and never fall back to a bare dot.
Sources: [WCAG 1.4.1][wcag-color]; [Hollifield, ISA][isa-hmi]; [Opto 22][opto22]; [Okabe and Ito][okabe-ito]; [Carbon status indicators][carbon-status]; [ISA-TR101.02 contents][isa-tr-toc] (figure titles only).

**V5. Alarms have a lifecycle, a priority and a budget.**
Blinking means new and unacknowledged. Steady means acknowledged. A cleared alarm nobody saw stays visible until it is dismissed or 24 hours pass. Only the indicator and the pane edge blink, never the value or the pane tint. An alarm is a condition with a delay, a priority and an action; anything without an action is a state and gets no alarm color. Alarm logic and acknowledge state live in Home Assistant so every screen agrees, the way a Niagara alarm extension lives on the point and the Px view only shows it. Home departures from plant practice: no horn, no forced acknowledge, and the blink stops by itself.
Sources: [Opto 22][opto22]; [Tridium graphics guide][tridium-guide]; [WCAG 2.2.2][wcag-pause]; [Home Assistant Alert][ha-alert]; [Hollifield, ISA][isa-hmi].

**V6. Data quality and operator override are their own states.**
Untrusted is not abnormal. Stale, offline and unmapped values never take alarm colors and never look like good values. One line-style rule covers the whole product: a solid line is configured, confirmed or measured; a static dashed line is unconfirmed, estimated or learned (stale data, a pending command, a learned band, a ghost while dragging); moving dashes are flow, and become arrows when motion is off.
Sources: [Ignition quality overlays][ign-quality]; [Android always-on guidance][android-ambient]; [Hollifield, ISA][isa-hmi]; Niagara point status colors per a [university Niagara graphics standard][niagara-std] (search summary only).

**V7. One pane frame.**
The same top and side insets on every size, a fixed header band, content anchored top-left on one left edge, and heroes on a shared baseline across a band. Only symmetric graphics (gauge, ring, compass, sun arc) center, and only inside their own slot.
Sources: [Apple HIG, layout][apple-layout]; [Carbon 2x grid][carbon-grid]; [A List Apart, baseline grids][ala-type]; [Smith and Mosier][smith-mosier]; [Material keylines][m1-keylines].

**V8. Spacing is a ladder that says what belongs together.**
No designed gap inside a pane exceeds 16px, content in neighboring panes is at least 24px apart, and leftover space collects in one place. An underfilled pane is the wrong size, not a pane that needs more padding (the fill rule in 4.3 puts a number on it). White space is earned by deleting duplicates (a pill that repeats the body, a repeated unit, green that says nothing), not by leaving panes empty.
Sources: [NN/g, proximity][nng-proximity]; [NN/g, common region][nng-region]; [Carbon spacing][carbon-spacing]; [Atlassian spacing][atlassian-spacing]; [Home Assistant sections][ha-dash-2]; [Boulton, Whitespace][boulton]; [Opto 22][opto22].

**V9. Bigger panes add layers. They never scale or float the same content.**
Short shows one thing. Regular adds one layer. Tall adds trend and attributes. A type with nothing truthful to add does not offer the larger size.
Sources: [Apple HIG, widgets][apple-widgets]; [Few, common pitfalls][few-pitfalls]; [NN/g, dashboards][nng-preattentive].

**V10. Three type voices with strict jobs, and real weights only.**
Condensed capitals for labels and state words. A monospaced readout face for live numerals and machine strings. A plain sans for sentences. No browser-synthesized bold anywhere. Sizes are set per device from visual angle, not copied from the desktop.
Sources: [FAA HFDS chapter 5][faa-hfds]; [Sawyer et al. 2017][sawyer]; [Butterick, all caps][butterick-caps]; [Butterick, monospaced fonts][butterick-mono]; [Carbon type sets][carbon-type]; [Apple HIG, typography][apple-type]; [Share Tech Mono metadata][fontsource-stm]; [AIGA Eye on Design, monospaced type][aiga-mono].

**V11. Number craft.**
The fewest digits that could change a decision, one unit and one decimal count per pane or column, right-aligned numerals in tabular figures, and units in their true case and the label color.
Sources: [Opto 22][opto22]; [Few, common pitfalls][few-pitfalls]; [NIST SI checklist][nist-si]; [Smith and Mosier][smith-mosier]; [A List Apart, tables][ala-tables]; [Microsoft, figures][ms-figures].

**V12. Depth by tone and line. Plot areas and cavities are recessed, controls are raised, and a 3:1 stroke means pressable.**
Shadows barely register on a near-black page, so elevation is a lighter tone plus a line. A solid 1px outline at 3:1 or better around a labeled rectangle is reserved for things that can be pressed. Instrument drawings may use the same ink; no other static rectangle gets one. A hero numeral is never boxed.
Sources: [Material color utilities][mcu-spec]; [Atlassian elevation][atlassian-elevation]; [Carbon color][carbon-color]; [WCAG 1.4.11][wcag-nontext]; [Home Assistant sections][ha-dash-2].

**V13. Controls are few, labeled and unmistakable, and the control itself answers every command.**
A control never looks like a status tag, and a status glyph is never a hidden control. Feedback happens on the pressed control within 100ms; what was requested and what the device reports are shown as two things until they agree.
Sources: [Home Assistant sections][ha-dash-2]; [WCAG 2.5.8][wcag-target]; [NN/g, response times][nng-response]; [Home Assistant architecture discussion 740][ha-arch-740]; [NN/g, confirmation dialogs][nng-confirm]; [Smashing, dangerous actions][smashing-danger]; [Opto 22][opto22].

**V14. Motion is data: short, state-driven, budgeted and stoppable.**
A loop runs only while something real is running, at a speed that encodes how much. Abnormal motion always outranks ambient motion. Every loop can be stopped by the user.
Sources: [Opto 22][opto22]; [WCAG 2.2.2][wcag-pause]; [Carbon motion][carbon-motion]; [Material motion][material-motion]; [NN/g, animation duration][nng-anim]; [Heer and Robertson][heer-robertson]; [Home Assistant tile icon source][ha-tile-icon].

**V15. Personality comes from precise flat geometry bound to live state.**
Graduated scales, ticks, hatching, leader lines and a meniscus line have more charm than gloss, and they tell the truth. Every numeral, tick, bracket and animation must map to an entity, an attribute or an interaction state, or it is deleted.
Sources: [Opto 22][opto22]; [Few, color rules][few-color]; [Rivian interview, InsideEVs][rivian]; [Sci-Fi Interfaces][scifi-fuigetry]; [AIGA Eye on Design, science fiction][aiga-scifi]; [Home Assistant community SCADA board][ha-scada-board]; [Material system icons][m1-icons].

**V16. Spatial constancy.**
Panes never move on their own. Attention-first is an authoring order, not live re-sorting. Entering edit mode does not shift the page. Each kind of information has one place in every pane.
Sources: [Opto 22][opto22]; [Tridium graphics guide][tridium-guide]; [Home Assistant dashboards, chapter 1][ha-dash-1].

**V17. Four display levels.**
An overview that fits one screen, area tabs where routine control happens, a faceplate for one device, and a diagnostics route. A tap always goes exactly one level down. This is an authoring rule and a template set, never enforced, and the level names never appear in the UI.
Sources: [ISA-101.01 contents][isa-101-toc] (titles only); [Hollifield, ISA][isa-hmi]; [ISA, Level 1 overview displays][isa-l1]; [Opto 22][opto22]; [Yokogawa on ISA-101][yokogawa].

**V18. Design per device in physical units, then verify on the real screens.**
Text size is a visual angle and a touch target is a physical width. Desktop, wall tablet, phone and TV each get their own role values. Legibility research does not hand down universal rules, so weights, small sizes and near-black tone steps are confirmed on the actual hardware before they are frozen.
Sources: [FAA HFDS chapter 5][faa-hfds]; [Qt, embedded UX][qt-embedded]; [W3C Media Queries 4][mq4]; [Android TV layouts][android-tv-layout]; [Fire TV guidelines][firetv]; [Apple HIG, always on][apple-always-on]; [web.dev, device pixels][webdev-dpcb]; [AIGA Eye on Design, legibility research][aiga-type-science].

---


## 3. Typography

### 3.1 The font decision

The idea behind today's pairing is right and stays: a condensed uppercase label plate next to a monospaced digital readout. That contrast is what makes live data look different from static text, which is the point of an HMI. The execution is what reads as unfinished, so two of the three faces change. **OWNER**: this changes part of Realm's identity and has not been seen on real panes; 3.3 is the test that confirms or overturns it.

| Job | Today | Decision | Reason | Source |
|---|---|---|---|---|
| Labels, tags, section headers, state words, buttons, units, chart ticks (`--font-display`) | Barlow Condensed 400, 600, 700 at 10 to 11px with 0.10 to 0.28em tracking | **Change** to Barlow Semi Condensed 500 and 600 | Condensed letterforms cost about 11% more glance time, and today's tracking hands back the width that condensing saved. Semi Condensed at 12px and 0.06em has the same footprint per character as Condensed at 0.10em, with letters 13% wider. It keeps Barlow's road-sign character, so the look carries over. | [Sawyer et al.][sawyer]; [metrics][capsize-bsc]; [FAA HFDS 5.1.8.9][faa-hfds] |
| Sentences: notifications, calendar, digest, list rows, names, inputs (`--font-body`) | Barlow 400, 600 | **Keep** Barlow; load 400 and 500 | Sentences never use a condensed width. 500 replaces 600 for emphasis because bright text on near-black tolerates only a narrow weight band. | [Butterick][butterick-mono]; [Apple HIG][apple-type] |
| Live numerals and machine strings (`--font-mono`) | Share Tech Mono 400, requested at 700 | **Change** to IBM Plex Mono 400, 500, 600. JetBrains Mono is the runner-up (keep it if the wall profile needs the in-between weights 450 or 550, which only its variable file has) | Share Tech Mono ships one weight and a basic Latin subset, so every bold value is browser-synthesized. Synthetic bold closes the counters of its slashed zero: at 75% scale on `showcase-1440.png`, 30.1 reads as 38.1, 47.0 as 47.8 and 6:00 as 6:88, which is the wrong way for a tank level to fail. One weight also cannot give the wall and TV profiles a heavier hero. IBM Plex Mono has real weights, the standard 0.60em advance (which makes the fit-to-width rule in `pane-evaluation.md` 5.6 exact), a dotted zero, and a cap height of 0.698em against Barlow Semi Condensed's 0.70em, so a caps label and a value on one row share a cap line. JetBrains Mono has the same advance and real weights too, but its 0.73em cap height stands 4% proud of the labels, and it is the face of code editors: beside neutral chrome it pulls Realm toward a developer dashboard. | [font metadata][fontsource-stm]; [Plex metrics][capsize-plex]; [JetBrains metrics][capsize-jbm]; [JetBrains][jbm-site]; [MDN font-synthesis][mdn-synthesis] |

Barlow Condensed and Share Tech Mono are retired from the font request once the migration lands.

What this costs, stated plainly:

- The mono advance goes from 0.54em to 0.60em, 11% wider per digit. The precision budget in 3.6 absorbs it.
- The readout moves from a science fiction flavor toward clean engineering. An honest caveat from the critic render: Share Tech Mono at 400 is visibly the weakest of the three below 20px, IBM Plex Mono and JetBrains Mono both hold at 12px, and at hero size those two are close to a coin flip. Neither mono will carry Realm's identity alone. The mono keeps a narrow job (numerals and machine strings only); the identity comes from the pairing, the instruments and the frame.
- A 20-character label (MASTER BEDROOM LIGHT) grows from about 115px to about 132px (measured: Barlow Condensed 600 at 11px and 0.10em against Semi Condensed 600 at 12px and 0.06em). A 175px phone pane has 159px of content. Beside a 20px indicator and its 8px gap the label gets 131px, and 109px when a 16px icon and its 6px gap are there as well, which is about 16 characters. So under 200px wide the header icon hides and label tracking drops to `--track-caps-narrow` (0.04em), where the same label is about 127px and fits (4.3). Shipped default labels stay at 20 characters or fewer; a longer label truncates before the indicator does.

Why not the other candidates: Share Tech Mono at true 400 for everything (one weight cannot carry a per-device hero weight, and its Latin-only subset drops glyphs); Space Mono, Chakra Petch, Rajdhani, Saira (squared techno forms; a square grotesque was measurably slower at a glance than a humanist sans in the MIT AgeLab work reported by [Design Observer][design-observer-type]); Barlow numerals for heroes (its tabular figures have open alignment defects upstream, [issue 69][barlow-69] and [issue 81][barlow-81]); B612 Mono (cockpit pedigree and a design rule worth keeping, maximize the difference between character shapes, but only two weights and a 0.65em advance, [B612][b612]).

### 3.2 What to load

```
https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&family=Barlow:wght@400;500&family=IBM+Plex+Mono:wght@400;500;600&display=swap
```

This request was fetched on 2026-12-24 and returns seven faces: [Google Fonts][gfonts-css]. All three families are OFL. If the runner-up wins, swap the last family for `JetBrains+Mono:wght@400;500;600`.

- Request only the weights the tokens use. Add no italics.
- `font-synthesis: none` on `:host`, so a missing weight shows up thin in review and never as fake bold in production.
- Fallback stacks are in 3.5. `Arial Narrow` does not exist on Android or iOS, so the display stack also names `sans-serif-condensed`; verify on the tablet.
- Wall tablet and TV: self-host. A kiosk on a LAN without internet falls back to system fonts today, which changes every width the fit rule depends on. `@font-face` rules inside a shadow root are not registered by Chromium or WebKit, so declare them in a style element in `document.head` ([note][shadow-fontface]). The single-file deploy can survive by inlining the woff2 files as data URLs; measure the bundle cost first. **OWNER** (it changes the deploy shape).
- ECharts draws text on canvas and does not repaint when a web font arrives. Initialize or re-render charts after `document.fonts.ready` ([MDN][mdn-fonts-ready]).
- Google's Latin subsets carry no subscript digits and Barlow Semi Condensed has no Greek. Render the 2 in CO2 with markup, and add a coverage string (degree, micro, superscript 2 and 3, ohm, true minus, arrows) to pane acceptance.

### 3.3 Acceptance gate: one session on three screens

Nobody has rendered the candidates on a Realm pane, and the same font file is a different weight on Windows, macOS, Android and a TV ([MDN font-smooth][mdn-font-smooth]). Before the tokens are frozen, run one session on the Windows desktop at 1x, the wall tablet and the TV:

1. **Side by side.** A Value pane, a Tank pane and a list pane in IBM Plex Mono, JetBrains Mono and Share Tech Mono at true 400 (the control). The owner picks by eye. One mono per product: no face stays "for heroes only", because two monos on one pane read as a mistake. If Share Tech Mono wins at hero size, test [Martian Mono][martian-mono] at width 75 and weight 400 as the single face that keeps the techno flavor (weights 100 to 800 on a variable file; the critics measured a 0.60em advance and a slashed zero at that width, while the metrics table lists 0.70em at the default width, so verify before relying on the fit rule). The half-scale digit test decides.
2. **Half-scale digit test.** The strings `0 8 6 9 3 5 1 7` and `30.1 47.0 940 6:00` at 12px, 14px and 32px, captured and downscaled to 50%. Every digit must still be identifiable. The dotted zero held at 12px in the critics' 1x render of both candidates; confirm it on the owner's monitor. If it fails, numerals under 20px move to Barlow Semi Condensed (plain zero) inside fixed-width digit cells, and the mono starts at 20px.
3. **Digit advance test**, only if a proportional face is to carry live numerals: ten inline-block spans holding 0 to 9, compare rendered widths at each loaded weight. Pass is maximum minus minimum equals 0.
4. **Weight.** Hero at 400 against 500 at 44 and 56px on the desktop; 500 against 600 on the wall tablet at night. Heavy large numerals are the SaaS KPI look; an instrument readout is regular to medium.
5. **Label width.** A 20-character label in a 175px phone pane next to an indicator glyph. The paper answer is in 3.1 (it fits at 0.04em with the icon hidden); this step is the on-screen confirmation.

This becomes a standing acceptance check for panes: the half-scale capture is the same as standing a third farther back.

### 3.4 Type scale, desktop (canvas scale 1)

Nine sizes: 11, 12, 14, 16, 20, 24, 32, 44, 56. Every role sits in a whole-px line box that is a multiple of 4.

| Role | Token | Face | Size / line box | Weight | Tracking | Case | Tone |
|---|---|---|---|---|---|---|---|
| Section header | `--type-title` | display | 16 / 20 | 600 | 0.12em | upper | `--on-surface-variant` |
| Nav and tabs | `--type-nav` | display | 14 / 20 | 600 | 0.12em | upper | muted; active `--on-surface` plus the 2px accent bar of 5.5 |
| Pane label, stat label, field label | `--type-label` | display | 12 / 16 | 600 | 0.06em | upper | `--on-surface-muted` |
| State word in the header | `--type-label` | display | 12 / 16 | 600 | 0.06em | upper | `--on-surface` when active, `--on-surface-variant` when not. Never muted: muted is for static labels |
| Button and segment label | `--type-control` | display | 12 / 16 | 600 | 0.06em | upper | `--on-surface`; unselected segment muted |
| Tag | `--type-tag` | display | 11 / 16 | 600 | 0.08em | upper | `--on-surface` |
| Meta | `--type-meta` | display | 12 / 16 | 500 | 0 | sentence | muted |
| Context line | `--type-context` | display | 12 / 16 | 500, numerals 600 | 0 | sentence | words `--on-surface-variant`, numerals `--on-surface` |
| Micro: chart ticks, legends, range ends | `--type-micro` | display | 11 / 16 | 500 | 0 | capitals, digits and unit symbols only | variant |
| Body and list rows | `--type-body` | body | 14 / 20 | 400 (500 strong) | 0 | sentence | variant |
| Hero numeral, short pane | `--hero-short` | mono | 32 / 32 | 500 | -0.02em | | `--on-surface` |
| Hero numeral, regular pane | `--hero-regular` | mono | 44 / 44 | 400 | -0.02em | | `--on-surface` |
| Hero numeral, tall pane | `--hero-tall` | mono | 56 / 56 | 400 | -0.02em | | `--on-surface` |
| Hero state word | `--hero-word-*` | display | one rung below the class numeral: 24, 32, 44, inside the hero line box and on the hero baseline | 600 when active or abnormal, 500 at rest | 0.06em | upper | `--on-surface` when active or abnormal, `--on-surface-variant` at rest |
| Primary number in a multi-part pane | `--fs-value-lg` | mono | 32, inside the hero line box of its class | 500 | -0.02em | | `--on-surface` |
| Secondary value | `--type-value` | mono | 20 / 24 | 500 | 0 | | `--on-surface` |
| List value | `--type-value-sm` | mono | 14 / 20 | 500 | 0 | | `--on-surface` |
| Timestamp, entity id, size badge | `--type-stamp` | mono | 12 / 16 | 500 | 0 | | muted |
| Unit | `.unit` | display | 12, 16 or 20 by height class | 500 | 0 | verbatim | muted; degree units variant |
| Sheet and faceplate title | `--type-display` | display | 20 / 24 | 600 | 0 | sentence | `--on-surface` |
| Input text | | body | 14 / 20 fine pointer, 16 / 24 coarse | 400 | 0 | | `--on-surface` |

Why these hero steps (32, 44, 56): the hero must outrank its label by at least 2.5 times (it is 2.7, 3.7 and 4.7 times here) and the short step must share a 104px pane with a context line. The steps match where design systems put display sizes ([Carbon][carbon-type] 32, 42, 54; [Material 3][m3-type] 36, 45, 57). The reason for size is hierarchy and viewing-distance margin, not reading speed: above the critical print size bigger text is not read faster ([Legge and Bigelow][legge-bigelow]). A hero never grows past the step of its height class, and a bare number is never offered above M height or 6 columns: a big number alone is the KPI-card look this spec is leaving.

Why the state word is a rung lower, and stepped: a caps word at 600 carries far more ink than a 400 numeral of the same size, so at the full hero step a healthy CLOSED or STANDBY becomes the heaviest object on a calm page, against V1. It is also wide. Measured in Barlow Semi Condensed 600 caps at 0.06em, CLOSED is 112, 154 and 196px at 32, 44 and 56; STANDBY 131, 181 and 230; UNAVAILABLE 198, 272 and 346; LEAK DETECTED 233, 321 and 408. In a 312px content box anything over nine letters would shrink at the tall step, and a continuous fit gives nearly every word its own size: a band of state panes becomes a ransom note. One rung down (24, 32, 44) and whole steps only (rule 11 of 3.6) fixes both: at desktop M (32px) LEAK DETECTED is 233px and fits. The rest-state word also drops a weight and a tone, so ON and OFF differ by more than one letter (7.6).

The context line has its own role because it is live derived data (H 61 L 42, about 38 days, Open 12 min), not a caption, and it is the element 7.1 relies on to cure "incomplete". Styled as 12px muted meta it sat at the same level as the label and the timestamp, and a pane had only two levels: the hero and everything else. Words in variant and numerals in `--on-surface` at 600 put it between the two. Its numerals stay in the display face, whose tabular digits measured 6.0px each at 12px; mono digits inside a 12px sentence look gappy.

### 3.5 Tokens

```css
:host {
  /* Faces. Notes to self: three faces, three jobs (V10).
     display = anything static or verbal set in capitals, plus units and chart ticks.
     body    = sentences a person reads.
     mono    = live numerals and machine strings (ids, IPs, timestamps). Nothing else.
     If a new element needs a face, pick by job, not by looks. */
  --font-display: 'Barlow Semi Condensed', 'Arial Narrow', sans-serif-condensed, system-ui, sans-serif;
  --font-body: 'Barlow', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-mono: 'IBM Plex Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace;
  --font-hero: var(--font-mono);

  /* Never let the browser fake a weight. A missing weight should look thin in
     review, not smeared in production (that is how slashed zeros came to read
     as eights). */
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;   /* macOS only: stops light-on-dark text bloating */
  -moz-osx-font-smoothing: grayscale;
  letter-spacing: 0;                     /* was 0.01em on everything, lowercase included */

  /* Sizes: nine values. Multiply each by --canvas-scale as pane-evaluation 5.6 does. */
  --fs-micro:    11px;  /* capitals, digits and unit symbols only: chart ticks, tags, range ends */
  --fs-label:    12px;  /* pane label, stat label, control label */
  --fs-caption:  12px;  /* meta, context line, timestamps. Floor for lowercase. */
  --fs-body:     14px;  /* sentences and list rows. Floor for prose. */
  --fs-value-sm: 14px;  /* numerals in list rows */
  --fs-title:    16px;  /* section headers */
  --fs-value:    20px;  /* secondary values */
  --fs-value-lg: 32px;  /* primary number in multi-part panes */
  --hero-short:   32px; /* S and W */
  --hero-regular: 44px; /* M and L */
  --hero-tall:    56px; /* T and XL */
  /* Hero state words sit one rung below the numeral of their class (3.4). A caps
     word at 600 is far heavier than a 400 numeral, and far wider. */
  --hero-word-short:   24px;
  --hero-word-regular: 32px;
  --hero-word-tall:    44px;
  --unit-size:    12px; /* 16px regular, 20px tall: set by the height-class selectors in 4.2 */
  --unit-gap:     4px;  /* number to unit. Applied as the unit's left margin, never as a flex gap (4.7). */
  --fs-hero-min:  20px; /* last rung of the stepped fit (rule 11). Reformat the number before it gets here. */
  --lh-16: 16px;
  --lh-20: 20px;
  --lh-24: 24px;

  /* Weights. IBM Plex Mono loads 400, 500 and 600. If the wall panel wants 450 or
     550, that is the case for the variable runner-up (JetBrains Mono). */
  --weight-label: 600;
  --weight-meta: 500;
  --weight-body: 400;
  --weight-strong: 500;
  --weight-value: 500;
  --hero-weight: 500;     /* the 32px step */
  --hero-weight-lg: 400;  /* 44px and up: weight goes down as size goes up */

  /* Tracking: six values replace twelve. Lowercase and units are never tracked. */
  --track-none: 0;
  --track-caps: 0.06em;       /* 12 to 16px capitals, hero state words */
  --track-caps-narrow: 0.04em; /* pane labels in panes under 200px wide (phone half panes) */
  --track-caps-sm: 0.08em;    /* 11px capitals (tags) */
  --track-caps-wide: 0.12em;  /* section headers and nav. The REALM wordmark keeps its own wider value. */
  --track-tight: -0.02em;     /* hero numerals, so a number reads as one object */

  /* Role shorthands, rebuilt from the values above. */
  --type-display:  600 20px/24px var(--font-display);
  --type-title:    600 var(--fs-title)/var(--lh-20) var(--font-display);
  --type-nav:      600 var(--fs-body)/var(--lh-20) var(--font-display);
  --type-label:    var(--weight-label) var(--fs-label)/var(--lh-16) var(--font-display);
  --type-control:  var(--weight-label) var(--fs-label)/var(--lh-16) var(--font-display);
  --type-tag:      var(--weight-label) var(--fs-micro)/var(--lh-16) var(--font-display);
  --type-meta:     var(--weight-meta) var(--fs-caption)/var(--lh-16) var(--font-display);
  --type-context:  var(--weight-meta) var(--fs-caption)/var(--lh-16) var(--font-display);  /* variant words; numerals in a span at 600, --on-surface */
  --type-micro:    var(--weight-meta) var(--fs-micro)/var(--lh-16) var(--font-display);
  --type-body:     var(--weight-body) var(--fs-body)/var(--lh-20) var(--font-body);
  --type-value:    var(--weight-value) var(--fs-value)/var(--lh-24) var(--font-mono);
  --type-value-sm: var(--weight-value) var(--fs-value-sm)/var(--lh-20) var(--font-mono);
  --type-stamp:    var(--weight-value) var(--fs-caption)/var(--lh-16) var(--font-mono);
}

/* Digits of one width everywhere, and no contextual ligatures: IBM Plex Mono has none
   to lose, and the runner-up (JetBrains Mono) would merge strings such as -- and <=
   that a dashboard prints literally.
   As built: on every element and !important, not on :host. The font: shorthand resets
   every font-variant-* property, and nearly every rule uses font: var(--type-*), so a
   value that is only inherited never reaches the text. */
* {
  font-variant-numeric: tabular-nums lining-nums !important;
  font-variant-ligatures: no-contextual !important;
}

/* Mono role. */
.mono, .hero__num { font-family: var(--font-mono); }
/* Only if JetBrains Mono is the face: clock and timestamps hold only digits and
   colons, so they may turn contextual alternates back on to get its vertically
   centered colon:  .clock, .stamp { font-feature-settings: 'calt' 1; }  */

/* Unit. Notes to self: its own stepped size, never an em of the hero. 0.4em gave
   12.8px and 17.6px under the 32 and 44 heroes: off the scale, fractional, and
   soft at 1x. Units are mostly lowercase, so no tracking. */
.unit {
  font: var(--weight-meta) var(--unit-size, 12px)/1 var(--font-display);
  letter-spacing: 0;
  text-transform: none;            /* kW stays kW, mW is not MW */
  color: var(--on-surface-muted);
  margin-left: var(--unit-gap);    /* 0 for % */
}
/* Degree units (°, °F, °C) hang from the hero's cap line, the way a thermostat
   prints them. On the baseline a 12px °F reads as a subscript and a bare degree
   ring floats at mid digit height. The top margin is the distance between the
   two cap lines (about a tenth of the hero step); verify by eye per face. */
.unit--deg {
  align-self: flex-start;
  margin-top: calc(var(--hero-step) * 0.1);
  margin-left: 0.04em;
  color: var(--on-surface-variant);
}
```

`--type-headline`, `--type-label-sm`, `--type-value-lg` and `--type-pill` are retired (`--type-pill` becomes `--type-tag`). The `calt` behavior is from the [JetBrains Mono feature list][jbm-features] and applies only if the runner-up is chosen.

### 3.6 Rules

1. **Case.** Uppercase, through CSS only, for pane labels, stat labels, section headers, tags, button labels and enumerated state words (OPEN, CLOSED, AUTO, RUNNING), when the string is at most three words or about 18 characters. Sentence case for anything read as a phrase: notifications, calendar titles, digest, context lines, hints, people's names. Humanize raw enums before uppercasing (`partlycloudy` becomes Partly cloudy, `heat_cool` becomes Heat/Cool). Uppercase short labels are the more legible choice at these sizes: lowercase single words needed 26% more glance time in the one controlled study, which did not test mixed-case sentences ([Sawyer et al.][sawyer]; [Butterick][butterick-caps]).
2. **Floors.** No text below 11px, including SVG and canvas chart text. 11px is for capitals, digits and unit symbols only (a span label such as "24 h" qualifies), 12px for anything with lowercase, 14px for prose, 16px for input text on coarse pointers because Safari zooms the page below that ([CSS-Tricks][css-tricks-16]). 14px prose is a deliberate density compromise, so prose panes stay short.
3. **The smallest text gets the brighter tone.** 11px text uses `--on-surface-variant`. 12px and larger may use `--on-surface-muted`. Hierarchy comes from size and weight, not from dimming small text ([APCA][apca]; [NN/g, dark mode][nng-dark]).
4. **The mono has a narrow job.** Hero and secondary numerals, clock, countdowns, timestamps, entity ids and IPs. Never words, tags, labels, units or placeholders. Never below 12px; 11px chart ticks use the display face, whose zero is plain. Numerals inside a context line also stay in the display face ([Butterick][butterick-mono]; [AIGA Eye on Design][aiga-mono]).
5. **Tracking.** Capitals get 6 to 12% and less as they grow, and 4% in panes under 200px wide; lowercase, units and small numerals get none; hero numerals get -0.02em (a judgment call, verify by eye) ([Butterick][butterick-tracking]).
6. **Units** are part of the number: one role, true case. The unit steps with the height class (12, 16, 20) and is never an em of the hero. It sits on the hero's baseline in the label tone, 4px after the number; percent attaches with no gap ([NIST][nist-si]). Degree units (°, °F, °C) are the one exception: they hang from the hero's cap line, in superscript position, in `--on-surface-variant`, with a 0.04em gap. That is a display convention, not the SI form, and the unit is still printed in full. If a bare degree ring reads as a speck at 12px, it takes the next unit step. Secondary values take a 12px unit.
7. **Precision budget.** Home Assistant's display precision is a limit and no wish, because it sends two decimals for nearly everything by itself, and nothing says whether somebody meant it: "34.00 min" and "46.20 psi" are figures nobody measured. So never more decimals than the reading has had so far, and no more than three significant digits, but always as many as everything of its kind has (46.0 psi beside 46.2). Money keeps its cents. In the panes with a figure per day the highest day decides (from 100 on no decimal, from 10 on one, under that two; in a cell and on a bar one less, except under 1, and "22K" from 10,000 on). The pane's own setting is a wish everywhere. Otherwise: at most three significant digits and five character cells in a hero, one unit and one decimal count per pane or column (no switching W to kW by magnitude, which puts 940 W beside 3.2 kW and breaks the column), and reformat the number before shrinking the type. Defaults: temperature 0 decimals on overview and area tabs, 1 beside a 0.5-step setpoint and in faceplates; humidity, battery, tank level and CPU 0; pressure in psi 1; time in state as `12 min`, `3 h`, `2 d`; no seconds outside timers. Use the true minus sign U+2212 and the figure space U+2007 for padding.
8. **Line boxes, not trimmed text.** Gaps are measured between line boxes, which already carry about 8px of leading between a label and the value under it. `text-box-trim` is deferred: old iPads and kiosk WebViews will never support it and the two code paths would give two different insets ([MDN][mdn-trim]).
9. **Prose has a measure.** Cap sentences at 68ch (50 to 75 characters per line, [Baymard][baymard-line]). In wide panes use one capped column or cell-width columns, never edge to edge.
10. **Weights.** Nothing lighter than 400 on this background, and no 700 on full-brightness text at hero sizes ([Apple HIG][apple-type]; [Carbon][carbon-type]).
11. **Fit is stepped, never continuous.** A hero never takes an in-between size. A numeral that does not fit after reformatting drops to the next lower hero step of its profile (on desktop 56, 44, 32, then the 20px floor). A state word that does not fit drops one whole rung on 44, 32, 24, 20, at most twice, then truncates (a third time where that saves the whole word: UNLOCKED in a tall pane of half a phone). Word fit is decided once per pane from the longest word its state set can show (the device class's state words, or the entity's `options` list; a free-text state falls back to the current word), so LOCKED and UNLOCKED take the same size, nothing jumps when the state changes, and like panes in a band match. In a short pane under 200px wide (half a phone) every state word is 20px, the size HIGH WATER fits in: fitted one by one, a garage that is CLOSED came out larger than the LEAK beside it. A number that had to drop to the 20px floor takes the 12px unit with it, and a count drops its noun before its size (the icon says packages too). In half of a phone the count goes before a letter does: UNLOCKED and not 2 UNLOCK..., because the rows under it say which ones.

### 3.7 Per-device adjustments

The frame stays the same in base px and the canvas scale does most of the enlarging (section 10). These role values change per profile. TV values are effective px at scale 1.75.

Size / line box where a role has one.

| Role | desktop | wall | phone | tv |
|---|---|---|---|---|
| Micro | 11 / 16 | 12 / 16 | 11 / 16 | 16 / 20 |
| Label | 12 / 16 | 14 / 16 | 12 / 16 | 18 / 24 |
| Meta, context line | 12 / 16 | 14 / 16 | 12 / 16 | 16 / 20 |
| Body, sentence rows | 14 / 20 | 16 / 24 | 16 / 24 | 20 / 24 |
| List value, compact tag rows | 14 / 20 | 16 / 24 | 14 / 20 | 20 / 24 |
| Input text | 14 / 20 (16 / 24 on coarse pointers) | 16 / 24 | 16 / 24 | none |
| Section header | 16 / 20 | 16 / 20 | 16 / 20 | 20 / 24 |
| Secondary value | 20 / 24 | 24 / 28 | 20 / 24 | 24 / 28 |
| Hero numeral, short / regular / tall | 32 / 44 / 56 | 44 / 64 / 80 | 32 / 36 / 44 | 36 / 56 / 72 |
| Hero state word, short / regular / tall | 24 / 32 / 44 | 32 / 44 / 44 | 24 / 24 / 32 | 24 / 44 / 44 |
| Unit, short / regular / tall | 12 / 16 / 20 | 16 / 20 / 24 | 12 / 14 / 16 | 16 / 20 / 24 |
| Hero weight, short / larger | 500 / 400 | 600 / 500 | 500 / 400 | 600 / 500 |
| Label and meta tone | muted | variant | variant | variant |
| Header row height | 20 | 20 | 20 | 24 |
| Context slot height | 16 | 16 | 16 | 20 |

Hero line boxes equal the hero size. The frame each column produces is worked through in the table at the end of 4.6.

Basis: character height in arcminutes. The FAA standard gives 16 arcmin as the minimum where readability matters, 20 to 22 as preferred and 10 as the absolute floor ([FAA HFDS 5.1.8.10 and 5.2.2.10][faa-hfds]). Sixteen is a floor, not a target.

- **Two reading tiers.** On wall and TV the across-the-room tier is the hero, a lit lamp, the alarm pane treatment (tint plus edge) and the shape of the trend. The alarm glyph, the range strip and labels are the arm's-length tier: on a 10in wall tablet the 20px glyph is 3 to 4mm (8 to 10 arcmin at 1.5m) and the strip's track 3 to 4 arcmin, which is why an alarm is carried by the whole pane and not by its glyph (6.2). Do not inflate labels to chase distance legibility on a 10in panel.
- **Desktop.** A 12px capital label is about 13 arcmin at 60cm, under the 16 arcmin minimum. That is accepted because labels are static landmarks read at desk distance, and it is why nothing that changes meaning may live at 11 or 12px: the alarm glyph and the hero carry meaning.
- **Wall.** Heroes are 44, 64 and 80 base px. Cap height at 1.5m on a 10in 1280-wide tablet (0.17mm per CSS px), with IBM Plex Mono's 0.698em cap: about 14, 20 and 25 arcmin at scale 1.167, and about 12, 17 and 22 at scale 1, which is what a devicePixelRatio 1 tablet of that width gets under the column guard of 10.2 (verify; the device is not pinned). The short step is 44 and not 48 so that a short pane keeps its one context element: 8 + 20 + 4 + 44 + 4 + 16 + 8 = 104 exactly, with the context as 14px text in a 16px line box or the 16px range strip. That costs about 1 arcmin on the short hero and keeps the promise of 7.1 on the family's main screen. A number that must read from across the room goes in an M pane; S on the wall is the arm's-length size.
- **Phone.** Heroes are 32, 36 and 44, so the short frame is the desktop short frame and the hero stays 2.67 times its label. Five mono cells fit a 175px half pane: 5 x 0.6 x 32 = 96px plus the unit, inside 159px; seven cells and a unit (about 156px) still fit. Labels and meta are variant, not muted: the phone is the screen read outdoors in daylight, a label is what says which number this is, and 12px muted is about Lc 44 on the APCA direction check against about Lc 65 for variant. Sentence rows are 16 / 24 on the same 24px pitch; compact tag rows stay 14. Verify line counts in Notifications and Calendar at 343px.
- **TV.** An 18px effective label is about 31 device px on a 1080p panel, which is 16 arcmin at 3m on a 55in screen. The 16px micro floor is 28 device px, the Fire TV body minimum ([Fire TV][firetv]). Heroes are 36, 56 and 72 effective px. The short step is 36 so that a short pane keeps its context line: 8 + 24 + 4 + 36 + 4 + 20 + 8 = 104 exactly. A 36px hero is still about 32 arcmin at 3m. It is twice its label, the one stated exception to the 2.5 times rule (V3): the TV label is raised to the arcminute floor, and tone, weight and face still separate the two. TV is display-only, so context is the only thing that gives a number meaning there. Hide header meta on TV instead of shrinking it.
- **Short panes on wall and TV** keep their one context element; the hero step is sized so that it fits (verify on the panels). They have no spare line, so the context is one unwrapped line or the unlabeled strip.

---


## 4. Spacing and pane anatomy

### 4.1 Spacing scale

The raw scale in `tokens.css` is already what the large design systems use ([Carbon][carbon-spacing], [Atlassian][atlassian-spacing], [Fluent 2][fluent-layout], [Android][android-grid]). The problem is application: 207 of 526 spacing declarations in `components.css` carry literal px, seven of them off the scale. Keep the scale, add one step, ban the rest.

| Token | px | Use |
|---|---|---|
| `--space-half` | 2 | inline nudges only |
| `--space-1` | 4 | tight |
| `--space-1h` (new) | 6 | inline only: icon to label, tag padding |
| `--space-2` | 8 | row, gutter |
| `--space-3` | 12 | side inset; fit fallback for a group gap |
| `--space-4` | 16 | group |
| `--space-5` | 24 | page margin on wide windows |
| `--space-6` | 32 | split columns, page bottom |
| `--space-7` | 48 | section header row, top bar |

Remap the literals: 1px stays for borders only; 3 goes to 2 or 4; 5 to 6; 7 to 8; 10 to 8 or 12; 14 to 12 or 16. Extend the stylelint rule planned for font sizes so `padding`, `margin` and `gap` accept only `var(--space-*)` or a role token outside `tokens.css`. Every vertical metric (insets, header row, row pitch, line boxes) is a multiple of 4.

The ladder inside a pane has four rungs and nothing in between. Gaps sit between untrimmed line boxes, which add about 8px of their own, so rungs closer together than these are not visible as different.

| Rung | px | Between |
|---|---|---|
| Pair | 0 | a stat label and its own value (line boxes touch; about 8px optically) |
| Tight | 4 | hero and its context line; header and body in short panes |
| Row | 8 | stat block and stat block; control and control; header and body in regular and tall panes |
| Group | 16 | group and group; primary column and flex column; anything and the footer (8 in short panes, where 24 + 8 + 32 fills the 64px body) |

Horizontal gaps use the same rungs: 6 between an icon and its label, 8 between a glyph or a control and its neighbor, 16 between columns (stat cells, the primary column and the flex column: `--col-gap`), and the split for two-up content.

12px is allowed between groups only when 16 does not fit. No designed gap inside a pane exceeds 16px, with one exception: a deliberate two-up split uses 32px with a hairline on its centerline (4.6).

### 4.2 Role tokens

Components use role tokens, not raw steps, so every pane spends space the same way and a device profile can change a value without touching components.

```css
:host {
  /* Pane frame. Notes to self: an inset is measured from the pane's OUTER edge to
     the content, border included, so 104/216/328 leave bodies on the 4px grid.
     Padding is derived with calc(); never write 7px or 11px by hand. Top and side
     insets are the same in every size class so headers line up across a band and
     labels line up down a column. Only the head gap and the bottom inset step. */
  --pane-border-w: 1px;
  --pane-inset-top: 8px;
  --pane-inset-x: 12px;       /* phone profile: 8px, for every pane */
  --pane-inset-bottom: 8px;   /* 12px at regular and tall */
  --pane-head-h: 20px;        /* tv profile: 24px */
  --pane-head-gap: 4px;       /* 8px at regular and tall */

  /* Stacks inside the body */
  --stack-tight: var(--space-1);
  --stack-row: var(--space-2);
  --stack-group: var(--space-4);
  --inline-icon: var(--space-1h);
  --col-gap: var(--space-4);        /* primary column to flex column; stat cell to stat cell */
  /* Two-up columns; carries a centerline hairline. Inset + gutter + inset, so it
     follows the inset: 32px, and 24px in the phone profile. Never a fixed 32. */
  --col-gap-split: calc(2 * var(--pane-inset-x) + var(--grid-gutter));

  /* Rows never stretch. More height shows more rows. */
  --row-h-compact: 20px;  /* 12px caps tag plus value */
  --row-h: 24px;          /* sentence rows */
  --row-h-2: 40px;        /* two-line rows: a 12/16 meta line on a 14/20 title, 4 below. 44px on wall and phone (16/24 title) */
  --row-h-lg: 32px;       /* avatar rows, tappable rows on fine pointers */

  /* Controls. --touch-min is the hit box and the row pitch; --control-h is what is drawn. */
  --touch-min: 32px;
  --control-h: 32px;

  /* Page */
  --grid-gutter: 8px;
  /* clamp(16px, (container width - 1248px) / 2, 24px), set from the measured
     container: 16 up to 1280, 24 from 1296, and the grid holds 1248 in between.
     A hard step at 1280 would shrink the grid from 1247 to 1232 as the window grew. */
  --page-margin: 16px;
  --section-row: 48px;
  --topbar-h: 48px;
}
@media (pointer: coarse) {
  :host { --touch-min: 48px; --control-h: 40px; }
}
/* Notes to self: forced profiles set touch sizes themselves. Do not trust the
   pointer query on a kiosk: it reports only the PRIMARY pointer, so a wall
   touchscreen with a mouse or keyboard dongle attached says "fine" and would
   get 32px targets. */
:host([data-profile='wall']), :host([data-profile='phone']) { --touch-min: 48px; --control-h: 40px; }

.tile {
  position: relative;
  border: var(--pane-border-w) solid var(--line-edge);   /* the 2px left border is gone, see 6.2 */
  padding:
    calc(var(--pane-inset-top) - var(--pane-border-w))
    calc(var(--pane-inset-x) - var(--pane-border-w))
    calc(var(--pane-inset-bottom) - var(--pane-border-w));
}
.grid-tile[data-pane-h='regular'] .tile,
.grid-tile[data-pane-h='tall'] .tile {
  --pane-inset-bottom: 12px;
  --pane-head-gap: 8px;
}
.grid-tile[data-pane-h='regular'] .tile { --unit-size: 16px; }
.grid-tile[data-pane-h='tall'] .tile { --unit-size: 20px; }
```

These replace `--pane-pad-y`, `--pane-pad-x` and `--pane-gap` from `pane-evaluation.md` 5.5 (section 11). The evaluation's hero fit formula keeps working with `--fit-inset: calc(2 * var(--pane-inset-x))`. The pointer query reports only the primary input ([MDN][mdn-pointer]), which is why the forced profiles repeat the touch values.

### 4.3 The pane frame

One frame for every size class.

| Slot | Height | Rule |
|---|---|---|
| Header | 20, fixed (24 on TV) | Icon, label, optional meta, one indicator. Never wraps. |
| Primary | the hero step of the class: 32, 44 or 56 | Hero, or lamp plus state readout (7.6), or annunciator window plus state words (7.7). Top-left, directly under the header. |
| Context | 16 (20 on TV) | One context line or one range strip, 4px under the hero. |
| Flex | whatever is left | The only slot that grows: trend, rows, attributes or the graphic. Not rendered when it has no content. |
| Footer | `--touch-min` | Controls only. Pinned to the bottom inset, 16px clear of what is above it (8 in short panes). |

- **Insets.** Top 8, sides 12, bottom 8 in short panes and 12 in regular and tall panes, measured edge to content with the 1px border inside. Larger panes get more air through the head gap, the group gap and the bottom inset, never through a different top or side inset.
- **One left edge.** The header icon, the hero, the lamp, the context line and the first flex row all start at x = 12 (`--pane-inset-x`). In a pane with no header icon the label starts there too. The section title hangs on the same edge. Right-aligned numerals share the right edge at 12px from the pane's right side.
- **Header row.** Sensor and composite panes: 16px icon, 6px, label, so the label text starts at x = 34. Controllable panes: label only, at x = 12, because the glyph lives in the lamp (7.6). In a mixed column the label starts are therefore ragged while the x = 12 edge is held by an icon, a label, a hero or a lamp in every pane. That step is accepted; do not fix it per pane. **OWNER** preview: the same board with the icon off on single-entity panes whose label already names the measurement (Value, Gauge, Tank, Bar, Sparkline, Status, Alarm) and on for composite panes (Weather, Energy, Homelab, Network, Calendar), which puts every label over its hero at x = 12. Icons stay on by default because they are how a family member finds a pane at a glance and the owner has not asked for fewer; the inspector's Label and icon field turns one off. Under 200px wide the header icon is hidden and label tracking drops to `--track-caps-narrow` (0.04em), so a 20-character label (about 127px) fits beside the indicator in a 175px phone pane. Right side: optional meta text (counts, ages, measures; `--type-meta`; hidden under 200px wide), then exactly one indicator, in this order of precedence: priority glyph, quality glyph with age, tag, state word, nothing. At least 8px between the label and the right side. The label truncates first and the indicator never truncates.
- **Top-left anchor.** Nothing is centered vertically. Leftover height goes to the flex slot when there is one and to the bottom of the body when there is not.
- **Fill rule.** In a shipped template no pane leaves more than one row pitch plus 24px of its body empty (12px in short panes, the spare line of 4.4). The pane harness fails a template above that. In user layouts the inspector shows a hint such as "Fits Small" with a one-tap resize when more than 40% of the body is empty; it never blocks. This is the number behind V8. Applied to today's Showcase, Presence (3 rows in a 328px pane) and Notifications (5 rows) would each show about 180px of blank pane under their rows once they are top-anchored: the same emptiness as today's two 90px bands, in one block. Both are the wrong size, and the rule says so before a user sees it.
- **Short panes are a hero pane or a control pane, never both.** Hero 32 + 4 + control 32 is 68px and the body is 64. What a short pane holds per pointer class is in 4.4. The registry evaluates offered sizes per profile and pointer class, from the frame table in 4.6.
- **Details.** Every pane bound to an entity opens a faceplate (the generic history and attributes faceplate when the type has none of its own), so no per-pane mark is needed. The bottom-right corner belongs to the edit-mode resize grip (9.2) and carries nothing in view mode: a mark there is the standard resize signifier and would invite a drag that does nothing. Fine pointers get the hover tone of 5.5 and a pointer cursor; every pointer gets the pressed tone on the pane body for `--motion-instant` before the sheet enters. Panes with no entity (Clock, section headers) have neither. One first-run hint (9.7) teaches it: "Tap any pane for details."
- **Status tab, alarm edge and alarm tint take no layout width** (6.2), so content never shifts when a state changes.

Sources for the frame: [Carbon 2x grid][carbon-grid] (type aligns with content inside containers), [Apple HIG][apple-layout], [NN/g proximity][nng-proximity] (a label sits closer to its own content than to anything else), [Smith and Mosier][smith-mosier] (consistent location for every kind of field).

### 4.4 S: short pane, 104px tall

```
S, 336 x 104 at the 1368 grid (3 columns x 4 rows). y = px from the pane's top edge.

 x=0  12                          176  192                    324  336
 y
   0 +-----------------------------------------------------------------+
     |  top inset 8 (1px border + 7px padding)                         |
   8 |  [ic] OUTDOOR TEMP ............................ meta  [glyph]   |  header row     20
  28 |  head gap                                                       |                  4
  32 |  54 °F                          |      .--.    .-.              |  hero line box  32
  64 |  gap                            |     /    '--'   '--.          |                  4
  68 |  H 61  L 42 today  (or a strip) |    /                '--o      |  context        16
  84 |  spare, always at the bottom                                    |                 12
  96 |  bottom inset                                                   |                  8
 104 +-----------------------------------------------------------------+
        ^ one left edge at x = 12         ^ micro trend 132 x 52: x = 192 to 324, y = 32 to 84
```

- Body: 104 - 8 - 20 - 4 - 8 = **64px** tall, 312px wide.
- What fits: hero 32 + 4 + context 16 = 52; or lamp row 32 + 4 + context 16 = 52; or three 20px rows = 60; or two 24px rows plus a "+N more" line = 64; or one two-line row plus "+N more" = 56; or a stat row 36 + 4 + context 16 = 56; or, on fine pointers only, a 24px value line + 8 + one 32px control = 64 (at S the footer gap drops to the Row rung).
- **Coarse pointers** (footer slot 48): a short pane is the header plus one 48px control row and nothing else, or a lamp row plus context. A value line plus a control needs 24 + 8 + 48 = 80 and does not fit: put the value inside the control row (stepper, value, stepper) or offer the type at M.
- Micro trend: 132 x 52 (2.5:1), right-aligned, spanning the hero line box and the context slot (y = 32 to 84), so both columns end on one line. The hero and the context line or strip live in the left column (content width - 148: 164px at 336, 110px at 282). The trend shows only when history exists, the pane is at least 264px wide and the hero fits the left column. Line and band only at this size.
- No flex slot at S. One context element only: a context line or a range strip, not both.

### 4.5 M: regular pane, 216px tall

```
M, 336 x 216

   0 +-----------------------------------------------------------------+
   8 |  [ic] BOILER PRESSURE ................................ [glyph]  |  header row     20
  28 |  head gap                                                       |                  8
  36 |  14.2 psi                                                       |  hero line box  44
  80 |  gap                                                            |                  4
  84 |  |------[#######v#######]--------|    range strip or line       |  context        16
 100 |  group gap                                                      |                 16
 116 |  flex slot: trend, rows, attributes or the graphic              |                 88
     |  (40 when a 32px footer and its 16px gap follow)                |
 204 |  bottom inset                                                   |                 12
 216 +-----------------------------------------------------------------+
```

- Body: 216 - 8 - 20 - 8 - 12 = **168px**. With a footer on fine pointers: flex 116 to 156, gap, footer 172 to 204.
- With a footer on coarse pointers (footer 48): flex 116 to 140 (24px), gap, footer 156 to 204. That is under the 28px trend minimum of 7.3, so on a tablet in the desktop profile an M pane with a footer shows context but no trend. The phone keeps 32px there and the wall has no flex slot at all (frame table in 4.6).
- With the labeled range strip (32) in the context slot, the flex slot is 72 (24 with a footer).
- A gauge, ring, compass or sun arc uses the whole body as its slot and centers inside it; its center value is the hero.
- Rows: seven 24px rows, eight 20px rows or four two-line rows (160 of 168).
- Weather at M: hero with its sky, context line (the chance of rain today when there is one to speak of, then the high and low), then as many days of forecast as the width holds. Wind and humidity are in the header, where a climate pane has its humidity, each only when it fits whole. A short pane leaves them to its details. Four readings in the line under one number were a paragraph (7.1: two at most). The rows of figures return at T and at L.

### 4.6 T and XL: tall panes, 328px. W and L: wide panes

```
T (336 x 328) and XL (680 x 328)

   8   header row                                   20
  28   head gap                                      8
  36   hero line box                                56
  92   gap                                           4
  96   context                                      16
 112   group gap                                    16
 128   flex slot                                   188   (140 with a footer, 124 on coarse pointers)
 316   bottom inset                                 12
 328
```

Body: 328 - 8 - 20 - 8 - 12 = **280px**. Rows: eleven 24px rows plus "+N more", or fourteen 20px rows, or seven two-line rows. With the labeled range strip (32) the flex slot is 172 (124 with a footer).

```
W (680 x 104): hero plus chart

 x=0  12               212  228                                 668  680
   0 +-----------------------------------------------------------------+
   8 |  [ic] POWER NOW ...................................... [glyph]  |
  32 |  2.40 kW         | 16 |  trend 440 x 64: band, limits, end dot  |
  68 |  +0.3 vs 24 h    |    |                                         |
  96 |                                                                 |
 104 +-----------------------------------------------------------------+
        primary column: sized to content, minimum 200

L (680 x 216): same columns. Hero line box 44 at y = 36. Flex column runs
y = 36 to 204 (168 tall), or to 156 when a full-width footer sits at 172 to 204.
```

```
Two-up content in W, L, XL (two lists, two stat blocks)

 x=0  12                    324     340     356                 668  680
      |  column A, 312        |  16  |  16  |  column B, 312      |
                                     ^ 1px hairline, --line-divider

12-wide panes use four 312px columns at x = 12, 356, 700 and 1044.
```

Two layouts cover every wide pane:

1. **Hero plus chart.** The primary column is sized to its content with a 200px minimum, a 16px gap follows, and the flex column takes the rest. No claim that the split lines up with the page.
2. **True two-up.** Columns are one cell wide (312px at the 1368 grid) with a 32px gap (inset + gutter + inset: `--col-gap-split`, which is 24 in the phone profile) and a hairline on the centerline. Each column then has the same content box as the S panes above and below it, so internal structure and page gutters form one grid. A near miss is worse than a clear miss, which is why the gap is 32 and not 16.

This replaces the `2fr 3fr` split in `pane-evaluation.md` 5.5.

**Frames per device.** The diagrams above are the desktop frame on a fine pointer. The same slots on every profile, in base px (TV in effective px). Flex figures are without a footer, then with one in parentheses.

| Profile | Header | Hero S / M / T | Context | Bodies S / M / T | Short pane | M flex | T flex |
|---|---|---|---|---|---|---|---|
| desktop, fine pointer | 20 | 32 / 44 / 56 | 16 | 64 / 168 / 280 | hero + context, 12 spare | 88 (40) | 188 (140) |
| desktop, coarse pointer (a tablet with no profile) | 20 | 32 / 44 / 56 | 16 | 64 / 168 / 280 | hero + context, 12 spare | 88 (24) | 188 (124) |
| wall | 20 | 44 / 64 / 80 | 16 | 64 / 168 / 280 | hero + context, 0 spare | 68 (none: 4px remain) | 164 (100) |
| phone | 20 | 32 / 36 / 44 | 16 | 64 / 168 / 280 | hero + context, 12 spare | 96 (32) | 200 (136) |
| tv | 24 | 36 / 56 / 72 | 20 | 60 / 164 / 276 | hero + context, 0 spare | 68 | 164 (no footers on TV) |

- Worked wall M: header 8 to 28, gap 8, hero 36 to 100, gap 4, context 104 to 120, group gap 16, flex 136 to 204. A 48px footer and its 16px gap take all but 4px of that, so a wall M pane with a footer is hero, context and the control row. A wall pane that needs a trend and a control is T, where 100px remain: room for two 48px rows.
- Worked TV short: 8 + 24 + 4 + 36 + 4 + 20 + 8 = 104. TV bodies are 4px shorter than the others because the header row is 24.
- Any trend under 28px tall is dropped (7.3), which removes it from M panes with a footer on a coarse-pointer desktop tablet (24) and keeps it on the phone (32).
- The registry reads offered sizes from this table per profile and pointer class, not from the desktop diagrams.

### 4.7 Baselines across a band

A band reads as one instrument panel when the eye can run along it. Box tops are not enough; baselines must agree ([A List Apart][ala-type]).

- Every header row is 20px, so every label cap line sits about 14px and every label baseline about 23px below the pane top.
- The primary row has the height of the class's hero step even when the number inside is the 32px size (multi-part panes) or a state word, and every item in it sits on one strut baseline. `align-items: baseline` alone does not do that: a 32px number alone in a 44 or 56px row rides to the top, about 10 and 21px above its neighbors' baseline, and a state word in the display face (baseline at 0.90em, against about 0.87em for the mono) lands a pixel or two low. A zero-width strut set in the mono at the hero step fixes both:

```css
/* Shared primary baseline. Notes to self: the strut is an empty flex item set in
   the mono at the class hero step. Baseline alignment then pins every item (a
   32px number, a state word, a unit) to the strut's baseline, whatever its own
   size or face. The strut IS a flex item, so never put `gap` on this row: space
   items with margins (the unit uses --unit-gap). */
.tile__primary { display: flex; align-items: baseline; height: var(--hero-step); }
.tile__primary::before {
  content: '\200b';
  width: 0;
  font: 400 var(--hero-step)/1 var(--font-mono);
}
.tile__primary > .lamp,
.tile__primary > .annunciator { align-self: center; }
```

Every primary number and word in a band then shares one baseline: about y = 60 in short panes, 74 in regular and 85 in tall with IBM Plex Mono, whose baseline sits at 0.875 of the line box (JetBrains Mono: 0.86, about a pixel higher; verify in the browser).
- The lamp is 32px in short panes and 36px above, centered in the primary row (7.6), so the context line sits at one y across a band of hero panes and lamp panes: 68 in short panes, 84 in regular.
- What stands beside the lamp may change from 60% to OFF; the row keeps its height, so the lamp never moves under the finger that pressed it.
- Footers end on the bottom inset in every pane that has one, so controls in a band share a bottom line.
- A missing value keeps the hero's box (7.8), so nothing moves between normal and unavailable.

### 4.8 Rows, columns and cells

| Row | Pitch | For |
|---|---|---|
| Compact | 20 | a 12px caps tag with a 14px value: status lists, stat rows |
| Body | 24 | one-line sentence rows: notifications, todo |
| Two-line | 40 (44 on wall and phone) | a 12 / 16 meta line (date and time) directly on a 14 / 20 title, 4px below: calendar and other dated lists, and notifications in panes under 280px wide |
| Large | 32 | avatar rows; rows that are tap targets on fine pointers |
| Touch | 48, coarse pointers only | rows that are tap targets |

- Rows never stretch. Extra height shows more whole rows, then a "+N more" line, then leftover at the bottom. No partial rows and no inner scrollbars. The line costs its own 20px and not a row of 40. Where there is room for two rows, or for one and the line, there are two rows. No row goes without a word: where there is no line for "+N more" the header says it, except under a number that has counted them all already ("6 left").
- The weeks of a calendar sheet are rows: 24px, or 20 where those do not fit, and then fewer weeks. Today stands on `--ink-track`. The day it is about is a `--status-active` outline over the 24% tint, never the solid sky of something that is on: nothing runs on the 16th.
- A label and its state stay within one glance. A list never runs a row across a wide pane: panes wider than one cell lay rows out in cell-width columns with the 32px split, one column per cell of pane width ([NN/g proximity][nng-proximity]).
- Numerals are right-aligned on a shared edge with one decimal count per column, in a value column sized in `ch` for the widest expected reading, so 9.8 turning into 10.1 moves nothing. The unit gets its own left-aligned column ([Smith and Mosier][smith-mosier]; [A List Apart][ala-tables]).
- Dividers: none between rows of 24px or less in a cell-width column; otherwise 1px `--line-divider`. No zebra striping.
- Dated lists use the two-line row. A one-line calendar row ("Thu, May 14", "3:00 PM" in 14px mono, then the title) is about 254px: it fits 312 but runs 36px over at 242 and 95px over at 175, and at M four one-line events fill 96 of 168 and leave 43% of the body empty. Two-line counts: S holds 1 row plus "+N more" (56 of 64), M holds 4 (160 of 168), T holds 7 (280 of 280). At 242 and 175 both lines fit (meta about 130px, title about 110px).
- Two primitives carry every stat. **Stat cell**: label line box directly on value line box; value 14 / 20 in short panes (cell 36 tall, minimum 60 wide; four across fit 312, three fit 218, two fit 159) and 20 / 24 from regular up (cell 40 tall, minimum 72 wide; three across fit 312, so four attributes take two rows). Column gap 16 everywhere (`--col-gap`), row gap 8. **Tag row**: label left, value right-aligned, one 20px row. Every live value keeps its label; reclaim a line by putting the tag inline, never by deleting it.
- A column of tag rows needs a block under or beside it that ends at the same edge. An L pane without a chart has none, so its figures are stat cells in a row from the left (136px at most each). Two short pairs beside each other (brood and humidity of a hive) keep each value 8px behind its own label: pushed to the edges, the value stands nearer to the next label than to its own.
- At S, up to three stats use tag rows (3 x 20 = 60 of 64). A stat row at S carries a context line under it (36 + 4 + 16 = 56); alone it would leave 28px and put its value baseline 3px off the neighboring hero baseline.

### 4.9 Section header, gutter, page margins, top bar

```
   previous band
   ------------------------------------------------------  gutter 8
   +-- section header row, 48 -----------------------------------------+
   |  empty                                                         24 |
   |  ENERGY  ------------------------------------  [glyph] 1 warning  |  title line box 20, x = 12; rule on its center line
   |  gap                                                            4 |
   +-------------------------------------------------------------------+
   ------------------------------------------------------  gutter 8
   first band of the section
```

- **Section header.** The 48px grid row stays: 24 empty, a 20px title line box, 4 below. Title 16 / 20 caps, 0.12em, `--on-surface-variant`, hung at `--pane-inset-x` (12; 8 on the phone) on the pane content edge. The one neutral 1px `--line-control` rule sits on the title's vertical center line: it starts 12px after the title and runs to the right edge, stopping 12px before the rollup when one shows. That is the engraved group line of a physical panel, at no extra height. It puts the rule 22px above the pane edges below; a rule under the title sat 8px above a full row of pane top edges of nearly the same strength (12% against 8%), and two parallel hairlines 8px apart read as a tramline. It also binds the title to its own band: 32px of space above the title's line box (40 to 44 from the content of the band above) against 12 below (20 to the first label). A rollup (worst priority glyph plus a count with its noun) appears at the right only when something in the section is abnormal.
- **No holes.** Where a page is reflowed to 6 or 4 columns, a pane without a neighbor takes the whole width. Half a row of nothing in the middle of a closed grid looks like a pane that failed to load.
- **Gutter.** 8px on every device. It is also the budget for focus rings, so it never shrinks.
- **Across panes.** Content to content is 24px vertically (8 + 8 + 8; 28 under regular and tall panes) and 32px horizontally (12 + 8 + 12). That stays larger than any designed gap inside a pane, which is the invariant that makes a pane read as one group ([NN/g common region][nng-region]; the "padding must not exceed the gutter" rule has no primary source and is not adopted).
- **Page.** Margin `clamp(16px, (container width - 1248px) / 2, 24px)`: 16px up to a 1280px container, 24px from 1296px, and the grid holds at 1248px in between, so the grid never shrinks as the window grows. 16px above the first row; 32px at the bottom (plus 80px in edit mode for the dock). Maximum grid width 1368px ([Primer][primer-layout]).

```
   +-- top bar, 48: calm -----------------------------------------------------------------------+
   |  REALM   OVERVIEW  ENERGY  COMFORT  SECURITY        NO ALARMS                      EDIT    |
   +--------------------------------------------------------------------------------------------+
   +-- top bar, 48: two alarms, Home Assistant disconnected ------------------------------------+
   |  REALM   OVERVIEW  ENERGY  COMFORT  SECURITY        [#] 1  [^] 2   [^] OFFLINE      EDIT   |
   +--------------------------------------------------------------------------------------------+
      brand   tabs, 14px caps                            alarm summary  connection        edit
      (opens the device menu, 10.5)                      (one button)   (empty when connected)
```

- **Top bar.** 48px, on the page tone so chrome recedes behind the panes, with a 1px `--line-divider` under it. Fixed order: brand, tabs, alarm summary, connection, edit. The brand mark opens the device menu (10.5). The alarm summary and the connection slot reserve their widths so the bar never shifts. With no alarms the summary is the muted words NO ALARMS and the bar holds no amber or red (7.7). Connected shows nothing. Disconnected shows the Priority 2 glyph and the word OFFLINE in the connection slot, and the banner of 7.8 appears under the bar; a dot that only changes color is a color-only code (V4) and leaves a frozen screen looking live. In Home Assistant's narrow layout, or with its sidebar set to always hidden, a menu button comes first: Home Assistant leaves it to the panel, and on a phone it is the only way out. Same x as the brand, hit area `--touch-min`, no stroke. Up to 480px it takes the brand's place. This assumes the merged bar of `pane-evaluation.md` D6 (**OWNER**); if the tab row stays separate it gets no bottom border where a section rule follows it.
- **Overview budget on a 1440 x 900 laptop:** 48 + 16 + header 56 + band 112 + band 224 + band 216 = 672px, or 728 with a second section header. That fits the roughly 770 to 790px a normal browser window leaves (verify inside Home Assistant). The 328px band belongs to kiosk wall and TV boards.

---


## 5. Surfaces, borders, radius, elevation, focus and selection

### 5.1 Surface roles

All six surface hexes stay. They get fixed roles, and component CSS uses only the role names. Lighter means closer ([Material][mcu-spec], [Atlassian][atlassian-elevation], [Carbon][carbon-color]).

| Role | Token | Aliases | Hex | Used for |
|---|---|---|---|---|
| Well | `--bg-well` | `--surface-container-lowest` | `#0a0c0f` | trend plot areas from regular height up (the recorder window), tank and vessel cavities, camera letterbox, text inputs inside panes. Never around a hero numeral |
| Page | `--bg-page` | `--surface` | `#0d0f12` | page, top bar, tab row |
| Pane | `--bg-pane` | `--surface-container-low` | `#14171b` | every pane |
| Control | `--bg-control` | `--surface-container` | `#1a1d22` | buttons, segments, steppers on a pane |
| Control, hover | `--bg-control-hover` | `--surface-container-high` | `#20242a` | |
| Control, pressed or selected | `--bg-control-pressed` | `--surface-container-highest` | `#272b32` | |
| Overlay | `--bg-overlay` | `--surface-container-high` | `#20242a` | the panel and the windows of edit mode, menu, toast, tooltip, edit dock. The details of a pane stay on the tone of the pane: what is in them was made for it |
| Control on an overlay | `--bg-overlay-control` | `--surface-container-highest` | `#272b32` | buttons inside overlays |
| Control on an overlay, hover and pressed | `--bg-overlay-hover` | 6% `--on-surface` over it | `#32363d` | |
| Track | `--ink-track` | `--surface-container-highest` | `#272b32` | gauge, bar, slider and strip tracks |

- The top bar moves from `--surface-container` to the page tone, so panes are the lightest large areas on screen and chrome recedes.
- A child is never darker than its parent unless it is a well. A well never sits directly on the page (1.02:1). Against the pane a well is only 1.09:1, a quiet recess and not a box; check that it survives on the wall tablet. At most two raised levels inside a pane: the pane, then a control.
- One tone step is about 1.07:1. A control fill on a pane is 1.06:1, so the fill does not make anything look pressable; the stroke and the label do. Do not fix this later with shadows.
- On an overlay `--bg-control` and its hover and pressed tones are set one step higher in one place (`editor/popover.css`), so the buttons of the panes can be used there as they are. The pictures of panes set them back.
- An overlay is two steps above a pane (1.15:1) plus a `--line-control` edge. A scrim of 60% black behind modal overlays does the rest.

### 5.2 Lines

Three hairline strengths and one stroke replace about ten literal white-alpha levels.

| Token | Value | On the pane | Used for |
|---|---|---|---|
| `--line-divider` | `rgba(255,255,255,0.06)` | 1.17:1 | dividers inside a pane, split hairline, top bar underline |
| `--line-edge` | `rgba(255,255,255,0.08)` | 1.25:1 (1.33:1 against the page) | pane perimeter |
| `--line-control` | `rgba(255,255,255,0.12)` | 1.41:1 | section rule, overlay perimeter, dividers between segments |
| `--line-required` | `var(--stroke-faint)`, `#6b7791` | 4.00:1 | anything that must reach 3:1: control outlines, the lamp when off, checkbox, toggle-off track, empty input; and instrument ink: vessel outlines, limit lines and ticks |

- **A 1px solid `--line-required` outline around a labeled rectangle means pressable.** Instrument drawings (vessel outlines at 2px, rings at 1.5px, limit lines, ticks, glyph outlines) may use the same ink. No other static rectangle gets one. This is what separates controls from status at a glance ([WCAG 1.4.11][wcag-nontext]; [NN/g][nng-flat]).
- **One line-style rule** (V6). A solid line is configured, confirmed or measured. A static dashed line is unconfirmed, estimated or learned. Moving dashes are flow, and become arrows when motion is off. A dash is never decoration, and a configured limit is never dashed: a learned band and a configured limit in the same plot must not look alike.
- One separation mechanism per boundary. Panes use tone plus edge. Wells use tone only. Rows use space or a divider, never both. No bordered box inside a bordered box: the pane is the only enclosure, and inner groups use space or a hairline.
- Neutral lines are always 1px. Two pixels and thicker are reserved for status, focus and selection.
- The pane edge stays. Pane against page is only 1.07:1, so the hairline is what defines a pane on a TV or a tablet in daylight, and it is part of the instrument look.
- Gauge and ring tracks stay at `#272b32`. A 3:1 track would drop the value arc's contrast against it from about 5:1 to under 2:1, and the value is also shown as text.

### 5.3 Radius

| Token | Today | New | Used for |
|---|---|---|---|
| `--radius-sm` | 3px | **2px** | controls, tags, wells, lamps, instrument corners, strip tracks |
| `--radius-md` | 6px | **4px** | panes |
| `--radius-lg` | 10px | **8px** | windows, faceplate, the panel on a phone, toast, menu, edit dock |

An inner shape is always sharper than its container, and nothing inside a pane repeats the pane's radius ([Cloud Four][cloudfour-radius]). Today the thermostat well and the modal both use the pane's 6px, which is the soft card look. Circles are exempt. Replace the 39 literal 2px and 3px radii with the small token. The sharper set is the more instrument-like one; the nesting rule matters more than the numbers, so reverting to 3, 6, 10 is a three-line change if the owner prefers the softer corners. **OWNER** (look change, low risk).

### 5.4 Elevation

- Tone plus line carries depth. One shadow token, `--shadow-overlay: 0 8px 24px rgba(0,0,0,0.5)`, is allowed on floating overlays as a bonus; nothing depends on it.
- No blur and no glow anywhere: not on status dots, not on the connection dot, not behind placeholders, not on alarm rings. Rings are solid outlines so glyph shapes stay readable.
- No gradient backgrounds. A gradient is allowed only when it encodes a quantity (a color-temperature slider track) or solves overflow (a 24px fade from the pane color on clipped prose).
- `color-scheme: dark` on `:host`, so native selects, scrollbars and pickers render dark. Nothing in the chrome is brighter than `--on-surface`; the light gray native highlight in the entity list is restyled with the overlay tone and the accent bar.

Sources: [Opto 22][opto22] (2D, no gradients, no 3D); [Few][few-color]; [Atlassian][atlassian-elevation]; [Apple HIG, dark mode][apple-dark].

### 5.5 Interaction states

One recipe for every interactive surface ([Carbon][carbon-color]; [Material state tokens][material-state]).

| State | Treatment |
|---|---|
| Rest | role tone; controls carry the `--line-required` stroke |
| Hover | one tone up. Only inside `@media (hover: hover)` and never on the wall or TV profile; all 73 existing `:hover` rules move there |
| Pressed | two tones up on the pressed element only. No whole-pane nudge: a 1px shift re-rasterizes dense text |
| Selected option | 2px accent bar along the bottom edge inside the control, label `--on-surface`, pressed tone. Unselected labels are muted. Never a hue-only difference |
| Disabled | 50% opacity, no hover |
| Dragging (edit) | overlay tone, 2px accent outline, 92% opacity |

Unavailable, Unmapped and Offline are information, not disabled states: they keep readable text and their own coding (7.8).

### 5.6 Focus

One ring everywhere, drawn with `outline` so forced-colors modes keep it.

```css
/* One focus ring for the whole shadow root. Notes to self: outline, not box-shadow.
   Outset 2px on panes and overlay controls (ring plus offset is 4px, inside the 8px
   gutter). Controls inside a pane body go inset because .tile__body clips. */
:where(a, button, input, select, textarea, [role='button'], [tabindex]):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.tile__body :focus-visible, .tile__footer :focus-visible { outline-offset: -2px; }
/* Over imagery (camera, radar) add a dark under-ring so the indicator is two-color. */
.on-image:focus-visible { box-shadow: 0 0 0 4px var(--bg-well); }
```

- Accent on the pane is 9.95:1 and on the page 10.62:1. The target is WCAG AA (a visible indicator at 3:1); the AAA area rule needs about 3px when the ring is inset ([WCAG 2.4.13][wcag-focus]; [C40][wcag-c40]).
- A list cuts what hangs out of it, so its slot has 4px of room for the ring around the rows and the switches at its edge.
- The four inputs that set `outline: none` get the same ring. No transition on the ring.
- Dialogs, sheets and faceplates: focus moves in on open, Tab cycles inside, Esc closes, focus returns to the opener, and the page behind is `inert` (a dim backdrop alone does not stop focus inside a shadow root). Initial focus goes to the safe button (Cancel, or the code field where one is asked for). The execute button ignores presses for its first 300ms, and an Enter still held from the press that opened the window does nothing ([W3C APG][apg-dialog]).

### 5.7 Selection

- **A selected option** in view mode is the 2px accent bar of 5.5.
- **A selected pane** in edit mode is an inset 2px accent outline with its grips (9.2). Focus is outset and selection is inset, so the two can show on one pane at once.
- **Gutter budget.** The focus ring uses 4px of the 8px gutter. The alarm edge and the selection outline are drawn inside the pane, so two neighbors never fight over the gutter.

### 5.8 Tokens

```css
:host {
  /* Surface roles. Notes to self: component CSS uses these names only. Lighter
     means closer. A control on a pane is one step up (1.06:1), which is too
     little to read as pressable on its own: the stroke and the label do that. */
  --bg-well: var(--surface-container-lowest);
  --bg-page: var(--surface);
  --bg-pane: var(--surface-container-low);
  --bg-control: var(--surface-container);
  --bg-control-hover: var(--surface-container-high);
  --bg-control-pressed: var(--surface-container-highest);
  --bg-overlay: var(--surface-container-high);
  --bg-overlay-control: var(--surface-container-highest);
  --bg-overlay-hover: color-mix(in srgb, var(--on-surface) 6%, var(--bg-overlay-control));

  /* Lines. Three hairlines and one stroke. A solid --line-required stroke means
     "you can press this"; never put it on something static. */
  --stroke-faint: #6b7791;                 /* today's --on-surface-faint, non-text only from now on */
  --line-divider: rgba(255, 255, 255, 0.06);
  --line-edge: rgba(255, 255, 255, 0.08);
  --line-control: rgba(255, 255, 255, 0.12);
  --line-required: var(--stroke-faint);
  --border-subtle: 1px solid var(--line-divider);   /* existing names keep working */
  --border-strong: 1px solid var(--line-control);

  /* Radii: inner always sharper than outer. */
  --radius-sm: 2px;
  --radius-md: 4px;
  --radius-lg: 8px;

  --shadow-overlay: 0 8px 24px rgba(0, 0, 0, 0.5);  /* a bonus on floating overlays, nothing depends on it */
  --scrim: rgba(0, 0, 0, 0.6);
  color-scheme: dark;
}
```

Wall and TV profiles move each hairline up one strength (8, 12, 16% on the wall; 12, 16, 24% on TV). Verify on the panels. The High contrast setting of the device menu (10.5) applies the wall step on any profile.

### 5.9 Names and roles

Everything above is visual. This is what a screen reader, a switch or speech input gets.

- Each pane is a group whose accessible name is label, value, unit and state in words: "Boiler pressure, 14.2 psi, normal".
- Glyphs are `aria-hidden` and paired with visually hidden text: "Priority 1 alarm, unacknowledged"; "unavailable for 3 hours" for the two dashes in a hero.
- One polite live region in the top bar announces alarm start, acknowledge and clear, and the loss and return of the Home Assistant connection. Live values are never live regions.
- The lamp is a button with `aria-pressed`. A segmented control is a radiogroup. A slider exposes `aria-valuetext` with the unit. The armed state announces "Armed, 10 seconds".
- The alarm summary in the top bar is one button with one name, for example "Alarms: 1 critical, 2 warnings".
- Single-character shortcuts can be switched off (9.2), which [WCAG 2.1.4][wcag-keys] requires.

---

## 6. Color application rules

Every palette hex stays. The rules below change where each color is spent. The measured problem: `--status-ok` green is 7.89:1 on the pane, louder than labels at 6.03:1, and it sits on 10 of 36 Showcase panes while two real alarms wait below the fold.

### 6.1 The color contract

Six coded meanings, one row each. A new meaning must replace a row or use shape or line style. Put this table at the top of `tokens.css` and lint for status tokens used outside their allowed components ([Hollifield][isa-hmi]; [Astro][astro-status]; [Few][few-color]).

| Hue | Token | Its one meaning | Forms it may take | Never |
|---|---|---|---|---|
| Red `#f87171` | `--status-alarm` | Priority 1: act now | status tab, pane edge, pane tint (12% and 24%), P1 glyph, annunciator window, instrument fill or trace segment beyond the alarm limit | text; recording, running or any state with no action; edit chrome |
| Amber `#f59e0b` | `--status-warn` | Priority 2: look soon | status tab, P2 glyph, annunciator window, instrument fill or trace segment beyond the warn limit. Three domain uses are kept: the heat mode glyph in thermostats, the solar series in energy graphics and the sun glyph and arc (`--series-sun`, `--series-light`) | text; edit mode; upload; section rules |
| Sky `#0ea5e9` | `--status-active` (today's `--status-info`), aliased by `--fill-normal` and `--series-1` | Live process: something is on, flowing or at a level | instrument fills with no limits configured, tank liquid, a lit lamp (solid), toggle-on track, slider fill, the cool mode glyph, the default single series | anything that means "press here"; selected state; section rules |
| Cyan `#22d3ee` | `--accent`, aliased by `--edit` | The operator: what you can touch and what you asked for | focus ring, selected-option bar, the one primary button, setpoint tick, requested value, pending outline, edit mode chrome | read-only data (calendar times, heatmap cells); decoration |
| Green `#22c55e` | `--status-ok`, aliased by `--fill-in-band` | Confirmed good | the 600ms confirmation mark after a device confirms a command; a gauge, bar or ring fill whose configured limits are met; the battery series in energy graphics | chrome, text, tags, pane edges, header icons; a resting pane state; panes with no rule; buttons; ages |
| Slate `#64748b` | `--status-stale` | Data not trusted | the dashed pane edge | text; icons (3.78:1 is too weak for either) |

- **Sky and cyan are 11 degrees of hue apart and read as one blue unless adjacent, so form carries the meaning.** Blue as a 2px line, an outline or the single filled button is the operator. Blue as a fill or a lit glyph is the process.
- **Tolerated exception:** inside the Energy and Sankey plot areas cyan is the Home series, because the owner likes those charts as they are. Do not extend it.
- **Violet is not admitted.** `pane-evaluation.md` D10 proposed `#a78bfa` for upload; purple means overridden in Niagara, and a sky trace mirrored below zero plus neutral arrows does the job with no new hex. **OWNER.**
- **`--fill-normal` is sky and `--fill-in-band` is green.** `--fill-normal` is the fill for values with no limits configured, and for tank liquid, which is the commodity itself (its limits are drawn as scale marks). Where a gauge arc, a bullet bar or a ring has configured limits and the value is inside them, the fill is `--fill-in-band: var(--status-ok)`. A fill that is in band because a limit was evaluated carries information a plain level does not. It also keeps the green, sky and amber variety the owner said he likes, inside the instruments, while the chrome stays neutral: after V1, slate plus one blue on every resting instrument would be the stock palette of every dark developer dashboard. Color-blind safety does not rest on the fill, because an out-of-band value always adds the tab, the glyph and words. **OWNER** picks from a side-by-side Showcase preview on Gauge, Tank and UPS: this default against all-sky fills. The fallback is one line: point `--fill-in-band` at `--status-active`.

### 6.2 Status channels

Text never takes a status color. Color lives in shapes: the tab, the edge, the glyph, instrument fills and trace segments. Small colored text is the weakest mark on a dark page (alarm red text on its tint is 5.5:1), and color is hard to identify on thin marks ([Few][few-color]; [Okabe and Ito][okabe-ito]).

| State | Status tab | Pane edge | Pane fill | Header indicator | Header icon | Body | Motion |
|---|---|---|---|---|---|---|---|
| Normal, idle, evaluated ok | none | solid `--line-edge` | pane | state word or nothing | label color | value in `--on-surface` | none |
| Active (on, running, heating) | none | solid | pane | state word in `--on-surface` | label color; the lamp is lit in controllable panes | value | data-bound loop allowed |
| Priority 3, advisory | none | solid | pane | outlined diamond with a mark, in `--on-surface-variant` | label color | plain words | none |
| Priority 2, warning | 4px amber | solid | pane | filled amber triangle with a mark | amber | plain words and time in state | none |
| Priority 1, unacknowledged | 4px red | 1px red, blinks between 100% and 30% | `--status-alarm-bg-strong` (24% red, composites to `#4b2d30`), steady | filled red square with a mark, blinks | red | plain words and time in state; label and meta lift to `--on-surface-variant` (6.38:1 on the tint; muted would be 4.10:1) | 1 Hz, at most 60s |
| Priority 1, acknowledged | 4px red | 1px red at 30% (`--status-alarm-border`) | `--status-alarm-bg` (12% red, `#2f2225`; `--on-surface` is 12.38:1 and muted 5.11:1 on it) | filled red square with a mark, steady | red | plain words and time in state | none |
| Priority 1, cleared and unseen | none | solid | pane | hollow square, red outline | label color | "Cleared 08:42" in muted; expires after 24 h | none |
| Stale | none | 1px dashed `--status-stale` | pane | clock glyph and age, muted | label color | last value in muted | none |
| Offline, unavailable | none | 1px dashed | pane | slashed-circle glyph and age, muted | label color | two dashes at hero size, muted | none |
| Needs setup, demo | none | 1px dashed | pane | `SETUP` or `DEMO` tag | label color | two dashes and one status line | none |
| Command pending | none | solid | pane | `PENDING` tag | label color | dashed accent outline on the control | none |
| Home Assistant disconnected (7.8) | none | 1px dashed, every pane | pane | none per pane; the banner and the top bar carry it | label color | last value in muted | none |

- **Status tab.** A 4px bar covering the pane's left edge, inset 4px from top and bottom so it stops where the 4px corner curve starts and reads as an annunciator tab. One width for both priorities: a 1px difference cannot be judged without a neighbor to compare. It is a pseudo-element with no layout width. A tab means the process is abnormal, and only that. Stale data is not a process state, so it gets the dashed edge and no tab.
- **Alarm edge.** The pane's existing 1px border changes color, so nothing shifts. Enclosure is the alarm's shape.
- **Alarm tint.** An active Priority 1 tints the whole pane: 24% while unacknowledged, 12% once acknowledged, gone when the condition clears. The fill never blinks; only the glyph and the edge do. Without it, the biggest and brightest thing in an alarmed pane is the white hero word, exactly as in a healthy pane, and the red ink is about 1,300 of 35,000 px2: a thin tab, a 1px edge and a glyph that is 3 to 4mm on a 10in wall tablet, up to 290px from the words it explains. Color is hard to identify on thin marks, and the wall tablet is the family's main screen. The tint is what lets a leak pane be found from across a kitchen, and 6.5 already allows tints on broad areas. Red marks stay above 3:1 on both tints (4.42:1 on the 24%, 5.52:1 on the 12%). The ladder: Priority 2 is a tab; Priority 1 acknowledged is a tab, a 30% edge and a 12% tint; Priority 1 unacknowledged is a tab, a full edge, a 24% tint and the blink. **OWNER** (look change): preview on the wall tablet. The fallback is one step quieter: 12% while unacknowledged and no tint once acknowledged.
- **Over, in a list.** The log of the house (7.5) has the hollow shapes in its rows and its headline: the outlined square for an alarm that has cleared, the outlined triangle for a warning, the text of the row in `--on-surface-variant`. The line under the headline is "Ongoing since 4:19 PM" or "Cleared 4:19 PM, after 3 min".
- **Only Priority 1 blinks.** Priority 2 appears steady. Motion is the scarcest signal on an always-on wall screen ([Few][few-dash]).
- **ok is never painted on chrome.** No rule means idle. An evaluated ok shows no tab, a neutral icon and no tag; the one place it shows is an in-band instrument fill (6.1). Liveness shows through live values, trend end dots and data age.
- **Narrow panes** (under 200px) keep the indicator glyph and hide the header icon and meta text.

```css
/* Status tab. Notes to self: pseudo-element, so the tab takes no layout width and
   the content's left edge stays at 12px in every state. An absolutely positioned
   pseudo-element is placed from the PADDING box, inside the 1px border, so the
   offsets subtract the border: the tab then covers the pane's outer edge and
   spans y = 4 to height - 4, clear of the 4px corner curve. This needs .tile to
   stay overflow: visible (it would clip at the padding box); .tile__body clips.
   Tab = process abnormal, nothing else. */
.tile--warn::before,
.tile--alarm::before {
  content: '';
  position: absolute;
  left: calc(-1 * var(--pane-border-w));
  top: calc(4px - var(--pane-border-w));
  bottom: calc(4px - var(--pane-border-w));
  width: 4px;
  background: var(--status-warn);
}
.tile--alarm::before { background: var(--status-alarm); }
.tile--alarm { border-color: var(--status-alarm-border); }         /* acknowledged: steady 30% */
.tile--alarm.is-unacked { border-color: var(--status-alarm); }     /* blink keyframes in section 8 */
/* Alarm tint. A flat image layer (not a visual gradient), so the pane's own
   background-color stays put and the tint composites over it. Never animated. */
.tile--alarm { background-image: linear-gradient(var(--status-alarm-bg), var(--status-alarm-bg)); }
.tile--alarm.is-unacked { background-image: linear-gradient(var(--status-alarm-bg-strong), var(--status-alarm-bg-strong)); }
.tile--alarm.is-unacked :is(.tile__label, .tile__meta) { color: var(--on-surface-variant); }  /* muted is 4.10:1 on the 24% tint */
.tile--stale, .tile--offline, .tile--setup { border-style: dashed; border-color: var(--status-stale); }
```

### 6.3 Tags and state words

Today one boxed 10px mono pill carries states, counts, measurements, ages and raw enums, and it has the same shape as a control chip. It splits into three things, only one of which is boxed.

| Element | Look | Carries |
|---|---|---|
| Priority and quality glyphs | a shape, no box (7.7, 7.8) | abnormal process states; untrusted data |
| State word | plain 12px caps in the header, no box; `--on-surface` when active, `--on-surface-variant` when not. Never muted: muted is for static labels, and an inactive CLOSED in muted would be identical to the pane label at the other end of the row | normal enumerated states: CLOSED, IDLE, HEATING, STANDBY |
| Tag | 16px tall (the 11 / 16 line box, no vertical padding), `0 6px` padding, 2px radius, 11px caps in `--on-surface`, tinted fill, no border. It sits in the 20px header row with 2px above and below | operator and setup states only: PENDING, ARMED, SENT, HOLD on a 12% accent tint; DEMO, SETUP, SAMPLE on a neutral fill (white at 8%) |
| Meta | plain 12px muted sentence case | counts, measures, ages: "5 recent", "10.1 of 24 TB" |

- One indicator per pane, and the body never repeats it. If the hero is the state word, the header shows none.
- A tag is never taller than 16px and never hoverable. A stroked control is never shorter than 32px; glyph targets (the alarm glyph, the top-bar summary) are drawn smaller inside a `--touch-min` hit box. That height gap, plus the stroke rule, is what keeps status and buttons apart.
- Words that change meaning do not live in 11px type. The glyph carries urgency and the body carries the words.

### 6.4 Icons

- mdi paths only (as `pane-evaluation.md` R9). Header icons are 16px in the label color. They tint for Priority 1 and Priority 2 only.
- Controllable panes move the glyph out of the header into the lamp (7.6): off is the outline variant, on is the filled variant, so state is carried by shape as well as tint.
- Never draw an icon in `--status-stale`. Quality glyphs are muted.
- Illustrative glyphs (weather, sun, moon, compass) are data graphics: `--on-surface` or variant with at most one series color (the sun takes `--series-sun`), never a status token.
- One line weight across icons and equipment graphics: 2px outlines and 1px ticks with `vector-effect: non-scaling-stroke`, so a tank at T keeps the same line as a tank at S and the lamp glyph and a vehicle outline look like one kit ([Material icons][m1-icons]).

### 6.5 Charts

The owner likes the charts, and the numbers back him: every series hex clears 3:1 on the pane by a wide margin. The weak parts are the non-data ink and the semantics.

- Every chart color goes through `--series-*` tokens (as `pane-evaluation.md` G-TYPE-13). `--series-1`, the default single series, becomes sky so a plain trend stops implying "checked and fine". **OWNER**, bundled with the `--fill-normal` preview.
- Energy and Sankey keep their shapes and hues: correctness fixes and tokens, plus one cap. Ribbon and area fills are capped at 24% alpha (the `-bg-strong` role); node bars and strokes keep the full hex. Today's Sankey ribbons are about 250 x 190px of amber and blue at high alpha with solid 14px cyan node bars, and once the chrome is neutral they would outshout a Priority 1 pane in the next band. **OWNER**: he likes these charts, so preview the capped ribbons beside an alarmed pane before it ships; if he prefers today's ribbons they stay, as the one named exception to the tint rule below.
- At most three traces in a pane plot, one highlighted. The second channel is not dash, because dashes have a meaning (5.2): series 1 is 1.5px, series 2 is 1px with a direct end label, series 3 is 1px at 60% opacity. Panes too narrow for end labels (they need about 48px of right margin) draw one trace. Never pair a green and a red series. No color-only legend.
- Upload and download are mirrored about the zero line, download up and upload down, both solid sky; the arrows are neutral glyphs.
- Gridlines: 1px `--line-edge`, horizontal only, none in short panes, three in regular, four in tall. Axis line `--line-control`. Tick labels 11px variant in the display face.
- Limits and bands are neutral: band fill `rgba(255,255,255,0.06)`, limit lines 1px solid `--line-required` with the value labeled at the right end. The edge of a learned or estimated band is the only dashed line in a plot (`4 3`). Only the trace segment that leaves the band takes amber or red.
- **A bar begins at zero, a reading does not.** What is counted stands on zero, with a line there (1px `--line-control`) when some days are below it. A day of a temperature is a capsule from its lowest to its highest with the average as a 2px line in it, the bar of a day in the forecast standing up: fourteen days of a hive from zero were a wall.
- The color scale of a heat map runs over the finished days. Today counts from the moment it is the highest. Days that print the same are one color. Where the cells have their numbers there is no scale to explain, elsewhere the header has it in words ("8 to 20 in 28 d"). Under seven days it is no calendar but bars.
- Heat map cells run from 10 to 60% of the series color, the one ramp above the 24% cap. Every digit on it is the same light ink; ink that flips in mid scale was hardest to read exactly there. The highest cell is also bold with a lit top edge, so it is found without comparing blues.
- A line that belongs to the whole chart (the average of a bar chart) never crosses a printed number. Where every bar has its number, it is a mark at the edge of the plot.
- Two measures (degrees and percent) are two plots on one time axis, never two scales on one plot: where the line crosses a bar means nothing, and it asks to be read. A chart that prints its highest and lowest on the line needs no axis for them, and prints them nowhere else.
- Tooltips use the overlay role: value 12px `--on-surface`, label 11px variant.
- Saturation goes down as area goes up. Full hex on marks up to 4px thick, on glyphs and on one instrument fill per pane. Broad areas (plot fills, schedule blocks, ribbons, selected rows, an alarmed pane) use the 12% or 24% tint. No chrome area larger than a tag or the one primary button is a solid status or accent hex ([Few][few-color]; [Fire TV][firetv]). A lit lamp and the annunciator window of 7.7 are instrument fills, not chrome, and are exempt from the tint rule.

Sources: [WCAG 1.4.11][wcag-nontext]; [Carbon data visualization][carbon-dataviz]; [Okabe and Ito][okabe-ito].

### 6.6 Text tones, tints and tokens

Three text tones, not five.

| Tone | Token | On the pane | For |
|---|---|---|---|
| 1 | `--on-surface` `#e2e8f0` | 14.58:1 | live values, state words in their active state, numerals inside a context line, control labels, operator tags, the active tab |
| 2 | `--on-surface-variant` `#b0bcd0` | 9.37:1 | state words at rest, context lines, names, list text, prose, section headers, degree units, all 11px text |
| 3 | `--on-surface-muted` `#8a96ac` | 6.03:1 | static labels, units, meta, timestamps, at 12px or larger; stale and last-known values |

- `--on-surface-faint` `#6b7791` (4.00:1) stops being a text color. Its 36 text uses move up to muted; its hex lives on as `--stroke-faint`. `--on-surface-dim` `#4a5468` is non-text only (ghost skeletons).
- Do not add `--text-faint` `#808ca4` from `pane-evaluation.md` 5.6: it sits 1.13:1 from muted, a step nobody can see.
- Pane labels stay muted on desktop. That keeps the dim-static, bright-live separation that defines an HMI, and 6.03:1 passes AA for 12px semibold capitals. Wall, phone and TV lift labels and meta to variant (3.7), as does the High contrast setting (10.5).
- A state word is never muted. Muted on a value means one thing: the value is stale or last-known (7.8). A resting state (OFF, CLOSED, LOCKED) is good data and takes variant.
- Gate CI on WCAG 4.5:1 for every text token on every surface token, and report APCA alongside as a direction ([WCAG 1.4.3][wcag-contrast]; [APCA][apca]). Automated checks catch only part of the problem, so the wall tablet and TV get a human check too ([AIGA Design Educators][aiga-a11y]).

Each status hue has five derived roles and no other alphas.

```css
:host {
  /* Color contract (6.1). Notes to self: one meaning per hue. Before adding a use,
     find its row in the contract table. If there is no row, use shape or line
     style, not a new color. */
  --status-active: #0ea5e9;                       /* sky = live process. Today's --status-info, renamed. */
  --status-info: var(--status-active);            /* migration alias. Same direction as pane-evaluation 5.6. Never alias
                                                     the other way as well: the two would form a cycle and both go invalid. */
  --fill-normal: var(--status-active);            /* instrument fills with no limits configured; tank liquid */
  --fill-in-band: var(--status-ok);               /* gauge, bar and ring fills whose configured limits are met.
                                                     OWNER fallback (all-sky instruments): var(--status-active) */
  --edit: var(--accent);                          /* edit mode stops borrowing amber and green */
  --on-status: var(--surface-container-lowest);   /* marks and glyphs on a solid status fill: 7.08:1 on red, 9.12:1 on amber, 7.07:1 on sky */

  /* Derived roles per hue: solid (the hex), on-solid, bg 12%, bg-strong 24%, border 30%.
     -bg and -border exist today under the alarm, warn, ok and info names. Add
     -bg-strong and the active names. No other alphas on a status hue. */
  --status-alarm-bg-strong: rgba(248, 113, 113, 0.24);
  --status-warn-bg-strong: rgba(245, 158, 11, 0.24);
  --status-active-bg: rgba(14, 165, 233, 0.12);
  --status-info-bg: var(--status-active-bg);      /* migration alias */
  --status-active-border: rgba(14, 165, 233, 0.3);
  --status-info-border: var(--status-active-border);  /* migration alias */
  --status-active-bg-strong: rgba(14, 165, 233, 0.24);
  --accent-bg: rgba(34, 211, 238, 0.12);

  /* Context ink for instruments (section 7). */
  --ink-track: var(--surface-container-highest);  /* inactive tracks, 1.27:1 */
  --ink-band: var(--stroke-faint);                /* normal band on a strip: 3.16:1 against the track */
  --ink-band-area: rgba(255, 255, 255, 0.06);     /* normal band behind a trend */
  --ink-limit: var(--on-surface-variant);         /* 2px limit ticks */
  --ink-pointer: var(--on-surface);
  --ink-setpoint: var(--accent);

  /* Series. Same hexes as today except where noted. */
  --series-1: var(--status-active);   /* was green: a plain trend no longer implies ok */
  --series-grid: #0ea5e9;
  --series-solar: #f59e0b;
  --series-sun: #f59e0b;              /* sun glyph and sun arc (6.4). Kept from pane-evaluation 5.6. */
  --series-light: #f59e0b;            /* kept from pane-evaluation 5.6 */
  --series-battery: #22c55e;
  --series-home: #22d3ee;             /* tolerated exception inside Energy and Sankey only */
  --series-down: #0ea5e9;
  --series-up: #0ea5e9;               /* mirrored below zero; no violet */
}
```

**Calm-page test.** On a healthy Showcase page: no status tabs, no tinted panes, no tinted header icons, no tags, neutral section rules, no amber or red outside instrument plot areas, green only inside instrument plot areas, sky only in instruments, lit lamps and control fills, and no cyan except selected-option bars and a focus ring.

---


## 7. Data display patterns

### 7.1 The hero number with context

A number alone is the main reason panes feel incomplete: Outdoor Temp with no high or low, Fuel Oil with no days left, Boiler at 14.2 psi with no normal band, an ALARM with no duration. A bigger number alone does not fix that.

- One hero per pane, top-left on the hero step, unit attached on its baseline (degree units on its cap line, 3.6).
- Exactly one context element under it, chosen by data type. Never more than two context items for one number.
- The context line is live derived data, not a caption. It takes `--type-context`: words in `--on-surface-variant`, numerals in `--on-surface` at 600, so it reads one level under the hero and one level over the label.

| Data | Context element | Example |
|---|---|---|
| Measure with a configured band or limits | range strip (7.2) | Boiler 14.2 psi against 12 to 18 |
| Drifting measure with no band (temperature, power) | context line: today's high and low, or change against 24 h | "H 61 L 42 today", "+0.3 vs 24 h" |
| Depleting resource (tank, battery, filter) | projection | "~38 days at current burn" |
| Binary or enumerated state | time in state | "Open 12 min" |
| An amount per day (energy, water) | today so far, against what is usual by this time of the day. Yesterday until six in the morning, and for a net meter | "Usually 9.1 by now", "Yesterday 12.0" |
| Count, clock time | none. Cap the pane at S or W and leave the space alone | |

- Layers by size (V9): short is hero plus one context element, with a micro trend to the right when the pane is 264px or wider and the hero fits the left column (4.4). Regular adds one flex block (a trend, three or four rows, or attributes). Tall adds the trend with labels and two to four attributes (three stat cells fit a row, so four take two rows). Item budget: 3, 6 and 10 data items.
- Show the derived quantity the reader needs (days of fuel, minutes of runtime, difference from setpoint) instead of leaving the arithmetic to them. A wrong "38 days" is worse than nothing, so projections need a minimum history window and carry a tilde.
- Until the history cache lands, the stopgap depends on the data. Discrete states show time in state, which Home Assistant has for every entity. Analog values do not: for a sensor, "time since last change" is seconds ago and would tick on forty panes. They show today's high and low from Home Assistant long-term statistics, which exist for entities with a `state_class` (one request per entity per 5 minutes, no raw history; the documented form is the [recorder statistics action][ha-statistics], verify the call the frontend uses). An analog entity with neither a band nor statistics gets no context line and is capped at S, 3 columns. No pane ships bare.
- A change indicator is neutral unless a rule says which direction is good.
- A pane about days leads with today, whatever its meter shows, and says "Today" in the header (behind the unit on half a phone). Its figures are what a day is compared with: yesterday, the last seven, all of them, and the meter itself, in that order and as many as stand in one row (the window has the rest). Never the highest and the average: the one stands on its bar, the other at its line. A day that is not over is never compared with whole ones.
- The high and the low stand in one place, the same one in every pane of a size: in the figures where the pane lists figures, else at the foot of the trend (7.3), else in the context line.
- At XL the figures stand beside the hero and the trend has the width under them. Under the trend they were 200px from the number they are about.
- One kind of space between a number and its unit in running text, a whole one. The narrow one closes up between a bold number and a light word ("8mph").

**Do:** `54 °F` at 32px, "H 61 L 42 today" 4px under it, a 132 x 52 trace to its right. **Do not:** center a 17px number in a 328px pane, put a 56px number alone in an XL pane, or stack two context lines and a strip under one value.

Sources: [Few][few-pitfalls]; [Hollifield][isa-hmi]; [Grafana stat][grafana-stat]; [Datadog query value][datadog-qv]; [Apple widgets][apple-widgets].

### 7.2 The range strip

Realm's moving analog indicator: the value against its normal range, readable in about two seconds. A new primitive, usable by every numeric pane that has a minimum, a maximum and a band. The thresholds already stored in Value, Gauge, Bar, Sparkline, Plot and Tank props map onto it almost one to one.

```
                     v                     pointer: 10 x 7 triangle, --ink-pointer, 1px above the track,
     |-----[=========|=====]----------|             with a 2px stem through it
     0     12        ^     18        30    track 8px tall, radius 2, --ink-track
                     |                     band --ink-band (3.16:1 against the track)
                 setpoint                  limit ticks 2 x 12, --ink-limit
                                           setpoint tick 2 x 14, --ink-setpoint
```

- The strip is a 16px box without end labels, which fills the context slot of a short pane exactly: the pointer lane is y = 0 to 7, then 1px of air, then the 8px track at y = 8 to 16. Ticks hang from the track's bottom edge so nothing overhangs the box: limit ticks 2 x 12 span y = 4 to 16, and the setpoint tick 2 x 14 spans y = 2 to 16. Centered on the track they would stick out 2 and 3px below it and eat the gap under the strip. 32 with 11px end labels, from regular height up; the flex slot then gives up 16 (4.5, 4.6).
- The band comes from the pane's thresholds. With none configured there is no band and no strip. A learned band from long-term statistics can come later; it is drawn dashed and never colors anything, because a learned band would call a freezer that warmed for two weeks "typical".
- Where the entity has no natural minimum and maximum, scale the strip so the band spans 25 to 50% of it and sits centered. Inside one column of strips (MultiMetric and Homelab rows) the pointers then line up on a calm day and one out of line shows at once. Across separate panes the cue is simply a pointer near mid-strip.
- Out of band, the zone the pointer sits in fills amber or red. The pointer and the number stay neutral.
- A vertical variant, 12px wide and at least 64px tall, sits at the right edge of a tall pane and doubles as the y axis of the trend beside it.
- Untrusted data: hollow pointer. Reserve the strip's slot so the pane does not jump when data arrives. The pointer moves over `--motion-data`.

**Do:** give every ranged value a strip with its band and limits. **Do not:** draw a track with no band and call it context, or color the pointer.

Sources: [Hollifield][isa-hmi]; [Ignition moving analog indicator][ign-mai]; [ISA-TR101.02 contents][isa-tr-toc] (figure titles only); [WCAG 1.4.11][wcag-nontext].

### 7.3 The inline trend

Trend on demand, inside a modal, works poorly in practice; the trend belongs beside the value. What makes it a strip-chart recorder and not the stock KPI sparkline is everything around the line.

| Part | Spec |
|---|---|
| Line | 1.5px, `--series-1` |
| Normal band | rectangle in `--ink-band-area` |
| Limit lines | 1px solid, `--line-required`, value labeled at the right end. Only a learned band edge is dashed (`4 3`) |
| End dot | 5px, `--on-surface`, with a 2px halo in the color behind it, at the latest sample |
| Labels | span at bottom left ("24 h"), always; window minimum and maximum at bottom right ("44.3 to 47.3") unless the pane prints them as figures; 11px variant. The real extremes, never those of the averaged line |
| Spread | behind a line of averages in a large plot, a band from the lowest to the highest reading of each stretch, at 24%. Without it the line never reaches the high and low printed beside it |
| Area fill | the 12% tint of the series hue at most (`--status-active-bg`) |
| Plot area | from regular height up the slot is a well (`--bg-well`, 2px radius, no border): the recorder window, with trace and labels 4px inside it. The short micro trend and the W strip sit on the pane |
| Missing data | a gap, never a line across it |

- **Fixed y scale, never raw autoscale.** With a band: the band plus half a band on each side, the same axis as the range strip; expand only when data leaves it, and mark that it expanded. Without a band: data minimum to maximum padded 10%, with a minimum span per unit (2 °F, 5% of a tank, 10% of a utilization scale) so sensor noise is not drawn as a mountain range. Today the same signal looks calm or violent depending on pane size. A limit the trace has passed stays in view, on either side. One too far away to draw is printed at the edge it is behind, with an arrow, and colors the line all the same: the further past a limit, the louder, never the calmer. A trend beside a vessel has the scale of the vessel, 0 to 100, so two tanks show their burn rates true to each other. An axis has at least two numbers: one is no scale.
- **Hold the last sample to now.** Home Assistant records on change; holding removes the drop to the floor at the right edge.
- **Size.** The trend fills its slot: 132 x 52 inline in a short pane (line and band only) and 88 tall in a regular pane. In a tall pane the trend is at most half its width tall (156 at 336, 109 at 242) and the rest of the 188 goes to attributes, for example a 132px trend, 16, and one 40px stat row. In a 12-wide short pane the trend is at most 448px wide (7:1) and the rest carries stat cells. With those two caps every plot stays between 2:1 and 7:1: S micro 2.5, M 3.5, T 2.0, W 6.9, L 2.6, XL 3.5. Uncapped, T would be 1.7:1 at 336 and 1.2:1 at 242, and a 12-wide short band 17.6:1. A 12-column M would be about 15:1, so it uses the hero-plus-chart split (6.7:1). Hide the trend below 28px tall or 120px wide, and show figures instead: a month of slow burning in 70px is a cliff, "~24 days" is an answer.
- **Spans.** Temperature and humidity 24 h, tank and fuel 30 d, power 1 h (24 h when tall), network 1 h, pressure 6 h. One span per band of panes so slopes compare.
- Only the segment that leaves the band takes a status color.
- No trend where rate of change means nothing: counts, clock, enumerated states.
- Prerequisite: the shared history cache in `pane-evaluation.md` 5.13. Without it every pane refetches 24 h on each state change.
- Known defect, not fixed here: SparklineTile's line stops near 400px on wide panes because `stroke-dasharray: 400` is combined with a non-scaling stroke.

**Do:** line, band, limits, fixed scale and span label together. **Do not:** ship a bare trace, or let the y axis rescale with pane size.

Sources: [Hollifield][isa-hmi]; [Tufte][tufte-spark]; [Opto 22][opto22]; [Chemical Processing, the NOVA study][chemproc].

### 7.4 Analog indicators and equipment graphics

The shapes the owner likes stay. Each one starts carrying what a bullet graph carries: the limits. And one meaning gets one form, where today percent of capacity is drawn as a blue tank, a green ring, a green bar and an arc.

| Meaning | Form |
|---|---|
| Stored commodity: oil, propane, water | tank |
| Utilization: CPU, disk, filter life | bullet bar |
| Process variable with limits | range strip; the arc gauge is the personality option |
| Battery, or one part-to-whole value | ring, with the absolute figure in text |

Gauge, bullet bar and ring use `--fill-in-band` when limits are configured and met, and `--fill-normal` when none are configured; tank liquid is always `--fill-normal` (6.1). The graphic may take amber or red past a limit; the number never does; the priority glyph always comes with it. At most three ranges on any mark.

- **Gauge.** Value arc on `--ink-track`, stroke 7 to 8% of the diameter. Limit ticks 2px in `--ink-limit` that cross the track at the warn and alarm limits and stay visible over the arc. Minimum and maximum labels at 11px or larger as HTML overlays; limit values labeled from regular height up. The center value is the hero. Diameter capped at 180px: in a tall pane the remaining room goes to a trend, not to a bigger dial. At most one radial form per band; neighbors use bars or strips.
- **At 62px beside a short number** the gauge and the ring are one size, and appear at the same width of pane. No pane draws a small one while its neighbor cannot.
- **Compass.** Only with a direction sensor. Without one the pane is a number with its breeze word and trend. A sensor that is silent keeps the rose, without a marker, and the pane says From: Unknown. No wind has no direction, and that is not missing.
- **Marks on a bar** carry their number wherever it fits, counted in px and not as a share of the scale.
- **Bullet bar.** Track 12px, featured bar 4px centered (one third, per Few), limit ticks 2 x 16, end labels 11px. Bars start at zero.
- **Tank.** Remove the gloss stripe. Vessel outline 2px `--line-required`, 2px corners, cavity in the well tone. Flat liquid, 1px inside the outline. A 1px meniscus line in `--on-surface` at 60%. Ticks 8px long every 25% in regular panes; 4px ticks every 10% are added only in tall panes. From regular height up: labels at the configured low levels, and a 45 degree hatch (6px pitch, 1px `--stroke-faint`) below the alarm level, drawn only where that zone is at least 16px tall. A 4px pitch aliases into gray shimmer at devicePixelRatio 1 on a 64px vessel, and hatch stacked on 10% ticks, a meniscus and level labels tips a regular-height tank from instrument into ornament. Geometry is in 7.4.1.
- **Ring.** One part-to-whole value only, flat arc, absolute figure in text.
- **Drawing vocabulary.** Strokes of 1, 1.5 and 2px only. Graduated scales, major and minor ticks, hatching for forbidden zones, 1px leader lines with 11 to 12px labels. Dashed for estimated or learned, solid for configured. No gradients, gloss or 3D.
- **Equipment graphics.** One signature graphic per equipment pane from regular height up, none in short panes, all in one line-drawn style. Each binds at least one live value and one state, the same discipline as a bound Px graphic, and animates only while the equipment runs. Candidates: a vehicle side profile with charge fill and plug state, a generator with run state, a washer drum with a remaining-time arc, a thermostat bar showing current against setpoint, a garage door at its real position. Use the side layout (graphic left, hero right, as Tank does): that gives the graphic about 120px of height in an M pane with a footer, where stacking it under a hero and over a footer leaves 40 to 60. Never place text over a camera image.

#### 7.4.1 Equipment graphic kit

The graphics are the stated source of personality (V15), so they get geometry, not a paragraph: without a kit every pane author invents a style. Starting numbers, all to verify on a real pane.

| Part | Regular height, side layout (M, 336 x 216) | Tall (T, 336 x 328) |
|---|---|---|
| Graphic slot | 96 x 160 at x = 12, y = 36 | 96 x 240 at x = 12, y = 36 |
| Hero column | starts at x = 124 (12 + 96 + 16), top-aligned at y = 36 | the same column; trend and attributes under the hero |
| Tank body | 64 x 160 at x = 28, leaving a 16px scale gutter on its left. 10% of level is exactly 16px and 25% is 40px | 80 x 240 at x = 28. 10% is 24px |

- **Strokes.** 2px outline in `--line-required`, 1px detail in `--stroke-faint`, corner radius 2, `vector-effect: non-scaling-stroke`.
- **Cavity and fill.** The cavity takes the well tone. Liquid or charge fill sits 1px inside the outline (3px in from its outer edge), so the vessel reads as a sight glass and not as a colored box.
- **Fills.** Only `--fill-normal`, `--fill-in-band` or the 12% and 24% tints; amber or red only for a zone past a limit.
- **Bindings.** One bound value and one bound state per graphic. A part that binds nothing is deleted (V15).
- **Motion.** One loop per graphic, only while the equipment runs (8.4).
- **Alignment.** The hero column is top-aligned at y = 36 like every other primary slot. This replaces `align-self: center` on the side layout's primary in `pane-evaluation.md` 5.5.

**Do:** a tank with a real sight-glass scale and a labeled reorder line. **Do not:** a glossy tank, a gauge that only says 0 and 30, a dial stretched to fill 328px, or brackets, REC dots and clocks on a demo feed.

Sources: [Few, bullet graph][few-bullet]; [NN/g][nng-preattentive]; [Opto 22][opto22]; [Rivian interview][rivian]; [Sci-Fi Interfaces][scifi-fuigetry].

### 7.5 Lists, stat blocks and prose

Geometry is in 4.8. The patterns:

- **Binary state in a row** is brightness, shape and a word, not red and green: a filled 8px dot in `--on-surface` with a bright word for the non-rest state (on, open, unlocked, home, running, detected); a 1.5px ring in `--stroke-faint` with the word in `--on-surface-variant` for the rest state (off, closed, locked, away, idle). Rest is defined per device class, and the bright form always marks the state worth noticing. The rest word is variant, not muted: muted on a value means stale (6.6). No hue either way. Hue appears only when a rule says the state is abnormal for the context (a door open over five minutes), and then the 14px priority glyph replaces the dot. Entry Points already has this pattern; it only has to stop painting every OPEN amber. Dots are 12px on the wall.
- **One voice per job** inside a list: the display face for tags, the body face for sentences, the mono for numerals and times only.
- **Prose** (Weekly Digest): body role, headings parsed from "Heading:" lines into the label role, an excerpt with the 24px fade and "Read more" into the faceplate. Panes never scroll. In two columns a section stays in one of them; its last line on top of the next column is an item without a name. A section that has to be cut has two lines on each side. With two columns "Read more" is in the header and costs no line.
- **A log** (Notifications) leads with what goes on, then with the most serious event of the last 24 hours, and counts in its header what goes on ("2 alarms"). When all of it is over that is a quiet "3 cleared". The rest follows newest first. The newest event is only the headline of a day on which nothing happened. What repeats is one line with a count and the time of the last one ("Garage door opened 30 times"), because sixty lines of opened and closed push the rest of the house off the pane. That a door was opened is no warning in a log: it is one only while it is open, and the pane of the door says so.
- **Names** are cut last. A list of hosts or rooms prints them whole, or shortened so that no two look the same, before a bar or a strip gets more width.

**Do:** fixed pitch, whole rows, "+N more", cell-width columns, right-aligned numerals. **Do not:** put a label at the left edge and its state 600px away, add an inner scrollbar, or delete a stat label because an icon is nearby.

Sources: [Hollifield][isa-hmi]; [Inductive Automation][ign-hphmi]; [Smith and Mosier][smith-mosier]; [Tufte][tufte-spark].

### 7.6 Controls

**The lamp.** Every controllable pane (Toggle, LightFan, Scene, Button, Cover, Blinds, Lock, Garage, Vacuum, Media) starts its primary row with a square lamp, radius 2: 32px with a 20px glyph in short panes, 36px with a 24px glyph from regular height up, centered in the hero line box of its class. The primary row is then exactly as tall as a hero's, and context lines share one y across a band (4.7). The lamp is the state indicator and the control. The header keeps the caps label and loses its icon; the primary row is lamp, 8px, then the state readout (ON, OFF, 72%) in the hero state word role (3.4): `--on-surface` at 600 for the non-rest state (ON, OPEN, UNLOCKED, RUNNING, HOME), `--on-surface-variant` at 500 for the rest state (OFF, CLOSED, LOCKED, IDLE, AWAY). Rest is defined per device class, and the bright form always marks the state worth noticing.

| Lamp state | Look |
|---|---|
| Off | no fill, 1px `--line-required` stroke, muted outline glyph |
| On | solid `--status-active` fill, filled glyph in `--on-status` (`#0a0c0f` on `#0ea5e9` is 7.07:1; the lamp against the pane is 6.49:1). Lights that report a color use it as the fill, clamped to at least 3:1 against the pane |
| Pending | 1px dashed accent outline |
| Unavailable | 1px dashed `--status-stale` stroke, muted glyph |

Why the lit lamp is solid: the first draft lit it with a 24% sky tint. That tint is 1.47:1 against the pane while the unlit lamp's stroke is 4.00:1, so the unlit lamp had the crisper shape, the lit one was the faint one, and the word ON carried the state one letter away from OFF. It was also the Home Assistant tile icon recipe in a square, the consumer look section 1 rejects. A solid lamp is an annunciator, and "which lights are on" becomes answerable from across a room. **OWNER**: preview a board with ten lights on in the evening. The tinted lamp (`--status-active-bg-strong` fill, sky glyph, 4.41:1) is the fallback if ten solid lamps are too loud.

The lamp's hit zone runs from the pane's left edge to 8px right of the lamp, and from the bottom of the header row to the pane's bottom edge (or the top of the footer). It is never under `--touch-min` in either axis: 52 x 76 in a short pane, and 48 x 76 on the phone, where the inset is 8. That matches the Home Assistant tile card, where the icon toggles and the card opens details. A consumer circle would also work mechanically; the square keeps the annunciator look.

**The recipe for every other control.**

| Control | Spec |
|---|---|
| Button | `--bg-control` fill, 1px `--line-required` stroke, 2px radius, 12px caps label in `--on-surface`, height `--control-h`, at most 320px wide. Every button has a text label |
| Primary button | filled accent with `--accent-on` text (8.22:1). At most one per view |
| Segmented control | one outer stroke, `--line-control` dividers, segments at least 56px wide; up to four options when the content is 224px or wider, three from 168px; with more options, or less width, the row is one current-value button that opens the faceplate |
| Toggle | on: sky track, `#0a0c0f` knob (7.07:1). Off: transparent track with the 1px stroke, muted knob. Always with the word |
| Slider | at least 140px long, or it is left out: a shorter one cannot be set. In a short pane a finger has it beside the lamp, in the one row of 48px there is, with the value in the header ("70%") and no time. Named (Volume, White, Speed) wherever a pane has two, or where it does not set the hero. While it moves, and in the details always, its value stands beside it. A finger that leaves the row by 48px lets go of it, and so does Escape. 4px `--ink-track` track inside a hit row `--touch-min` tall; sky fill for the reported value; a 2 x 12 accent tick for the requested value, drawn 4px above and below the track with a 1px `--bg-pane` keyline on each side (cyan on the sky fill is only 1.53:1, so without the keyline a request below the reported value disappears); 16px thumb (28px on coarse pointers). On coarse pointers the value moves only when the gesture starts on the thumb and travels mostly sideways (`touch-action: pan-y` on the row), a tap on the track does nothing, and steppers at both ends give single steps. The command is sent on release. A scroll that starts on a slider and changes its value is the best-known touch failure of home dashboards ([forum thread][ha-scroll-1]; [feature request][ha-scroll-2]) |
| Stepper | `--control-h` square, on either side of the setpoint |
| Well | `--bg-well`, no border, 2px radius. For trend plot areas from regular height up (the recorder window), tank and vessel cavities, the camera letterbox and text inputs. Never around a hero numeral: a boxed hero is a box inside a box and breaks the body math |

- **Few and placed.** Feature rows per pane: one plus the footer at regular height, two plus the footer at tall, and up to three in the flex column of an L pane, which has a column to spare (two on coarse pointers, where rows pitch at 48). A short pane is one control row or a lamp. Each pane names one primary control (thermostat: the setpoint stepper; vehicle: lock state). Controls live in the footer slot, pinned to the bottom, so an action sits in the same place at every pane size. 8px between peers; 16px or a divider between a routine action and a consequential one. Open is on the left, Stop in the middle, Close on the right, in every pane. In a wide pane the word and the controls share one budget of width: the chart goes first, then the second control, and nothing lies on top of anything. In wide panes the state and its time go left and the command goes right; a 656px button is an empty bar, not a bigger target.
- **Thermostat as the worked case.** M: setpoint hero with steppers plus one read-only line (Heat, Fan auto, Comfort). T: the stepper footer plus up to two rows (mode, fan). L: three rows in the flex column (3 x 32 + 2 x 8 = 112 of 120). On the wall, T has 100px of flex above the footer, which is room for two 48px rows. A row with more than four options (the demo thermostat has five modes and five presets) is one current-value button, and presets live in the faceplate. Thirteen 20px chips become one faceplate.
- **Tap grammar, the same on every pane.** The lamp zone or a footer control acts. Anywhere else on the pane opens the faceplate. The footer box, its gaps and 8px above it swallow pointer events, so a near miss does nothing. Commands fire on release. No double tap, swipe or long press in view mode. The wall differs on purpose: a one-screen board has no scroll, so on the wall profile a single-control pane is one big target, the whole pane commands, and a details button with a `--touch-min` hit area sits in the header. A phone page scrolls, and controls that fire during a scroll gesture are a recurring complaint on Home Assistant phone dashboards ([forum thread][ha-scroll-1]; [feature request][ha-scroll-2]), so there only the lamp zone commands; a tablet with no profile follows the phone. A miss is harmless both ways: on the phone the faceplate opens with the same control in it, and on the wall the lamp still works.
- **Guards, as built.** The question hangs on what a command does and not on the pane it is sent from (`pane/guard.ts`): unlock, open a garage, a gate or a door, disarm, start an engine, and a button whose name says one of those. It is a small window with Cancel and the verb, which also works in half a phone where no footer can split. Always and Never are a setting of the pane. The armed footer below stays the plan for the wall.
- **Words on buttons.** A button says what it will do in one verb, from the device when it knows one: Start, Restart, Climate on. Never Press, never a bare noun. Its accessible name begins with the words on it ("Run scene, Movie Night"), and no two buttons in a pane share a name. The square before a state word is a lamp only when it can be pressed, and an annunciator window in every other case.
- **Rows in a scene pane** stand under NOW: they are how things are, not what the scene will do.
- **Stop is never dead.** It works from the press on, before the device says that it moves.
- **Guards in proportion to consequence.** Reversible and cheap (lights, fans, scenes, media, blind position): act at once. Reversible with a physical cost (irrigation start, thermostat mode): act at once and swap the control to its opposite in place, for example Stop with the remaining run time. Security or hard to reverse (garage or gate open, unlock, disarm, vehicle start): arm, then execute. The first press splits the footer into Cancel (40%) and an execute button named for the outcome (60%), with a 2px accent outline, a 10s depleting bar with the remaining seconds as a numeral (the numeral alone under Calm and Off) and an `ARMED` tag. Execute ignores input for the first 300ms; the control disarms at 10s, on scroll and on blur, and one press arms it again. Five seconds was short for an older family member to read "Open garage" and decide, and a bare bar is a motion-only time cue ([WCAG 2.2.1][wcag-timing]). In a pane with no footer (Lock and Garage are lamp panes) the primary row itself becomes Cancel (40%) and the execute button (60%) for the armed period, each `--touch-min` tall; the lamp and state readout return when it ends. The guard class is a per-pane setting under Behavior in the inspector, so an owner can guard a scene. Close, Lock, Stop and Arm never guard. Labels follow state: Open, Close, Stop, never Operate or Toggle.
- **Requested and reported are two things.** On press the control answers within 100ms and shows the request in the accent (the setpoint tick, a target word such as Opening). The reported value stays where the device says it is until Home Assistant reports the change. Timings are in section 8.
- **The faceplate.** The pane is the indicator; the faceplate is the control surface. One anatomy for every commandable type: header (name, area, indicator, close), present value and setpoint, command rows with their labels above, a 24 h trend 160px tall with limits, attributes, and a footer line with the entity id and last change in 12px mono. When the entity is in alarm, the header also carries the ACKNOWLEDGE and SNOOZE 1 H buttons of 7.7. A 440px sheet with 16px padding beside the pane on desktop, the same template as the inspector; a full-screen sheet under 600px. Never a sheet from a sheet. Every command is within three interactions: pane, faceplate, command. As built it is a window: from 760px of width the controls stand on the left and the history on the right, below that they follow each other. The attributes are folded in and translated (names, units, times); a raw dump is no last chapter. Close and the rows are `--touch-min` for a finger.

**Do:** one labeled 32px control row pinned to the bottom, with the lamp as the state. **Do not:** draw a control chip that looks like a status tag, show three equal buttons where one is remote start, or encode one bit three times (icon, word and switch).

Sources: [Home Assistant sections][ha-dash-2]; [Home Assistant tile card][ha-tile]; [WCAG 2.5.8][wcag-target]; [NN/g, touch targets][nng-touch]; [NN/g, confirmation][nng-confirm]; [Smashing][smashing-danger]; [WCAG 2.5.2][wcag-cancel]; [WCAG 2.2.1][wcag-timing]; [Opto 22][opto22].

### 7.7 The alarm indicator and the top-bar summary

One reusable `AlarmIndicator`, used everywhere an abnormal state appears: pane header, list rows, section rollups, the top bar and the phone layout.

| Priority | Shape in a 20px box | Fill | Mark |
|---|---|---|---|
| 1, critical | square, 18 x 18 | solid `--status-alarm` | exclamation mark cut out in the tone behind it (`mdiAlertBox`) |
| 2, warning | triangle, 20 wide, 18 tall | solid `--status-warn` | exclamation mark cut out (`mdiAlert`) |
| 3, advisory | diamond, 20 x 20 | outline in `--on-surface-variant` | exclamation mark, outline (`mdiAlertRhombusOutline`) |

- **A mark, not a numeral. OWNER.** A numeral inside a small filled shape is the notification-badge idiom, where the number is a count. A family member reads a red square holding 1 as "one alert", and Realm's own layouts put real counts beside the glyph: a rollup would read glyph-2, then "1 warning". Plant priority numbers are operator training, which section 1 rules out. The numeral was also the first thing lost: it dropped at 14px and was about 4 arcmin on the wall, so the coding already rested on shape plus color. All three paths exist in the installed `@mdi/js`, which keeps the mdi-only rule of 6.4 and needs no custom optical centering. The priority number appears only as a word-sized label, P1, P2 or P3, in the alarm sheet and the faceplate header. A count always sits outside the glyph with its noun: "1 warning".
- If the owner prefers plant numerals, the alternative is drawn like this: display face, 600; 1 at 12px centered in the square; 2 at 11px with its baseline 2px above the triangle's base, below the centroid, which leaves about 1.9px of clearance per side at its cap line (centered on the centroid a 12px digit has about 1.3px and clogs into a blob at 1x); triangle corners rounded 1px; 3 at 12px in the diamond; numerals drop at 14px.
- The pane body says what is wrong in plain words with time in state: "Leak detected", then "12 min" in muted.
- **The glyph is an indicator, not a control.** Lifecycle as in 6.2. Tapping the glyph (hit area `--touch-min`) opens the alarm sheet scrolled to that alarm. Each sheet row, and the faceplate header of an entity in alarm, carries two labeled buttons at `--control-h`: ACKNOWLEDGE and SNOOZE 1 H. Acknowledge raises a toast with Undo for 10 s. A cleared, unseen alarm is dismissed from its sheet row and expires by itself after 24 h, so markers do not pile up on a kiosk nobody touches. One tap on an unlabeled 20px glyph must not acknowledge a Priority 1 for the whole house: in Home Assistant the acknowledge is what stops repeat notifications, so a stray or a child's tap on the wall tablet would silence the phone reminders for a leak or a smoke alarm, with no undo ([Home Assistant Alert][ha-alert]).
- **Annunciator window.** Alarm, Status and other panes whose hero is the alarmed state start their primary row with the lamp geometry of 7.6 (32 or 36px square, radius 2) used as a non-pressable annunciator window, followed by the state words. At rest: `--ink-track` fill, the device glyph in muted, no stroke, because it is not a control. Priority 2: solid `--status-warn` with the triangle mark in `--on-status`. Priority 1: solid `--status-alarm` with the square mark in `--on-status`, blinking while unacknowledged. The window is the pane's one indicator, so the header's right slot shows time in state instead of a glyph. The slot always exists, so nothing shifts when the state changes, and the mark sits beside the words it explains.
- **Where the state lives.** A pane takes an `alarmEntity` (a Home Assistant alert entity): idle shows no glyph, `on` is unacknowledged, `off` is acknowledged. ACKNOWLEDGE calls `alert.turn_off`, and Undo calls `alert.turn_on`. On-delays, deadbands and priorities are evaluated in Home Assistant, not in a pane timer, so every screen agrees and the phone can be notified. Without an alert entity Realm falls back to local thresholds and says so: acknowledged on this device only.
- **A house, not a plant.** Priority 1: smoke, CO, water leak, sump high, freezer warm, intrusion while armed. Priority 2: fuel under 25%, UPS on battery, a door open over 10 minutes, a device offline over an hour. Priority 3: filter due, trash tomorrow. Calm-day target: no Priority 1 and at most two Priority 2 visible. Suggested delays: door or garage open 5 minutes (none when away or at night), entity unavailable 10 minutes, analog limits 60s with a deadband of 2% of span. Recording, running, heating, trash day and an expired countdown are states, not alarms. SNOOZE 1 H (expiring by itself) covers a known-bad sensor or a door propped open on purpose.
- **After 60 seconds** an unseen Priority 1 goes steady, and the blink re-arms when occupancy or a screen wake says someone arrived. Urgency travels by phone push, not by a tablet flashing at an empty room.

**Top-bar summary.** With no active alarm the summary is one muted line, NO ALARMS, inside the reserved width: a positive all-clear on a calm page, where three outlined shapes and "0 0 0" were noise. With alarms, only the non-zero counters are drawn, worst first: the 14px glyph with a 14px mono count, 24px tall, 8px apart, two digits reserved. The summary is one button with one `--touch-min` hit area and one accessible name, for example "Alarms: 1 critical, 2 warnings"; three separate 48px hit boxes 8px apart would overlap, and all three open the same sheet. Counts are by alarm entity, across all tabs, not by pane. A tap opens the alarm sheet, sorted by priority then newest: glyph, P1 to P3 label, name, state text, time in state right-aligned in mono, and the two buttons. A row jumps to its pane and draws a 2px accent outline around it for 1.5s. Phone and wall show the single worst glyph with a count. This extends the existing `AlarmChips` component; it is not a second strip.

**Do:** shape, mark, color, words and time in state. **Do not:** recolor a value, pulse until the condition clears, or spend red on a camera that is recording.

Sources: [Hollifield][isa-hmi]; [Opto 22][opto22]; [Inductive Automation][ign-hphmi]; [Home Assistant Alert][ha-alert]; [Tridium][tridium-guide]; [Carbon][carbon-status]; [Bjango, optical adjustments][bjango-optical].

### 7.8 Missing and untrusted values

A value whose quality is in doubt must never look like a good value, and must never look like an alarm.

| State | Hero slot | Header | Edge |
|---|---|---|---|
| Stale | last value, in muted | clock glyph and age ("3 h") | dashed |
| Offline, unavailable | two dashes in the readout face at hero size, muted, unit slot kept | slashed-circle glyph and age | dashed |
| Needs setup | two dashes, and one line: "No entity chosen" | `SETUP` tag | dashed |
| Loading | the previous value; ghost bars only with no prior value and after 1s | | solid |
| Hold, override | the value | `HOLD` tag with a hand glyph | solid |
| Home Assistant disconnected over 10 s | every hero keeps its last value, in muted | none per pane | every pane edge dashed |

- Every non-full pane answers three things: what this is (the label stays), why it is empty in plain words, and what to do. The action ("Choose entity") appears only in edit mode, never on wall or TV.
- **A part that comes later** (a forecast, the rest of a calendar, the month beside a ring) keeps its place empty until it is there, so nothing moves and nothing is said that is taken back a moment later. When that part is the number itself, it is empty for a second and then the second best with its name: "12,856 kWh", and "Meter" in the header. When it is refused, one muted 12px line stands there: "Forecast not available". Always those words, never a toast, never a status.
- Never show zeros as a placeholder: a zero is data. An empty tank outline must not read as tank empty.
- The strip pointer goes hollow and the trend shows a gap.
- A silent Priority 1 sensor raises its own Priority 2 alarm, so a dead leak sensor never reads as clear.
- The slot keeps its geometry: layout shift between normal and unavailable is 0px.
- Default stale threshold: three times the entity's usual update interval with a 15 minute floor (a reviewer default, tune per pane).
- **Connection lost.** A wall tablet dropping off Wi-Fi is the most common kiosk failure, and the per-entity stale rule takes at least 15 minutes to fire, so a frozen screen must not look live. After 10 s without the Home Assistant connection: a 32px banner under the top bar, overlay tone, Priority 2 glyph, "Not connected to Home Assistant. Showing values from 08:42. Reconnecting." Every hero goes muted, every pane edge goes dashed, controls take the Unavailable look of 7.6, and the top bar's connection slot shows the glyph and OFFLINE (4.9). The banner is fixed under the bar and overlays the page's top margin, so the grid does not move; shipped templates start with a section header, whose empty 24px absorbs the rest. Everything clears on reconnect with no animation.

**Do:** dashes in the hero's own box with the reason beside the label. **Do not:** print the word unmapped in the hero slot, or leave an offline leak sensor reading a green CLEAR.

Sources: [Ignition quality overlays][ign-quality]; [NN/g, empty states][nng-empty]; [Apple widgets][apple-widgets]; [Smith and Mosier][smith-mosier].

---


## 8. Motion and feedback

### 8.1 Tokens

`components.css` has twelve ad hoc transition values, ten infinite loops, no motion tokens, no reduced-motion query and no pause control. Five durations and three curves replace all of it. Two independent design systems land within about 50ms of these values ([Material][material-motion]; [Carbon][carbon-motion]; [NN/g][nng-anim]).

```css
:host {
  /* Motion. Notes to self: chrome gets productive motion only: short, no overshoot,
     no springs. Animate transform and opacity only (wall tablets are weak hardware;
     the inspector used to animate a margin and re-lay-out the grid every frame).
     The alarm edge color in 8.3 is the one exception: a 1px border repaint.
     Exits run at about three quarters of the entrance. Linear is for loops only. */
  --motion-instant: 80ms;   /* press, toggle knob */
  --motion-fast: 120ms;     /* hover color, lamp, fades, chip select, snap settle */
  --motion-base: 200ms;     /* popover, toast, sheet exit, drag glide home */
  --motion-slow: 300ms;     /* sheet, faceplate and inspector enter */
  --motion-data: 400ms;     /* geometry of data: liquid level, arc, bar, pointer */
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-enter: cubic-bezier(0, 0, 0.38, 0.9);
  --ease-exit: cubic-bezier(0.3, 0, 1, 1);
  --blink-period: 1s;       /* alarm only. Ambient loops are never faster than 2s. */
}
```

### 8.2 What moves, and how long

| Thing | Duration | Rule |
|---|---|---|
| Press | 80ms | on the pressed element only |
| Hover color, lamp, state color | 120ms | hover only on hover-capable devices |
| Popover, toast, tooltip | 200ms | tooltips are supplemental and wait 500ms |
| Sheet, faceplate, inspector | 300ms in, 200ms out | translate and opacity |
| Data geometry | 400ms, `--ease-standard` | liquid, arc, bar and pointer tween so the eye can follow direction and size. Digits swap at once |
| Change into alarm | 0 | never eased |
| Command confirmed | 600ms, once | a 2px green underline under the changed value fades out. Green's one job |
| Pane entrance | 120ms fade | staggered by band, 400ms in total at most, none on wall or TV. Chart draw-in plays once per session, not on every tab switch |
| Alarm blink | 1s period | 8.3 |
| Ambient loop | 2s period or slower | 8.4 |

Nothing a user triggers in the chrome runs longer than 500ms. The value-changed underline is for discrete state changes and the user's own commands only; on continuous analog values a wall of forty panes would flicker somewhere all the time.

### 8.3 The alarm blink

Blinking carries one meaning: new and unacknowledged, Priority 1. It stops on acknowledge and by itself after 60 seconds, and it re-arms when someone arrives.

```css
/* Alarm blink: unacknowledged Priority 1 only. Notes to self: the glyph (or the
   annunciator window of 7.7, which carries .alarm-indicator too) and the pane
   edge blink. The value and the pane tint never do. Opacity dips to 0.35, it does not switch
   off. JS drops .is-unacked after 60 cycles and on acknowledge, and puts it back
   on occupancy or screen wake. */
@keyframes alarm-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
@keyframes alarm-edge {
  0%, 100% { border-color: var(--status-alarm); }
  50% { border-color: var(--status-alarm-border); }
}
.alarm-indicator.is-unacked { animation: alarm-blink var(--blink-period) ease-in-out infinite; }
.tile--alarm.is-unacked { animation: alarm-edge var(--blink-period) ease-in-out infinite; }

/* Calm and Off: no blink, a static 2px ring in its place. Notes to self: one
   attribute drives both the in-app Motion setting and the OS setting, so there
   is one code path. On first run JS stores 'calm' when prefers-reduced-motion
   matches. The pane tint is not animated, so it needs nothing here. */
:host([data-motion='calm']) .alarm-indicator.is-unacked,
:host([data-motion='off']) .alarm-indicator.is-unacked,
:host([data-motion='calm']) .tile--alarm.is-unacked,
:host([data-motion='off']) .tile--alarm.is-unacked { animation: none; }
:host([data-motion='calm']) .tile--alarm.is-unacked,
:host([data-motion='off']) .tile--alarm.is-unacked { outline: 2px solid var(--status-alarm); outline-offset: -2px; }

/* Fallback before JS has run. */
@media (prefers-reduced-motion: reduce) {
  .alarm-indicator.is-unacked, .tile--alarm.is-unacked { animation: none; }
  .tile--alarm.is-unacked { outline: 2px solid var(--status-alarm); outline-offset: -2px; }
}
```

One hertz is far under the limit of three flashes per second. Acknowledge, the 60 second limit and the Motion setting together are the stop mechanism WCAG 2.2.2 asks for ([WCAG 2.2.2][wcag-pause]; [WCAG 2.3.1][wcag-flash]). The current pulse runs for as long as the condition lasts, at a 1px glow nobody can see from across a room: permanent and invisible at once.

### 8.4 Ambient loops

Keep the tank fills, the energy flow, the gauges. They are the personality, and on a calm neutral page they become the only saturated, moving things. They obey four rules.

1. **A loop runs only on live, non-zero data.** Nothing animates on demo data, on a placeholder or on stopped equipment. A REC dot on a fake feed is a false signal.
2. **Speed encodes magnitude.** Flow dashes cycle from 6s at 10% of scale to 2s at 100%, stop under 50 W, and follow the sign for direction. No loop is faster than 2s, so the 1s alarm blink always outranks it.
3. **A budget.** One looping element per pane. Templates keep at most three loops on a screen; that is a review rule, not a runtime coordinator. Loops that do not encode a quantity (equalizer bars, radar sweep) stay under 2:1 contrast against their background. The purifier glow goes.
4. **Loops stop when nobody benefits.** Paused when the pane is off screen, when the browser tab is hidden, while a Priority 1 is unacknowledged, and after idle on wall and TV.

One expressive moment per pane is allowed on change only, under 2 seconds: a tank surface settling when the level moves, never continuously.

Sources: [Opto 22][opto22] (a spinning pump is bad motion, a blinking unacknowledged alarm is good motion); [Heer and Robertson][heer-robertson]; [Apple HIG, motion][apple-motion].

### 8.5 The Motion setting and reduced motion

A Motion setting in the device menu (10.5), stored per device: **Full**, **Calm**, **Off**.

- **Full** is the default on every profile. The flows are part of the look on exactly the screens where they are seen most.
- **Calm** applies when the OS asks for reduced motion or when chosen. Loops become static glyphs (flow arrows in place of marching dashes, a drum icon with the word Running); data, sheet and drag transitions become 120ms fades; and the alarm blink is replaced by the static 2px ring of 8.3.
- **Off** removes every loop and every transition, so changes are instant. An unacknowledged alarm is the same static 2px ring.
- **Idle on wall and TV is not Calm.** Idle only pauses ambient loops, and an unacknowledged Priority 1 ends idle, so the blink is unaffected. Calm means one thing however it was reached.

A wall tablet or TV in a kiosk browser rarely exposes the OS setting, so the in-app setting is the one that counts there.

### 8.6 Command feedback timeline

The pane is the feedback. The toast is the exception. Limits from [NN/g][nng-response]: 0.1s feels instant, 1s keeps the train of thought, 10s is the attention limit.

| When | What the pane shows |
|---|---|
| 0 to 100ms | pressed state on the control; the request appears in the accent (setpoint tick, target word, or a line under the hero or the name of the row). Every control has one of these: a second of nothing is a second press |
| 1s with no report | `PENDING` tag; 1px dashed accent outline on the control. No spinner |
| Device reports the change | the request marker settles into the reported value; the 600ms green confirmation |
| Service call rejected | at once: the request reverts, one line of reason sits in the pane body for 10s, and an error toast with Retry stays until dismissed. It names the pane and what was asked ("Hallway, brightness 71%"), so Retry repeats something that can be read. In a list the row that failed says it |
| No report by the timeout | 10s for lights and switches; 45 to 60s for covers, locks and garage doors, which follow the device's own opening and closing states and show Stop. Then the same as a rejection, with "No response" |
| Stateless command (scene, script, button) | `SENT` tag when the call resolves |

- Never block further commands while one is pending; Stop must always work.
- No toast for a successful command whose pane is on screen. Toasts are for errors, undo and effects that happen off screen. Bottom center on phones. One that offers Undo goes with the next change, because its button could do nothing any more. In edit mode it stands over the dock, never on it.
- On wall and TV an error toast expires after 60 s and at most three are stacked, because nobody dismisses toasts on a shared screen; the one-line reason stays in the pane until the next successful command.
- Timeouts are defaults from the research, not measured values ([Home Assistant architecture discussion][ha-arch-740]).

---

## 9. Edit mode look and behavior

Edit mode is chrome, so it is quiet, uses the accent and nothing else, and never moves the page.

### 9.1 Entering edit mode

Before: the banner pushed the grid down about 68px, and opening the 440px inspector shrank the canvas from 1368 to about 928px, so the pane being edited was never shown at its real size. Now it is 0px of layout shift. `tests/canvas.spec.ts` compares every pane, tab and button before and after.

- **The tab row stays, and no tab moves.** Add, rename and delete stand after the row and are about the open tab. The row is one line high, always: too many tabs scroll sideways, because a second line would come and go with the tools and take the panes along. A deleted tab has an Undo in a toast, like a pane, and no question.
- **Top bar.** In edit mode the whole bar takes the `--accent-bg` tint (12%, `#10272c` on the page tone; text stays 12.63:1 and 5.22:1) and an `EDITING` tag sits beside the brand. Edits autosave on every drag, so not noticing the mode is the costly slip, and a mode needs at least two cues, one of them hard to miss, such as a changed background ([NN/g, modes][nng-modes]). No underline: the active tab owns the 2px accent bar, and a 2px edit underline would merge with it. The bar stays on screen while the page scrolls, because Done is in it. Edit and Done are one button, 40 x 88px with its word and 48px wide with the sign alone under 600px, so the toggle never moves and the keyboard keeps its place. It is the last thing in the bar: the word before it can be ONLINE or OFFLINE.
- **The dock.** Edit commands live in a dock that overlays the canvas: bottom center, 48px tall, up to 640px wide, 16px above the bottom edge, overlay tone, 8px radius, `--line-control` edge. Under 700px it is as wide as the screen and has the status in a line of its own. Contents: Undo, Redo, Add pane (the only filled accent button), More, the saved state in muted words, and `?`. More holds Build from my home, From a template, Replace devices, Alarms of this tab, then Snapshots, Export, Import, then Reset. The canvas gets about 80px of extra room at the bottom. The dock sits in the band used for drag auto-scroll, so it fades out in 120ms and ignores the pointer while a pane is being dragged or resized, and returns on release. Undo and Redo say in their title what they would do ("Undo: delete Pump"), and then the page goes there: the tab it happened on is open, and what came back is selected and in view, because a pane that comes back where nobody looks has not come back. (Outside edit mode nothing is selected by it.) A message that offers Undo goes as soon as something was undone. What storage has to ask stands on top of it, as wide as the page beside the panel allows; where that is less than 440px the dock folds as on a phone. Without the integration there is no saved state to report and the dock is as wide as its buttons.
- **Safety net.** The first change after edit mode starts saves an automatic snapshot of the dashboard as it was, named "Before edit", with the date and time; the newest five are kept, and one that somebody called the same is not counted. Notes to self: it is not saved when edit mode starts. Then five looks at edit mode without touching anything would push out the only one worth having. Undo alone does not survive a reload.
- **Scale.** On a desktop running at a canvas scale above 1, edit mode keeps the view scale once drag at scale is verified. Until then edit mode is offered at scale 1 only, and the rescale on entry is a known exception to the 0px target (section 11).
- **The second exception** is a grid between 900 and 1024px wide. A dashboard is shown there in 8 columns, and edit mode shows the 12 that are saved, or a drag would change something that nobody sees. The templates look the same in both; a hand-made layout may shift a little.
- **Color.** `--edit` is the accent. The amber banner, the green Done and the red Reset all go, so amber, green and red keep their meanings. Toasts and windows too: what they are about shows in a sign and in words.
- **Reset** asks through a window that names what goes ("2 tabs with 56 panes"), with Reset dashboard and Keep mine, and saves an automatic snapshot first, as Import and going back to a snapshot do ("Before reset", "Before import", "Before restore"). All three offer Undo in a toast. Notes to self: it resets all tabs. A button for one tab was planned, but a tab somebody made has nothing to be reset to: delete it, or delete what is in it.
- Edit is hidden for non-admin Home Assistant users. On wall and TV the edit button leaves the top bar, and Edit layout and Import layout move into the device menu (10.5). Notes to self: with the integration the layout is stored in Home Assistant and shared, so such a screen shows what was made elsewhere. Without it a layout lives in that browser's localStorage, and a screen with no edit or import path can never receive one.

### 9.2 Panes in edit mode

- Panes keep their solid edge. No dashed outlines: dashed means unconfirmed everywhere else in this language.
- Every pane shows a 12px corner grip at its bottom-right, at 40% until hover on fine pointers and always visible on coarse pointers. Nothing needed to operate depends on hover. Column guides appear only while a pane is moving or resizing, and only where no pane covers them.
- **Selected pane:** inset 2px accent outline, the corner grip at full strength, and a short bar in the middle of its right and its bottom edge. Those three can be dragged, so those three are marked; a mark on a corner that does nothing would be a promise.
- **Its action bar** floats outside the top-right corner, or below the header when there is no room, with 32px buttons (48px on touch). It never covers the header indicator, and it stays on screen as long as a part of the pane does: of a title it ends where the panel begins, and with a finger, where it is wider than a small pane, it goes on over the next one and not over the edge. It says the type of the pane, then Move, Size, Duplicate and More (Copy, Select more, Delete). The type is there and not in the header of the pane: the pane is its own preview and says nothing it does not say outside edit mode.
- **A selected header** stands for its section, and the outline goes around all of it. Its bar has the same commands for the section, and Delete the header, which leaves its panes.
- **Several panes** (Shift and a press, a box drawn from beside the panes, also from the margin of the page, or Select more) share one bar at the corner of the box around them.
- In edit mode pane controls do not fire commands: a tap selects the pane, and what is in it cannot be reached with Tab either. Tab goes through the panes in reading order, by way of the bar of the selected one.
- A press on a pane opens its panel, a drag does not. Closing the panel keeps the selection.
- **Keys.** Arrows move a pane one cell. In a dashboard without holes that is nowhere, so when the cell is taken the pane trades places with its neighbor, and when that does not fit either it goes over it to the next place that does. Shift and an arrow goes to the next size, with Alt by a cell. The rest stays as it was. All of it is behind the `?` in the dock. The sheet has a switch, Single-key shortcuts, on by default; off leaves the ones with a modifier and the ones that need a selected pane. E flips the whole page into a mode where drags are saved, and speech input or a stray key can trigger a bare letter ([WCAG 2.1.4][wcag-keys]). It ends that mode only while nothing is selected and nothing is open: somebody who types "Heating" and has lost the field would be out of it at the second letter. Kept per device.

### 9.3 Dragging

| Stage | Look |
|---|---|
| Grab | lifts in 120ms: `--bg-control-hover` fill, 2px accent outline, 92% opacity, scale 1.02. A dashed ghost stays in the slot. Shadows add almost nothing on this background |
| Move | landing placeholder with a 2px accent border and `--accent-bg` fill. Nothing else moves while a pane is dragged (V16): the grid has fixed slots |
| Swap | when the pane is held over another one and both places are full again afterwards: two of one size anywhere, two of different sizes only side by side or one on the other, where they change their order. Both placeholders show a 2px accent border, and the empty one the word Swap; on release the two trade places in 200ms as one undo step. Without this, trading two panes takes three moves through an empty slot, the main reason fixed grids feel hard to edit. When the other one ends up off the screen a message says where ("Garage door is now under Energy") |
| New row | over a section header, over the gutter between two bands, and over any pane it cannot trade with: an accent line across the page at the nearest edge between two bands, thick where the pane goes, and its size hanging under it. On release what is below moves down. A band the pane had to itself closes. In a dashboard without holes nothing could be put in the middle otherwise |
| Refusal | a drag is never refused. Notes to self: a small pane held over a big one far above was a swap once, which sent the big one to the bottom of the page and left a hole at the top, or it was "No room". Somebody who does that means "up there". What a key cannot do says so on the pane for 1.2 seconds, in a neutral label with the same words (No room). Never amber or red: both have a job |
| Drop | settles in 120ms, stays selected, Undo is visible in the dock |

- **What happens on release rides on the pane** as a small accent label on its top-left corner: Medium, Swap with Presence, New row. The placeholder lies under the pane that is held, and nobody can read it there. Words are in the label face and pixels in mono (3.6).
- **Close is good enough.** A row is 28px. A free place counts when the pane is held within about a third of its size of it, and a place that lines up with the edges of other panes wins over one that does not. Nothing lands further down than right under the last pane, or it would leave a band of nothing.
- **A header takes its whole section along.** The header lifts, its panes fade to 35%, and the line shows between which two sections it goes.
- **Something from outside** (the panel) is a chip beside the pointer with its name and the same words, and its place is on the canvas at its true size. Over a pane that can take it that pane gets the accent frame and the words are "Use here". Over a gap that is too small for it, it takes a smaller size it is good at. Outside the page: "Let go to cancel".
- Auto-scroll within 64px of the top or bottom edge, slow at first. Esc cancels a drag.
- Touch: a pane lifts after a 300ms press (the page scrolls freely until then, `touch-action: pan-y`) or at once from the corner grip. Below a 900px canvas there are no columns to drag in, and editing is a list. A row has an up and a down button, a finger that has rested on it for 300ms carries it, with the accent line between the two rows it goes between, and its menu has To the top and To section. (With the buttons alone a new pane was seventeen presses from the first place.) A pane that was just added says where it is, with To the top beside it. List mode changes the order for that breakpoint only (`layouts.sm` and `layouts.xs` on the layout item) and pane properties. It never rewrites the 12-column layout, and the list header says so: "Phone order only". A header moves with its section. The row that is moved stays under the finger. An open row shows the pane as this screen shows it.
- **That order lasts.** It is an order and not a layout: when a pane is added, resized or deleted on the desktop, the places on the phone are worked out again and the order stays.
- Everything draggable also has a single-tap path: a Move menu on the selected pane (left, right, up, down, Swap with..., to section, to tab). Keyboard support alone does not satisfy this ([WCAG 2.5.7][wcag-drag]). The arrows keep the menu open, because one press is seldom enough. So that menu and the one for sizes stand beside the pane and go along with it: at its right, else at its left, over the panel before over the pane. For Swap with... the panes that fit stay lit, the others fade, and the dock says what it waits for.

### 9.4 Resizing

- Handles: the bottom-right corner plus right-edge and bottom-edge strips. Hit area 24px on fine pointers and 48px on touch. The corner is on every pane, the strips on the selected one.
- Detents: when a resize starts, faint 1px dashed accent outlines mark the sizes this pane type offers that are reachable from where it sits. The placeholder jumps to the nearest one and the pane settles in 120ms on release. The size the pane has is always one of them, also when it is none of the classes. Alt gives any size, but none that is too small for the type.
- The pane follows the pointer in between and shows what fits, with a neutral edge. The accent is on the size it will get.
- A badge at the handle reads, for example, "Medium, 336 x 216" in 12px mono, "No room for Large" when a neighbor is in the way, and with Alt "Too small for this pane" below the minimum. With a finger it stands above the corner.
- Pixels appear only in that transient badge and on the place of something new. The panel uses words (Small, Medium, Tall, Wide, Large, Extra large, plus Full width for 12-column panes) with small proportional thumbnails and a Best fit button. The Size menu of the action bar has the same words and pictures. A size chosen there is always given: what is in the way moves to the next free place.

### 9.5 The panel

- **It overlays; it never reflows the canvas.** 440px wide on the overlay tone, under the 48px top bar, so Done stays visible. If it would cover the selected pane, the canvas translates left by the overlap plus 16px (transform only, 200ms, back on close), so the focused pane is never hidden ([WCAG 2.4.11][wcag-obscured]). That goes for the pane Tab has gone to as well, while another one is selected. Where the whole canvas fits beside it (24 + 1368 + 24 + 440 = 1856px of container), the canvas translates once and stands there, whatever is selected, and the panel stays while something is dragged. The tabs go along with it then, so that the page keeps one left edge. Panes never resize. The selected pane always shows at true size, which is the preview.
- **Below 900px it comes from below.** The settings take 62% of the height and the pane they are about goes to the top of what is left, so it is seen while it changes. The house takes the whole screen: there is nothing to drag it onto. Both have a visible close button. With a finger the panel has the focus and no field in it, or the keyboard of the screen would come up, and what the house covers is inert. (System back does not close them yet: the address belongs to Home Assistant.)
- **It is no window.** The canvas goes on working beside it and nothing is inert. The keyboard goes in with Add pane, `/`, or a second Enter on a pane; Escape takes one step back, and the focus goes to the pane or the button it came from. The arrow keys and Delete mean the panel while the focus is in it.
- **Two faces.** Add has two tabs, My home and Gallery, like the tabs of the page: nav type and the 2px accent bar. The settings slide over it and have "Add" as the way back.
- **Groups, in the order of what somebody came for:** what it shows, Look, Limits, Also shown, Name and icon, Size, what is left of the device, More (closed). What a pane does by itself stands in the empty field, muted, so nobody has to fill in what is right already.
- **Metrics:** 16px side padding (the scroll bar has 8 of them at all times, so nothing jumps), group heads 14 / 20 caps, fields 36px tall (48 on touch), a label 12px over its field with 8px between, 16px between fields, 24px between groups. White space separates the groups and no line does. In the lists of a pane 1px `--line-divider` is between the rows.
- **The accent and nothing else.** The switch of a setting is accent when it is on, not the sky of a lamp. The ruler of the limits is neutral, with the normal band in `--ink-band` and ticks in `--ink-limit`; warn and alarm are told apart by their glyphs in a muted tone. The pictures of panes keep their colors: they are panes.
- Letters change the pane as they are typed, numbers after 450ms, at Enter or on blur. One field is one undo step. Escape in a number throws away what was typed, once more closes the panel. Numbers are read and written the way of the profile: "5,000" is five thousand in one language and five in another.
- **What is pressed and goes away takes the keyboard along.** So every such button says where it goes: the cross of a search to the field, a look to the field of its devices, the plus of a row to the next plus. The focus never falls to the page, where every letter is a shortcut. There is no Saved tick: the dock says what is saved.
- Duplicate and Delete are in the action bar of the pane (9.2) and not here a second time.
- **A message stands beside it** and over the dock, never on it: at its foot stands what was just added. A menu lies over a message.

### 9.6 The house and the gallery

- The UI says "pane", as the docs do.
- **Rows** are 36px, 48 with a second line for where it stands, 48 and 56 on touch. Names stand on two lines down the list, rooms on the first and what is in them on the second. What a thing says now ends at one edge at the right: numbers in 14px mono, words in body, `--on-surface-variant`, muted when it says nothing. A tick in the accent after the name: it is on this page. A room has one when all of it is, and says "5 of 6 here" before that. The plus is in a column of its own and shows on hover, on focus, and always on touch.
- **A picture of a pane** is the pane itself, live, scaled and inert, with its loops paused, on the page tone with a 4px radius. Medium in one frame of 336:216, because then all of them fill it; a look without that size stands in the middle. Chosen: a 2px accent line on its edge. Hover: 1px `--line-required`.
- **Three sizes of picture:** two beside each other in the gallery (197px, where the numbers can be read), four in the settings and at the foot of the house (95px, where the shape can). On a phone the same number, narrower.
- The gallery draws a picture when it comes near and keeps it. Sample data, also in a real house: it is a catalog.
- A new pane goes to the first free place that fits after the selected pane, or to the end of the tab, and is brought into view above the dock. It arrives selected, and the selection outline is the highlight. No timed flash: one that starts after a scroll is over before the eye arrives.
- On a screen under 600px high (a phone on its side, a browser at 200%, the keyboard of a tablet) the card of the selected pane is its name and Settings, without its looks: the list needs three rows, or nothing more can be added.
- One hint, at the foot of the house, until the first thing was added: "Drag a row onto the page, or press +".

### 9.7 First run

Before: a Welcome tab of instruction blocks that looked like panes and buttons, and nothing could be pressed. Now a tab with nothing on it asks "How do you want to start?" and shows three cards that work. `tests/start.spec.ts` goes through all of it.

- **The page.** The question in 32px, under it in a sentence what Home Assistant knows ("3 floors, 9 rooms and 70 devices"), so that somebody sees at once that Realm sees their house. Then the cards, in the columns of the grid: a half and two quarters. Under 900px one below the other.
- **A card is a picture and a button.** Build from my home (the only filled button) shows the top of the page it would make, live and with the devices of this house. From a template shows a template with those devices in it. Start empty shows the empty grid with the place of the first pane in the accent, and that is what comes next: the same grid at its true size, where that place is a button, with the house open beside it (on a phone the button opens it). The whole card can be pressed. No icons in circles, no illustrations: the panes are the most attractive thing Realm has.
- **Somebody who may not edit** gets one quiet sentence in the muted tone, and no button.
- **The window of the first two** has the frame of every window (9.8) and is as large as the screen allows. At the left (304px) the choice, at the right on the page tone the page it makes. That difference in tone is the only frame. The foot says what will be made ("5 tabs, 11 sections, 52 panes") before Cancel and Create. On a phone two steps and the whole screen, with Back in the place of Cancel. A press beside the window does not close it: somebody may have been ticking for a minute.
- A floor with some of its rooms has a dash in its box. What is only offered beside them (Heating) is not missing, so without it there is a tick.
- **The page in the picture is scaled to about 0.72,** where its smallest text can still be read. Titles of sections stand there at their true size, with "7 more" at the end of their line.
- **A pane under the pointer** fades by half and gets a 1px accent edge and the words Leave out. Where nothing hovers, one line at the top says it: "Press a pane to leave it out". When one goes, the others glide to their new places in 200ms.
- **Templates** are cards with a small picture each, the chosen one with a 2px accent edge.
- **The offer on a page of samples** is one row in the pane tone over the first section: what this page is, and Fill with my devices. It is there in edit mode too, or the panes would move.
- **Hints.** One, in the toast after something was made, where it is needed: "Press a pane for its details" (4.3). Notes to self: at most three were planned. The question in edit mode is answered by the empty grid, and the third had nothing to say. No modal tour.

### 9.8 Windows, menus and the small things

One of each, for the canvas, the panel and the windows alike. The classes begin with `ed-`, in `editor/popover.css` and `editor/windows.css`.

- **A window** (`EditorWindow`) is on the overlay tone with 8px corners, 440, 600 or 800px wide, or as large as the screen. Title in the display face and a cross at 24px from the edge (16 on a phone), the content under it, the buttons at the bottom right with the one that does it last. The only line is the one over the buttons, and a question has none. Everything in its head and foot is 44px high, whatever the pointer says.
- **The answers of a question name what happens:** Reset dashboard, Keep mine. The focus starts on the one that changes nothing.
- **A row of a list** has one button and three dots. Restore, Rename, Export and Delete side by side in every row were twenty outlined boxes in a list of five.
- **Boxes to tick are lines with an accent mark in them.** Twenty filled boxes would be the loudest thing in a window, and they all say that nothing has to be done. A setting that is on or off is a switch, in the accent.
- **To choose a device** there is one field and one chooser everywhere: icon, name, where it stands, what it says now; a press opens the house with what suits best on top.
- **Tabs** in the panel and in a window look like those of the page: nav type and the 2px accent bar.

Sources for section 9: [NN/g, modes][nng-modes]; [NN/g, drag and drop][nng-drag]; [Apple HIG, drag and drop][apple-drag]; [Grafana panel editor][grafana-editor]; [Home Assistant dashboards][ha-dash-1]; [Apple widgets][apple-widgets]; [NN/g, onboarding][nng-onboard]; [NN/g, confirmation][nng-confirm].

---

## 10. Per-device notes

One frame in base px on every device. A canvas scale enlarges it, and per-profile role tokens (3.7) set type, touch and tone. Wall and TV are forced profiles set on the device in the device menu (10.5), never inferred from width or pointer.

**The pixel rule.** A canvas scale is valid when 4px x scale x devicePixelRatio is a whole number, so the valid scales are n / (4 x devicePixelRatio). Each profile below names a target, and the scale used is the target snapped down: `floor(4 * dpr * target) / (4 * dpr)`. A 1.25 target is 1.25 at devicePixelRatio 1 and 2, 1.2 at 1.25 and about 1.167 at 1.5. A 1.125 target is 1.125 at devicePixelRatio 2 and falls to 1 everywhere else. Used raw, 1.25 puts the 4px unit on 6.25 and 7.5 device px at the common Windows scalings of 125% and 150%. Pass the grid a row height and margin that are whole device pixels, and keep hairlines out of the scale (1px below scale 1.5, 2px from 1.5 up). A fractional scale puts gutters on alternating widths and blurs hairlines ([web.dev][webdev-dpcb]; [MDN round()][mdn-round]).

### 10.1 Desktop

- The reference profile, scale 1. Larger windows use steps, not a continuous clamp. A target s applies when the container is at least 1416 x s wide (the 1368 grid plus two 24px margins): 1.125 from 1593px, 1.25 from 1770px, 1.5 from 2124px, each snapped by the pixel rule. So 1.125 takes effect only at devicePixelRatio 2, and at Windows 125% and 150% scaling a 1.25 target runs at 1.2 and about 1.167. "Above a 1680px viewport" was not enough room: a 1.25 grid is 1710px and needs about 1770 with margins. Without the 1.5 step a 2560px monitor shows a 1710px grid with about 425px empty on each side; at 1.5 the 4px unit is 6 device px. Whether 1.5 exists is the owner's D7 call. **OWNER.**
- Fine pointer: `--touch-min` 32px. Hover styles only inside `@media (hover: hover)`. A touchscreen laptop keeps desktop density; 32px already clears the 24px floor of [WCAG 2.5.8][wcag-target].
- The overview fits a 1440 x 900 laptop without scrolling (4.9).
- With the Home Assistant sidebar open the grid is 1152px and a quarter pane is 282px, so the micro trend shows beside heroes up to 110px wide. At the 992px grid (242px quarters) it does not.
- A 12px label is under the arcminute minimum at desk distance (3.7); that is accepted and is why meaning never lives in 11 or 12px type.

### 10.2 Wall tablet

- **Scale by pixel ratio:** the target is 1.25, snapped by the pixel rule (1.25 at devicePixelRatio 1 and 2, about 1.167 at 1.5), then stepped down one valid scale at a time (1.125 exists at devicePixelRatio 2) until the container divided by the scale is at least 1024px; otherwise 1. The guard applies to every step, not only to 1.25: a 1180-wide iPad has a 1148px container, which is 918 at 1.25 and 1020 at 1.125, so it runs at 1. A 1280-wide tablet at devicePixelRatio 1 has 1248, which is 998 at 1.25, so it also runs at 1, and there the wall role tokens do the enlarging (3.7 gives the arcminutes at both scales). An explicit Display size choice in the device menu may take the wall to 8 columns, never 6. These replace the single 1.15. Pin the device (model, CSS viewport, WebView version) before fixing the number.
- **Type and tone:** the wall column of 3.7; hairlines one step stronger; labels and meta in variant.
- **Touch:** `--touch-min` 48 base px, set by the profile itself and not by the pointer query (4.2), which the wall scale turns into 48 to 60 CSS px, about 8 to 10mm on a 10in tablet (verify). Controls are drawn at 40 with a 48 hit box and a 48 row pitch. Size targets in millimetres first: 44 CSS px is only about 7.5mm on a common 10in 1280-wide tablet ([NN/g][nng-touch]).
- **Short panes** hold the label, a 44px hero and its one context element (3.7), or one control row. On a single-control pane the whole pane is the target and details open from a header button (7.6). A wall M pane with a footer has no flex slot (4.6).
- **Overview** is built from M panes, ends its first screen on a band boundary, and runs in kiosk chrome.
- **Kiosk strip.** The wall never runs with no chrome. When the nav is hidden a 32px strip stays at the top, on the page tone, holding the brand mark (the way into the device menu), the alarm summary, the disconnected state and the time. On an idle wall, an unacknowledged Priority 1 that is not on the visible board turns the strip into a banner: glyph, name, state words, time in state.
- **Always on.** After 3 idle minutes (an owner setting, 1 to 10) loops ease to rest over 300ms and the layout does not change. When the idle time elapses, any open faceplate, sheet or menu closes and the board returns to its default tab, so the next person does not find a random device sheet over the overview. The first touch is swallowed only when the screen was blank (backlight off or content not legible). On a dimmed but readable screen the first touch acts, because a wall panel is also the light switch and a switch that needs two taps reads as broken. An unacknowledged Priority 1 wakes it without a touch. Dim with the device backlight; driving tablet brightness from Home Assistant is a suggestion, not verified. If only CSS is available, use at most a 15% black overlay and lift muted text to variant: a 30% overlay takes muted text to 3.45:1. Alarms are exempt from any dimming ([Apple HIG, always on][apple-always-on]; [NN/g, dark mode][nng-dark]).
- The edit button leaves the top bar; Edit layout and Import layout are in the device menu (9.1, 10.5).

### 10.3 Phone

- Container under 600px: 4 columns under 480px, 6 from 480 to 599 (`pane-evaluation.md` 5.10). S panes go two-up at 175px in compact mode (indicator glyph only; header icon and meta hidden); everything else is full width.
- `--pane-inset-x` is 8px for every pane, so the left edge stays single down the column and a half pane has 159px of content width. The two-up split follows it: 24px.
- Heroes 32, 36, 44. Labels and meta in variant. Sentence rows 16 / 24, compact tag rows 14. Input text 16px. `--touch-min` 48px, set by the profile.
- Short panes hold the label, the hero and its context, or one control row. Only the lamp zone commands and the rest of the pane opens the faceplate, because a phone page scrolls (7.6). The lamp zone is at least 48 x 76, so it clears the 48px minimum without making the whole pane a switch.
- Faceplate and palette are full-screen sheets with a visible close and system back. Toasts sit bottom center. The top bar is 48px with a tab scroller and the single worst alarm glyph with a count.
- The first screen is the overview: the alarm list, six S panes two-up (336px) and one M. Collapsing later sections to a header row with a rollup is later work.
- No pane dragging; editing uses the list mode.
- Deferred: a 48px row-tile form for single-control panes (32px lamp, two per row). It is a fourth height outside the grammar and needs the pane minimum height relaxed.

### 10.4 TV

- **Display only.** No controls are rendered: a footer row is replaced by the state line, not drawn as dead buttons. No scroll. If a remote is ever supported, focus becomes the whole interface (a d-pad reports no pointer and no hover): a 2px effective ring and a predictable left-to-right, top-to-bottom order.
- **Scale 1.75 at 1080p** (3.5 at 4K with devicePixelRatio 1). The 4px unit becomes 7 device px, the gutter 14, a 20px row 35. The effective canvas is about 1097 x 617. Columns are rounded to 132 device px, so the grid is 12 x 132 + 11 x 14 = 1738 device px (about 993 effective), and 6-wide panes (862 device px, 492 effective) still classify as wide. Side margins come to 91 device px (4.7%) and top and bottom to about 57 (5.3%), with exactly 20 grid rows (552 effective px) between them. That matches the roughly 5% safe-area guidance, which on a TV the owner controls is a comfort margin, not a standard ([Android TV][android-tv-layout]; [Fire TV][firetv]). This replaces `innerWidth / 1024` (1.875), which puts the 4px unit on 7.5 device px.
- Confirm the TV browser's real CSS viewport first; many report 1280 x 720 or 960 x 540.
- **Boards:** six to eight panes. M and larger for anything that needs a trend or a second layer; a short pane is label, a 36px hero and one context line (3.7). Show the hero and one secondary layer, and hide header meta instead of shrinking it.
- **Kiosk strip.** TV never runs with no chrome: a strip 24 effective px tall (42 device px), on the page tone, holds the alarm summary, the disconnected state and the time. It sits inside the 57px top margin, or takes one grid row (20 rows become 19) if the panel overscans; verify on the panel. TV is display-only, so an unacknowledged Priority 1 that is not on the visible board has no other way to show: it turns the strip into a banner with glyph, name, state words and time in state.
- **Layout and settings.** A TV with no input device takes its profile and settings from URL parameters (10.5) and its layout from a URL parameter or from Home Assistant storage. Do not ship the TV profile before one of those exists.
- **Tone:** hairlines at 12, 16 and 24%; labels in variant; every surface role one tone lighter (well `#0d0f12`, page `#14171b`, pane `#1a1d22`; text on that pane is 13.71, 8.81 and 5.66:1) so the ladder clears the range a TV crushes to black. Display-only means no control tones are needed. This shift is engineering judgment: confirm it with a near-black step pattern on the actual panel. TVs exaggerate saturation, so avoid large amber or red fills.
- Motion Full while someone is watching, the idle rule of the wall profile otherwise. Pixel shift or night dimming only if the panel is OLED.

### 10.5 Device menu

Every size in this spec is px, and Home Assistant's viewport tag sets `user-scalable=no` ([frontend source][ha-viewport]), so in the companion app a family member with weaker eyesight cannot pinch-zoom and the OS text size does nothing. Profiles, motion and size therefore need a home in the UI, on every screen.

- **Where.** Opened from the REALM brand mark (hit area `--touch-min`) on every profile, wall included. Stored per device.
- **Profile:** Desktop, Wall, Phone, TV.
- **Display size:** Standard, Large, Larger. These multiply the profile's scale target by 1, 1.125 and 1.25, snapped by the pixel rule.
- **Contrast:** Standard, High. High puts labels and meta in variant and moves each hairline one step stronger (the wall deltas of 3.7 and 5.8). It is also applied under `prefers-contrast: more`.
- **Motion:** Full, Calm, Off (8.5).
- **Idle minutes** (wall and TV).
- **Key.** A one-screen legend of every glyph, edge and lamp state. The language asks people to learn three priority shapes, two quality glyphs, the dashed edge, the hollow pointer and the lamp states; the key is where they look them up.
- **Edit layout** and **Import layout** on wall and TV, where the top bar has no edit button (9.1).
- Screens with no input take the same settings as URL parameters: `?profile=tv&motion=calm&size=large`.

---


## 11. Amendments to pane-evaluation.md

Every place this spec changes or settles the evaluation. Where a row is listed, this spec wins for look and values, and the evaluation keeps winning for mechanics (containers, registry, snapping, migration, tests). "Owner" means the row needs the owner's sign-off; everything in this table is a recommendation until then.

### 11.1 Rules (section 4)

| Where | The evaluation says | This spec | Why | Owner |
|---|---|---|---|---|
| R1 | Four slots, fixed header | Kept. Header is 20px. A 16px context slot sits between primary and flex. The header's right side is optional meta plus exactly one indicator | 4.3 | |
| R3 | Rows fixed, "+N more" | Kept. Pitches set: 20, 24, 32, and 48 on touch. Wide lists use cell-width columns | 4.8 | |
| R4, R18 | Tiers T1 to T3; never stretch past the fit class (templates) | Kept. T2 is exactly one context element. A bare number is capped at M height and 6 columns in the registry, not only in templates | V9 | |
| R5 and the 5.5 CSS | Under 200px the pill collapses to a status dot | Collapses to the priority or quality glyph, never a dot | a dot is a color-only code | |
| R6 | Section headers never exceed `--fs-value-lg`; floor 11px | Hero at least 2.5 times the label (2 times on TV). Section header 16px, never larger than a secondary value. Floors: 11 for capitals, digits and unit symbols, 12 for lowercase, 14 for prose. Fit is stepped | 3.6 | |
| R7 | Health channel (alarm, warn, stale) on the left bar; ok may keep a green text pill; activity in sky; mode colors `--mode-heat`, `--mode-cool` | Tab for Priority 1 and 2 only, plus a pane tint while a Priority 1 is active. Stale is a dashed edge. No green on chrome; green only as an in-band instrument fill. Activity is brightness plus a solid lit lamp, with no bar and no tint. Mode color lives on the mode glyph only, using the existing amber and sky. Three priorities with a lifecycle | 6.1, 6.2 | yes (D1) |
| R8, G-TYPE-9 | One pill holding a state word, attention states included | Header indicator: a glyph for abnormal states, a plain state word for normal ones, a tinted tag only for operator and setup states. Text never takes a status color | 6.3 | |
| R9 | Header icon tinted for alarm, warn and active | Tinted for Priority 1 and 2 only. Controllable panes move the glyph into the lamp | 6.4, 7.6 | |
| R10 | Decimals from display precision, a unit table, then a magnitude rule | Home Assistant precision first, then one unit and one decimal count per pane or column. No switching by magnitude. Three significant digits, five cells | 3.6 | |
| R11 | One `MissingState` line | Kept. Adds two dashes in the hero's own box, the dashed edge and zero layout shift | 7.8 | |
| R13, 5.11 | `--touch-min` 32 and 44; a 44px details button on panes with inner controls; whole pane is the target on single-control panes | 32 and 48 (drawn at 40), set by the forced profiles as well as by the pointer query. The body opens the faceplate; the lamp zone and footer controls act; the footer box is a dead zone. The whole-pane target and its details button survive only on wall single-control panes. Consequential commands arm, then execute, with a 10s window | 44 CSS px is about 7.5mm on a 10in tablet; the body-opens-detail convention matches a faceplate; a phone page scrolls | yes |
| R14, G-TYPE-14 | Pulses only for true alarms; loops stop under reduced motion; a static ring under reduced motion | Blink means unacknowledged Priority 1: 1 Hz, 60s limit, acknowledge. A Full, Calm, Off setting; Calm, Off and the OS reduced-motion setting all replace the blink with the static ring. Loops must be bound to live data | section 8 | |
| R16, D3 | Cell 3 x 4 | Unchanged. Wall and TV short heroes are 44 and 36, sized so a short pane keeps its context, instead of moving to a 5-row cell | 3.7 | |
| R17 to R20, D4 | Bands; attention first; at most 7 sections | Kept. Adds: the first screen of a shipped template tab is a complete overview (bands of 104, 216 and 216 on a laptop). Order is a fixed authoring order with the top-bar summary pointing at alarms. No live re-sorting | V16, V17 | yes (D4) |
| R21 | Neutral header rule with a rollup pill | Kept. The rollup is the priority glyph plus a count. Title line box 24 from the row top and 4 from its bottom; the rule runs on the title's center line, not under it | 4.9 | |

### 11.2 Size system and tokens (section 5)

| Where | The evaluation says | This spec | Why | Owner |
|---|---|---|---|---|
| Section 1, "What stays" | Chart geometry changes are limited to removing size caps and correctness fixes | Shapes and hexes stay. Instruments gain limit ticks, bands, fixed scales and end dots; the default single series turns sky; the dial is capped at 180px | V2 | yes: preview Gauge, Tank, Plot |
| 5.2 | Chrome of about 36px; capacity S 86, M 198, XL 310; body 68, 180, 292 | 20px header, head gap 4 or 8, bottom inset 8 or 12. Content height including the header is 88, 196 and 308; body 64, 168 and 280. Re-measure the fit table after the hero change. By frame arithmetic (today's 18px header and gap become 24) Network (84) no longer clears S at 90 against 88 and Starlink (81) has 1px spare, but the evaluation's own browser measurement after S0 already found both overflowing S, so both stay M until they get a compact layout. Weather (180) no longer clears M: 180 - 18 + 28 + 8 = 198 against 196, and it takes the M composition of 4.5 | 4.3 | |
| 5.5 padding | 8 x 12 for S and M, 12 x 16 when tall; one `--pane-gap` | Top 8 and sides 12 in every class; bottom 8 or 12; the border counted inside the inset with `calc()`. `--pane-head-gap` and `--stack-group` replace `--pane-gap`. The tall 12 x 16 step is withdrawn | headers and labels align across a band | |
| 5.5 "background, border, radius and status stripe unchanged" | Unchanged | Pane edge 8% (was 6%). Radii 2, 4, 8. The 2px left border becomes a 4px status tab drawn as a pseudo-element, for Priority 1 and 2 only. An active Priority 1 also tints the pane background (12% or 24% red) | 5.2, 5.3, 6.2 | yes (radius, alarm tint) |
| 5.5 L split | `2fr 3fr` | Hero plus chart: content-sized primary (minimum 200) and a 16px gap. Two-up: 312 + 32 + 312 with a hairline | 4.6 | |
| 5.6 hero | 30, 36, 44; a solo hero grows to 56; `--fs-hero-min` 22; `--hero-weight` 400; a continuous fit-to-width clamp | 32, 44, 56 (wall 44, 64, 80; phone 32, 36, 44; TV 36, 56, 72). No growth past the class step: the `.tile--solo` fluid rule and `--fs-hero-max` are removed. Fit is stepped: a hero that does not fit drops a whole step, down to the 20px floor. Weight 500 at 32 and 400 above; 600 and 500 on wall and TV | 3.4, 3.6 | yes (D12) |
| 5.6 tokens | `--fs-value-lg` 30, `--fs-value-sm` 15, `--fs-title` 15, `--track-caps-wide` 0.14em, unit `max(caption, 0.5em)`, `--unit-gap` 0.2em as a flex gap | 32, 14, 16, 0.12em, plus `--track-caps-sm` 0.08em, `--track-caps-narrow` 0.04em, `--track-tight` -0.02em and `--type-context`. The unit steps 12, 16, 20 by height class through `--unit-size`. `--unit-gap` becomes 4px and is the unit's left margin, not a flex gap, because the baseline strut is a flex item | 3.5, 4.7 | |
| 5.5, 5.6 `--fit-inset` | `calc(2 * var(--pane-pad-x))` | `calc(2 * var(--pane-inset-x))`; `--pane-pad-x` is retired | 4.2 | |
| 5.6 status alias | `--status-info: var(--status-active)` | The same direction (6.6). The first draft of this spec had it reversed; pasting both blocks would have made a cycle and left both tokens invalid | 6.6 | |
| 5.6 series | `--series-sun` and `--series-light`, both amber | Kept, with the sun glyph named in the amber row of the contract | 6.1, 6.6 | |
| 5.5 header meta | Meta at `--fs-micro`, 11px | `--type-meta`, 12px: meta has lowercase, and 11px is for capitals, digits and unit symbols | 3.6 | |
| 5.5 footer | `gap: var(--space-1)`, 4px between footer controls | 8px between peers (the Row rung) | 4.1 | |
| 5.5 side layout | `column-gap: var(--space-3)`, 12px; primary `align-self: center` | 16px (`--col-gap`); the hero column is top-aligned at y = 36 | 4.1, 7.4.1 | |
| 5.1 grid math | Grid 1352 and quarter 332 with the sidebar collapsed on a 1440 screen | 1336 and 328 under the 24px margin. The margin is a clamp, so the grid holds at 1248 from a 1280 to a 1296px container | 4.9 | |
| 5.6 tokens | Adds `--text-faint` `#808ca4`, `--mode-heat` `#fb923c`, `--mode-cool` `#38bdf8`; `--edit` amber; `--series-1` green | None of the three new hexes. `--edit` is the accent. `--series-1` is sky | palette unchanged; one meaning per hue | yes (series) |
| 5.6 Hero word | State words in the hero font, allowed to shrink below the hero floor | Display face, capitals, one rung below the class numeral (24, 32, 44), 600 when active and 500 at rest, stepped fit decided from the longest word of the state set, floor 20, humanized first | words gain nothing from fixed width, and a continuous fit gives every word its own size | |
| 5.6 visuals | Remove the caps; the visual fills the flex slot | The trend fills its slot. The dial is capped at 180px and the rest goes to a trend | 7.4 | |
| 5.6 fit constant | Mono digits are about 0.6em | Exact for IBM Plex Mono and for JetBrains Mono (both 0.60em). Share Tech Mono is 0.54em, so the formula under-sizes today | 3.1 | |
| 5.7 | List rows 28 read-only and 32 tappable; `TrendSlot` is area plus line | 20, 24, 32, and 48 on touch. `TrendSlot` gains band, limit lines, end dot, span label, fixed scale and a held last sample | 4.8, 7.3 | |
| 5.9 | Bottom-right handle only; px in size labels (against G-EDIT-2) | Adds edge strips and larger hit areas. Pixels only in the transient resize badge; words in the inspector | 9.4 | |
| 5.11 | Desktop clamps to 1.33 above 1680; wall 1.15; TV `innerWidth / 1024`; role floors | Desktop targets 1, 1.125, 1.25 and 1.5 by container width (1593, 1770, 2124px), each snapped down to n / (4 x devicePixelRatio). Wall target 1.25, snapped, with the 1024px column guard on every step. TV 1.75 with 132 device px columns. Role values in 3.7. Tone and hairline deltas per profile | whole device pixels | yes (D7) |
| 5.11 `canvasScale()` | `if (editing) return 1` | Edit mode keeps the view scale once drag at scale is verified; until then edit mode is offered at scale 1 only and the shift is a known exception to 9.1 | zero layout shift (9.1) | |
| 5.11 chrome | TV has no chrome; the wall strip may be hidden | Wall and TV always keep a kiosk strip with the alarm summary, the connection state and the time. Profile, size, contrast and motion are set in the device menu | 10.2, 10.4, 10.5 | |
| 5.13 | History plumbing before flex slots go wide | Unchanged, and now a hard prerequisite for sections 7.1 to 7.3. Learned bands and projections also need long-term statistics | | |

### 11.3 Findings and owner decisions (sections 6.2 and 9)

| Where | The evaluation says | This spec | Owner |
|---|---|---|---|
| G-TYPE-1 | One hero role, stepped | Settled at 32, 44, 56 | |
| G-TYPE-2 | Rename `info` to `active`; selected chips use `--accent` | `active` stays sky and means process. Selected is an accent bar plus an `--on-surface` label, not a tinted chip | |
| G-TYPE-3 | No rule means idle; whether green bars go is D1 | No rule means idle, and ok is never painted on chrome. An in-band instrument fill may be green | yes (D1) |
| G-TYPE-6 | Split faint into `--text-faint` and `--stroke-faint` | Three text tones. Faint text moves up to muted. `--stroke-faint` is kept | |
| G-TYPE-7 | Keep Share Tech Mono at 400, or load a mono with real weights | Load IBM Plex Mono, with JetBrains Mono as the runner-up. One mono per product. Barlow Semi Condensed replaces Barlow Condensed. `font-synthesis: none`. The gate in 3.3 confirms it | yes |
| G-TYPE-12 | Body role 14px Barlow in variant | Same | |
| D1 | Gray when normal: yes, preview first | Neutral chrome, colored instruments. Preview on Showcase before it ships | yes |
| D2 | `--fill-normal` aliased to the accent cyan | Sky for unevaluated fills and tank liquid; green (`--fill-in-band`) for gauge, bar and ring fills whose configured limits are met; all-sky is the fallback. Cyan belongs to the operator | yes |
| D6 | Merge the nav into the top bar | Assumed: one 48px bar carrying the alarm summary, the connection slot and the device menu | yes |
| D8 | Confirm sheet for vehicle unlock; hold or confirm for irrigation on touch | Unlock arms, then executes. Irrigation starts at once and shows Stop with the remaining time | yes |
| D9 | Move the purifier glow off the text | Remove it. No glow anywhere | yes |
| D10 | Upload series to violet `#a78bfa` | No violet. Upload mirrored below zero in solid sky, and neutral arrows | yes |
| D11 | Dismissible Welcome with real cards | Same, as three working cards | yes |
| D12 | Direction A or B, decide after C17 | A hybrid: A's capital labels, state words and mono numerals, on new faces; larger heroes, with B-scale values on wall and TV; sentence case only for free text; no sans heroes | yes |
| Repo `CLAUDE.md`, phase 15 item 6 | Toasts are the primary command feedback; pane flash is polish | Reversed: the pane answers first (8.6) | |

Unchanged and reinforced by the research: R2 (top-left anchor), R12 (truth before fill), R15 (profiles set explicitly), R19 (gutters at 3, 6, 9), R22 (thirds are desktop-only), G-TYPE-4 and G-TYPE-5 (role tokens, natural-case strings), G-TYPE-10 (mdi only), G-TYPE-11 (units verbatim), G-TYPE-13 (series tokens).

**Considered and kept.** Critic fixes that were not taken as written, and why. Everything else the critics raised is applied in place.

- **Whole-pane target on every coarse pointer** (asked for twice). Kept to the wall profile. A phone page and an unprofiled tablet scroll, and controls that fire during a scroll are a documented complaint, so there only the lamp zone commands. The hit-size problem is solved by the larger lamp zone (at least 48 x 76) instead.
- **TV short hero at 48 to hold the 2.5 times rule.** Went the other way: 36 with a context line, and the rule carries a stated TV exception (2 times). On a display-only screen a bare number is the worse failure. Wall short hero 48 became 44 for the same reason.
- **Rest-state hero word in muted.** Variant at weight 500. Muted on a value is reserved for stale and last-known data, so a resting state must not use it; the solid lamp carries the across-the-room difference between on and off.
- **Unacknowledged Priority 1 tint at 12%, removed on acknowledge.** Took the stronger ladder (24% unacknowledged, 12% acknowledged), because an acknowledged leak is still a leak. The quieter version is the named owner fallback.
- **Header icons off by default on single-entity panes.** Icons stay on. The owner has not asked for fewer, they help a family member find a pane, and the same critic pass warns that the board gets plainer before it gets richer. The icon-off board is an owner preview, and the ragged label start is documented in 4.3 so nobody fixes it per pane.
- **Desktop scale stays at 1 when devicePixelRatio is 1.25 or 1.5.** Replaced by snapping the target down to a valid scale (1.2 and about 1.167), which satisfies the same pixel rule without giving up scaling on the commonest Windows settings.
- **Hero word steps of 24, 32, 40 (wall 32, 40, 48; phone 20, 24, 32).** Used one rung below the numeral on the existing ladder (24, 32, 44; wall 32, 44, 44; phone 24, 24, 32), which adds one size and not two, and added the rule that fit is decided from the longest word of the state set, which is what actually stops LOCKED and UNLOCKED from differing.
- **Priority 2 numeral moved below the centroid at 11px.** Superseded by marks in place of numerals; the geometry is kept in 7.7 as the drawn alternative if the owner prefers plant numerals.
- **Unit gap of 2px.** 4px, kept under the evaluation's `--unit-gap` name. Mono digits carry about 2px of side bearing, and 2 + 2 read as attached in the 44 and 56px steps. Verify by eye.
- **Wall meta at 14 / 20 and a 20px wall context slot.** Kept 14 / 16 and a 16px slot, which is what lets the wall short frame close at exactly 104 with its context.
- **Status tab spanning y = 8 to height - 8 at 3px.** Took the border-box correction from that fix, and the 4px width and 4px inset from the alarm-visibility fix.
- **Starlink "has 1px spare at S".** True on paper, but the evaluation's browser measurement already shows it overflowing S, so the row says both.
- **TV grid as 992 effective px with 92px margins.** Took the other option offered: state the rounding (132 device px columns, a 1738px grid, 91px margins), which is what lands on whole device pixels.
- **Green fill wherever limits are met.** Applied to gauge arcs, bars and rings. Tank liquid stays sky: the liquid is the commodity, the owner knows it as blue, and its limits are drawn on the scale.
- **Solid lamp as a wall-only option.** Solid on every profile, with the tinted lamp as the one owner fallback, so a light looks the same on the phone and on the wall.
- **"One feature row at regular height" against three rows at L.** Both kept, with L named as the exception: it is regular height but has a flex column to spare.

---

## 12. Implementation order

Ordered for the biggest visible gain at the least risk, with one more rule: no release only subtracts. The owner asked for attractive and fun, so the first step that takes color out of the chrome (step 4) also puts scales, ticks and lit lamps into the instruments. Steps 1 to 3 are tokens and CSS only and can ship before any pane is migrated. Nothing here reorders the evaluation's S0 to S4 plan; it says what the look work rides on.

| Step | What | Visible gain | Risk | Needs |
|---|---|---|---|---|
| 0 | No code. Owner previews: fonts (3.3), neutral chrome (D1), instrument fills (in-band green against all-sky, D2) and `--series-1` in sky, the solid lamp with ten lights on, the alarm tint, the priority mark against numerals, header icons on against off, the capped Sankey ribbons, radii. Pin the wall tablet and read the TV's real viewport | decisions | none | the three screens |
| 1 | **Stop faking weights.** `font-synthesis: none`; drop 700 from every mono token and rule; load real weights; remove the global 0.01em tracking; add the smoothing lines and `color-scheme: dark` | the smeared digits and the zeros that read as eights go away on every pane at once | very low: two files (`main.tsx` font link, `tokens.css`) | step 0 for the face swap; the rest can ship today with the current faces |
| 2 | **Add the tokens** from 3.5, 4.2, 5.8, 6.6 and 8.1 next to the existing ones, with the old names aliased. Extend stylelint to spacing and radius | none yet | very low: additive | |
| 3 | **Quiet the chrome, CSS only.** Section title to 16px at x = 12 with the neutral 1px rule on its center line; top bar to the page tone; remove every glow and the status-colored section rules; edit chrome to the accent; hover rules inside `@media (hover: hover)`; the one focus ring; radii through tokens with the nesting rule | the page reads calmer and data starts to outrank chrome | low | |
| 4 | **Status semantics plus the first instruments, in one PR.** No rule means idle; ok is not painted on chrome; the left border becomes the status tab and an active Priority 1 tints its pane; recording, running and heating leave red and amber; the alarm blink gets its 60s limit and the static ring for Calm and reduced motion. It ships with `RangeStrip` (the thresholds already live in pane props), limit ticks on Gauge and Bar, the Tank redraw (7.4.1) and the solid lamp as a state indicator. None of those need history | two real alarms become the only color in the chrome, and in the same release the instruments gain scales, limits and lit lamps, so the board gets richer as it gets calmer | low in code for the semantics, medium for the four instrument changes, high in look | D1 and D2 previews |
| 5 | **The frame.** Insets through `calc()`, the 20px header row, 12px Semi Condensed labels, the head gap, the shared left edge. Ship it with the slot anchoring of the evaluation's S1 for migrated panes; do not top-anchor legacy bodies on their own (the note in `components.css` explains why) | bands line up as rows | medium: every pane's chrome moves a few px; re-run the fill harness | step 2 |
| 6 | **The hero.** `Hero` at 32, 44, 56 on the single-value panes, the shared primary baseline for multi-part panes, registry caps for bare numbers, the range strip re-seated in the context slot, and the stopgap context of 7.1 (time in state for discrete states, today's high and low from statistics for analog values) | the "small lost number" complaint ends | medium | step 5 |
| 7 | **Trends.** The history cache (5.13) first. Then the banded `TrendSlot` in its well, the micro trend, projections and change-against-24 h context lines | panes stop looking incomplete; with step 4 this is the largest single gain | medium to high: new primitives and data plumbing | 5.13 |
| 8 | **Alarms.** `AlarmIndicator` with marks, the annunciator window, the top-bar summary on the existing `AlarmChips`, the alarm sheet with ACKNOWLEDGE and SNOOZE, alert-entity mapping | alarms are found from any tab and can be acknowledged with an undo | medium; needs alert entities defined in Home Assistant | step 4 |
| 9 | **Controls.** The control recipe and stroke rule, `--touch-min`, the lamp's hit zone and tap grammar, guards, the slider scroll guard, pane-first command feedback, the faceplate template | status and buttons stop looking alike | medium | step 5 |
| 10 | **Edit mode.** The tinted bar, the dock, the overlay inspector, the "Before edit" snapshot, visible drag, swap and resize feedback, palette previews | no layout shift; the edited pane shows at true size | medium | step 3 |
| 11 | **Devices.** Snapped scales, wall and TV role tokens and tone deltas, the device menu, the kiosk strip, the disconnected banner, the idle state, the Motion setting | wall and TV stop being a laptop layout | medium; needs the real hardware | step 6 |

Mechanical migrations that ride along: 155 literal font sizes and 141 literal letter-spacings to role tokens (the evaluation's C24), 207 literal spacing values to the scale, 39 literal radii to tokens, about ten literal white-alpha borders to the three line tokens, 36 faint-text rules up to muted.

Acceptance checks to add to the pane harness: the half-scale digit capture (3.3); a DOM test that every non-idle pane renders a glyph and a word; the calm-page test (6.6); contrast for every text token on every surface token, the two alarm tints included; zero layout shift between normal and unavailable; the fill rule of 4.3; every offered size against the frame table of 4.6 per profile and pointer class; and the content-to-content invariant of 4.9.

Still to verify on real hardware: the mono bake-off and hero weights; label width at 175px; the wall tablet's model, pixel ratio and WebView; the wall short pane at a 44px hero with its context line, and the TV short pane at 36; the TV's CSS viewport and whether its near-black steps survive; whether the well recess (1.09:1) reads on the wall tablet; the alarm tint from across the room; the degree unit's cap-line offset per face; `sans-serif-condensed` as a fallback on Android; whether a dotted zero holds at 12px on the owner's 1x monitor. Still to verify in code: the recorder statistics call for the stopgap context; swap against react-grid-layout's drag-stop handling; drag at a canvas scale above 1.

---

## 13. Sources

Every URL this spec cites, grouped. A note in parentheses says how far a source was read or how much weight it can carry.

### 13.1 Industrial HMI and alarm practice

- Hollifield, The High Performance HMI (ISA): <https://www.isa.org/web/acom/article/the-high-performance-hmi>
- ISA, Modern DCS graphics: Level 1 overview displays: <https://www.isa.org/web/acom/article/modern-dcs-graphics-level-1-overview-displays>
- ISA-101.01 contents and figure list: <https://www.isa.org/documents/d/isa-public/isa-101-01-toc> (titles only; the standard is paywalled)
- ISA-TR101.02 contents and figure list: <https://www.isa.org/documents/d/isa-public/tr101-02-toc> (titles only)
- ASM Consortium, Why Gray Backgrounds for DCS Operating Displays: <https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/February%2028%202011%20-%20Why%20Gray%20Backgrounds%20for%20DCS%20Operating%20Displays.pdf>
- Opto 22, Building an HMI that Works (High Performance HMI white paper): <https://documents.opto22.com/2061_High_Performance_HMI_white_paper.pdf>
- EEMUA 201 Edition 3, contents and figure list: <https://www.eemua.org/getattachment/4c0caa84-0123-423f-b663-a680af961783/Contents-EEMUA-Publications-201-Edition3-July-2019.pdf> (titles only)
- Inductive Automation, High Performance HMI techniques: <https://docs.inductiveautomation.com/docs/8.1/ignition-modules/vision/common-tasks-in-vision/high-performance-hmitechniques>
- Ignition Perspective, Moving Analog Indicator: <https://docs.inductiveautomation.com/docs/8.1/appendix/components/perspective-components/perspective-display-palette/perspective-moving-analog-indicator>
- Ignition, Quality codes and overlays: <https://docs.inductiveautomation.com/docs/8.1/platform/tags/quality-codes-and-overlays>
- Tridium Graphics Standards Guide, October 2022: <https://www.tridium.com/content/dam/tridium/en/documents/document-lists/Tridium-Graphics-Standards-Guide-Oct2022.pdf>
- Chemical Processing, the ASM and NOVA Chemicals operator study (2006): <https://www.chemicalprocessing.com/articles/2006/041>
- Yokogawa, ISA-101: toward a more effective HMI strategy: <https://www.yokogawa.com/us/library/resources/media-publications/isa-101-toward-a-more-effective-hmi-strategy/>
- Home Assistant, Alert integration: <https://www.home-assistant.io/integrations/alert/>
- UNC Charlotte, Control System Graphics appendix (Niagara point status colors): <https://facilities.charlotte.edu/wp-content/uploads/sites/1297/2024/05/09_Appendix_Control-System-Graphics.pdf> (search summary only)
- Smith and Mosier, Guidelines for Designing User Interface Software (1986), data display: <https://hcibib.org/sam/2.html>

### 13.2 Dashboards and data display

- Stephen Few, Common Pitfalls in Dashboard Design: <https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf>
- Stephen Few, Bullet Graph Design Specification: <https://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf>
- Stephen Few, Dashboard Design for Real-Time Situation Awareness: <https://www.perceptualedge.com/articles/Whitepapers/Dashboard_Design.pdf>
- Stephen Few, Practical Rules for Using Color in Charts: <https://www.perceptualedge.com/articles/visual_business_intelligence/rules_for_using_color.pdf>
- Edward Tufte, Sparkline theory and practice: <https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/>
- NN/g, Dashboards: making charts and graphs easier to understand: <https://www.nngroup.com/articles/dashboards-preattentive/>
- NN/g, Visual hierarchy: <https://www.nngroup.com/articles/visual-hierarchy-ux-definition/>
- NN/g, Proximity principle in visual design: <https://www.nngroup.com/articles/gestalt-proximity/>
- NN/g, The principle of common region: <https://www.nngroup.com/articles/common-region/>
- Grafana, Stat panel: <https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/stat/>
- Datadog, Query Value widget: <https://docs.datadoghq.com/dashboards/widgets/query_value/>
- Apple Human Interface Guidelines, Widgets: <https://developer.apple.com/design/human-interface-guidelines/widgets> (the HTML page is an empty shell to fetchers; read through Apple's data endpoint)
- Home Assistant, A Home-Approved Dashboard, chapter 1: <https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/>
- Home Assistant, A Home-Approved Dashboard, chapter 2 (sections grid, tile research): <https://www.home-assistant.io/blog/2024/07/26/dashboard-chapter-2/>
- Home Assistant, Tile card: <https://www.home-assistant.io/dashboards/tile/>
- Home Assistant frontend, ha-tile-icon.ts: <https://raw.githubusercontent.com/home-assistant/frontend/dev/src/components/tile/ha-tile-icon.ts>

### 13.3 Typography

- FAA Human Factors Design Standard, chapter 5 (2007 display update): <https://hf.tc.faa.gov/hfds/download-hfds/hfds_pdfs/dot_faa_tc_07_11.pdf>
- Legge and Bigelow, Does print size matter for reading? (2011): <https://legge.dl8.umn.edu/sites/legge.psych.umn.edu/files/2020-08/Legge%20Bigelow%202011%20Does%20size%20matter%20for%20reading%3F%20A%20review%20of%20findings%20from%20vision%20science%20and%20typography.pdf>
- Sawyer, Dobres, Chahine and Reimer, glance legibility of typeface width and case (HFES 2017): <https://flatisbad.com/resources/Sawyer-HFES17.pdf> (one typeface, single words; indicative, not exact for Barlow)
- Butterick's Practical Typography, All caps: <https://practicaltypography.com/all-caps.html>
- Butterick's Practical Typography, Letterspacing: <https://practicaltypography.com/letterspacing.html>
- Butterick's Practical Typography, Monospaced fonts: <https://practicaltypography.com/monospaced-fonts.html>
- IBM Carbon, Type sets: <https://carbondesignsystem.com/elements/typography/type-sets/>
- Apple Human Interface Guidelines, Typography: <https://developer.apple.com/design/human-interface-guidelines/typography>
- Material 3 type scale, via the Flutter TextTheme reference: <https://api.flutter.dev/flutter/material/TextTheme-class.html>
- Fontsource metadata, Share Tech Mono (one weight, Latin subset): <https://api.fontsource.org/v1/fonts/share-tech-mono>
- Capsize font metrics, Barlow Semi Condensed: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/barlowSemiCondensed/index.mjs>
- Capsize font metrics, JetBrains Mono: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/jetBrainsMono/index.mjs>
- Capsize font metrics, IBM Plex Mono: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/iBMPlexMono/index.mjs> (fetched 2026-12-24: cap height 698, x-height 516, advance 600, ascent 1025, descent 275 per 1000)
- Capsize font metrics, Martian Mono: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/martianMono/index.mjs> (default width only: advance 700 per 1000; the 0.60em figure at width 75 is the critics' measurement, not confirmed here)
- JetBrains Mono: <https://www.jetbrains.com/lp/mono/>
- JetBrains Mono wiki, OpenType features: <https://github.com/JetBrains/JetBrainsMono/wiki/OpenType-features> (fetched 2026-12-24; lists no plain-zero feature)
- Barlow issue 69, tabular figures wobble: <https://github.com/jpt/barlow/issues/69>
- Barlow issue 81, tabular figure misalignment: <https://github.com/jpt/barlow/issues/81>
- Google Fonts request for the three families: <https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&family=Barlow:wght@400;500&family=IBM+Plex+Mono:wght@400;500;600&display=swap> (fetched 2026-12-24, seven faces) (fetched 2026-12-24; seven faces returned)
- MDN, font-synthesis: <https://developer.mozilla.org/en-US/docs/Web/CSS/font-synthesis>
- MDN, text-box-trim: <https://developer.mozilla.org/en-US/docs/Web/CSS/text-box-trim>
- MDN, font-smooth: <https://developer.mozilla.org/en-US/docs/Web/CSS/font-smooth>
- MDN, FontFaceSet.ready: <https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/ready>
- Francesco Bedussi, The @font-face rule does not work in the shadow DOM: <https://blog.francescobedussi.it/til/The-font-face-rule-does-not-work-in-the-shadow-DOM>
- NIST, SI unit rules and style conventions checklist: <https://physics.nist.gov/cuu/Units/checklist.html>
- Microsoft Typography, character design standards: figures: <https://learn.microsoft.com/en-us/typography/develop/character-design-standards/figures>
- A List Apart, Setting Type on the Web to a Baseline Grid: <https://alistapart.com/article/settingtypeontheweb/>
- A List Apart, Web Typography: Designing Tables to be Read, Not Looked At: <https://alistapart.com/article/web-typography-tables/>
- CSS-Tricks, 16px or larger text prevents iOS form zoom: <https://css-tricks.com/16px-or-larger-text-prevents-ios-form-zoom/>
- Baymard Institute, Readability: the optimal line length: <https://baymard.com/blog/line-length-readability>
- Design Observer, Dashboard Type (MIT AgeLab glance research): <https://designobserver.com/dashboard-type/>
- B612, the Airbus cockpit typeface: <https://github.com/polarsys/b612>

### 13.4 Spacing, layout and density

- IBM Carbon, Spacing: <https://carbondesignsystem.com/elements/spacing/overview/>
- IBM Carbon, 2x Grid usage: <https://carbondesignsystem.com/elements/2x-grid/usage/>
- Atlassian Design System, Spacing: <https://atlassian.design/foundations/spacing>
- Microsoft Fluent 2, Layout: <https://fluent2.microsoft.design/layout>
- Android Developers, Grids and units: <https://developer.android.com/design/ui/mobile/guides/layout-and-content/grids-and-units>
- Material Design 1, Metrics and keylines: <https://m1.material.io/layout/metrics-keylines.html>
- Cloud Four, The Math Behind Nesting Rounded Corners: <https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/>
- Apple Human Interface Guidelines, Layout: <https://developer.apple.com/design/human-interface-guidelines/layout> (read through Apple's data endpoint)
- Mark Boulton, Whitespace (A List Apart): <https://alistapart.com/article/whitespace/>
- GitHub Primer, Layout: <https://primer.style/product/getting-started/foundations/layout/>
- web.dev, Pixel-perfect rendering with devicePixelContentBox: <https://web.dev/articles/device-pixel-content-box>
- MDN, CSS round(): <https://developer.mozilla.org/en-US/docs/Web/CSS/round>
- Android Developers, TV layouts: <https://developer.android.com/design/ui/tv/guides/styles/layouts> (the page gives two different margin figures; used as a range)

### 13.5 Color, contrast and accessibility

- W3C, Understanding SC 1.4.3 Contrast (Minimum): <https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html>
- W3C, Understanding SC 1.4.11 Non-text Contrast: <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html>
- W3C, Understanding SC 1.4.1 Use of Color: <https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html>
- W3C, Understanding SC 2.2.2 Pause, Stop, Hide: <https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html>
- W3C, Understanding SC 2.3.1 Three Flashes or Below Threshold: <https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html>
- W3C, Understanding SC 2.4.13 Focus Appearance: <https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html>
- W3C, Technique C40: two-color focus indicator: <https://www.w3.org/WAI/WCAG22/Techniques/css/C40>
- W3C, Understanding SC 2.5.8 Target Size (Minimum): <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
- W3C, Understanding SC 2.5.7 Dragging Movements: <https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html>
- W3C, Understanding SC 2.5.2 Pointer Cancellation: <https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html>
- W3C, Understanding SC 2.1.4 Character Key Shortcuts: <https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html>
- W3C, Understanding SC 2.2.1 Timing Adjustable: <https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html> (used as direction: the arm window is a safety timeout that can be re-armed, not a session limit)
- W3C, Understanding SC 2.4.11 Focus Not Obscured (Minimum): <https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html>
- W3C ARIA Authoring Practices, Modal dialog pattern: <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>
- APCA in a Nutshell: <https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html> (candidate method for WCAG 3, not normative)
- Material color utilities, color_spec_2021.ts (surface tones and outlines): <https://github.com/material-foundation/material-color-utilities/blob/main/typescript/dynamiccolor/color_spec_2021.ts>
- Atlassian Design System, Elevation: <https://atlassian.design/foundations/elevation>
- IBM Carbon, Color: <https://carbondesignsystem.com/elements/color/overview/>
- IBM Carbon, Status indicator pattern: <https://carbondesignsystem.com/patterns/status-indicator-pattern/>
- IBM Carbon, Data visualization color palettes: <https://carbondesignsystem.com/data-visualization/color-palettes/>
- Astro UXDS status system: <https://github.com/wkbrd/astro-www/blob/main/src/pages/patterns/status-system.md> (a GitHub copy of the page source; the live page did not render)
- Okabe and Ito, Color Universal Design: <https://jfly.uni-koeln.de/color/>
- Apple Human Interface Guidelines, Dark Mode: <https://developer.apple.com/design/human-interface-guidelines/dark-mode> (read through Apple's data endpoint)
- NN/g, Dark mode: <https://www.nngroup.com/articles/dark-mode/>
- Amazon Fire TV design and user experience guidelines: <https://developer.amazon.com/docs/fire-tv/design-and-user-experience-guidelines.html>

### 13.6 Interaction, motion and devices

- W3C, Media Queries Level 4 (pointer and hover): <https://www.w3.org/TR/mediaqueries-4/>
- MDN, the pointer media feature (primary input only): <https://developer.mozilla.org/en-US/docs/Web/CSS/@media/pointer>
- NN/g, Modes in user interfaces: <https://www.nngroup.com/articles/modes/>
- Home Assistant frontend, viewport meta template (`user-scalable=no`): <https://raw.githubusercontent.com/home-assistant/frontend/dev/src/html/_meta_viewport.html.template>
- Home Assistant, Get Recorder statistics action: <https://www.home-assistant.io/actions/recorder.get_statistics/> (the documented form; the WebSocket call the frontend uses is undocumented)
- Home Assistant community, Disable buttons and sliders while scrolling on Android: <https://community.home-assistant.io/t/disable-buttons-sliders-etc-while-scrolling-on-android/710170> (search summary only)
- Home Assistant community, Prevent sliders from moving accidentally when scrolling: <https://community.home-assistant.io/t/prevent-number-entities-sliders-from-moving-accidentally-when-scrolling-through-entities/674822> (search summary only)
- NN/g, Touch targets on touchscreens: <https://www.nngroup.com/articles/touch-target-size/>
- NN/g, Response times: the 3 important limits: <https://www.nngroup.com/articles/response-times-3-important-limits/>
- NN/g, Confirmation dialogs: <https://www.nngroup.com/articles/confirmation-dialog/>
- NN/g, Animation duration: <https://www.nngroup.com/articles/animation-duration/>
- NN/g, Designing empty states: <https://www.nngroup.com/articles/empty-state-interface-design/>
- NN/g, Onboarding tutorials: <https://www.nngroup.com/articles/onboarding-tutorials/>
- NN/g, Drag and drop: <https://www.nngroup.com/articles/drag-drop/>
- NN/g, Flat UI elements attract less attention and cause uncertainty: <https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/>
- Home Assistant architecture discussion 740 (command state and grace period): <https://github.com/home-assistant/architecture/discussions/740>
- Smashing Magazine, How to manage dangerous actions in user interfaces: <https://www.smashingmagazine.com/2024/09/how-manage-dangerous-actions-user-interfaces/>
- Material Components, Motion tokens: <https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md>
- Material 3 state layer tokens, via Flutter's token export: <https://flutter.googlesource.com/mirrors/flutter/+/df64ca0b111147d4ebc71bc8775823617faa82e4/dev/tools/gen_defaults/data/state.json>
- IBM Carbon, Motion: <https://carbondesignsystem.com/elements/motion/overview/>
- Heer and Robertson, Animated Transitions in Statistical Data Graphics (2007): <https://idl.uw.edu/papers/animated-transitions> (abstract page only)
- Grafana, Panel editor overview: <https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/panel-editor-overview/>
- Apple Human Interface Guidelines, Motion: <https://developer.apple.com/design/human-interface-guidelines/motion>
- Apple Human Interface Guidelines, Drag and drop: <https://developer.apple.com/design/human-interface-guidelines/drag-and-drop>
- Apple Human Interface Guidelines, Always On: <https://developer.apple.com/design/human-interface-guidelines/always-on>
- Android Developers, Always-on apps and ambient mode: <https://developer.android.com/training/wearables/always-on> (written for watches; used as direction only)
- Qt, Embedded UX design principles: design for the conditions of use: <https://www.qt.io/software-insights/embedded-ux-design-principles-design-for-the-conditions-of-use> (a guest article by Creative Navy)

### 13.7 Exemplars and critique

- InsideEVs, interview with Rivian's design chief on the Gen 2 interface: <https://insideevs.com/news/742830/rivian-software-artwork-hammoud-interview/>
- Home Assistant community, SCADA-style dashboard with an interactive dog: <https://community.home-assistant.io/t/dashboard-with-interactive-bullmastiff/1019339>
- Sci-Fi Interfaces (Chris Noessel), fuigetry: <https://scifiinterfaces.com/tag/fuigetry/>
- Material Design 1, System icons: <https://m1.material.io/style/icons.html>
- Bjango, Optical adjustments: <https://bjango.com/articles/opticaladjustments/>

### 13.8 AIGA

- AIGA Eye on Design, Monospaced fonts: a glance in the rearview mirror: <https://eyeondesign.aiga.org/monospaced-fonts-glance-in-the-rearview-mirror-then-look-towards-the-future/>
- AIGA Eye on Design, What have 60 years of studies taught us about the psychology of type?: <https://eyeondesign.aiga.org/what-have-60-years-of-studies-taught-us-about-the-psychology-of-type/>
- AIGA Eye on Design, How can designers responsibly use science fiction as inspiration?: <https://eyeondesign.aiga.org/how-can-designers-responsibly-use-science-fiction-as-inspiration/>
- AIGA Design Educators Community, designing with accessibility in mind: <https://educators.aiga.org/nothing-about-us-without-us-including-pizza-the-practice-of-designing-with-accessibility-in-mind/>

### 13.9 Claims the checkers dropped or cut down, kept out on purpose

- The UK HSE human factors page: it says nothing about alarm presentation or redundant coding.
- "Padding must not exceed the gutter": no primary source; enclosed-card systems routinely do the opposite.
- The 80 / 15 / 5 alarm priority split and alarm-rate targets: plant figures that do not transfer to a house with a dozen alarms.
- A day and night pair of surface sets: the luminance change is too small to match a bright room; the backlight does that job.
- "Size is the strongest legibility lever" and "condensed type is worse when small": not what the Sawyer paper found.
- Google's Material 3 Expressive figure of four times faster: it does not isolate size or containment and concerns action buttons.
- The NHTSA two-second glance as a legibility target, and the glanceable-visualization study as support for single-value rings: both are analogies.
- New hexes proposed along the way (`#6f9fc2`, `#808ca4`, `#fb923c`, `#38bdf8`, `#a78bfa`, `#9ca8be`): none is adopted.
- Not opened by anyone: NUREG-0700, the NASA Ames color usage site, and the body text of the ISA and EEMUA standards.
- From the critic pass, used without a citation because no URL came with them: trade-press reports that high performance HMI reads as too plain, and platform badge guidance behind "a numeral in a shape reads as a count". Both points are argued on their merits in 6.1 and 7.7. Widths quoted as measured (state words, the 20-character label, digit widths) come from the critics' 1x render and are not reproduced here.

<!-- Link definitions for the references used above. Generated from the same list as section 13. -->

[isa-hmi]: <https://www.isa.org/web/acom/article/the-high-performance-hmi>
[isa-l1]: <https://www.isa.org/web/acom/article/modern-dcs-graphics-level-1-overview-displays>
[isa-101-toc]: <https://www.isa.org/documents/d/isa-public/isa-101-01-toc>
[isa-tr-toc]: <https://www.isa.org/documents/d/isa-public/tr101-02-toc>
[asm-gray]: <https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/February%2028%202011%20-%20Why%20Gray%20Backgrounds%20for%20DCS%20Operating%20Displays.pdf>
[opto22]: <https://documents.opto22.com/2061_High_Performance_HMI_white_paper.pdf>
[eemua-201]: <https://www.eemua.org/getattachment/4c0caa84-0123-423f-b663-a680af961783/Contents-EEMUA-Publications-201-Edition3-July-2019.pdf>
[ign-hphmi]: <https://docs.inductiveautomation.com/docs/8.1/ignition-modules/vision/common-tasks-in-vision/high-performance-hmitechniques>
[ign-mai]: <https://docs.inductiveautomation.com/docs/8.1/appendix/components/perspective-components/perspective-display-palette/perspective-moving-analog-indicator>
[ign-quality]: <https://docs.inductiveautomation.com/docs/8.1/platform/tags/quality-codes-and-overlays>
[tridium-guide]: <https://www.tridium.com/content/dam/tridium/en/documents/document-lists/Tridium-Graphics-Standards-Guide-Oct2022.pdf>
[chemproc]: <https://www.chemicalprocessing.com/articles/2006/041>
[yokogawa]: <https://www.yokogawa.com/us/library/resources/media-publications/isa-101-toward-a-more-effective-hmi-strategy/>
[ha-alert]: <https://www.home-assistant.io/integrations/alert/>
[niagara-std]: <https://facilities.charlotte.edu/wp-content/uploads/sites/1297/2024/05/09_Appendix_Control-System-Graphics.pdf>
[smith-mosier]: <https://hcibib.org/sam/2.html>
[few-pitfalls]: <https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf>
[few-bullet]: <https://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf>
[few-dash]: <https://www.perceptualedge.com/articles/Whitepapers/Dashboard_Design.pdf>
[few-color]: <https://www.perceptualedge.com/articles/visual_business_intelligence/rules_for_using_color.pdf>
[tufte-spark]: <https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/>
[nng-preattentive]: <https://www.nngroup.com/articles/dashboards-preattentive/>
[nng-hierarchy]: <https://www.nngroup.com/articles/visual-hierarchy-ux-definition/>
[nng-proximity]: <https://www.nngroup.com/articles/gestalt-proximity/>
[nng-region]: <https://www.nngroup.com/articles/common-region/>
[grafana-stat]: <https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/stat/>
[datadog-qv]: <https://docs.datadoghq.com/dashboards/widgets/query_value/>
[apple-widgets]: <https://developer.apple.com/design/human-interface-guidelines/widgets>
[ha-dash-1]: <https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/>
[ha-dash-2]: <https://www.home-assistant.io/blog/2024/07/26/dashboard-chapter-2/>
[ha-tile]: <https://www.home-assistant.io/dashboards/tile/>
[ha-tile-icon]: <https://raw.githubusercontent.com/home-assistant/frontend/dev/src/components/tile/ha-tile-icon.ts>
[faa-hfds]: <https://hf.tc.faa.gov/hfds/download-hfds/hfds_pdfs/dot_faa_tc_07_11.pdf>
[legge-bigelow]: <https://legge.dl8.umn.edu/sites/legge.psych.umn.edu/files/2020-08/Legge%20Bigelow%202011%20Does%20size%20matter%20for%20reading%3F%20A%20review%20of%20findings%20from%20vision%20science%20and%20typography.pdf>
[sawyer]: <https://flatisbad.com/resources/Sawyer-HFES17.pdf>
[butterick-caps]: <https://practicaltypography.com/all-caps.html>
[butterick-tracking]: <https://practicaltypography.com/letterspacing.html>
[butterick-mono]: <https://practicaltypography.com/monospaced-fonts.html>
[carbon-type]: <https://carbondesignsystem.com/elements/typography/type-sets/>
[apple-type]: <https://developer.apple.com/design/human-interface-guidelines/typography>
[m3-type]: <https://api.flutter.dev/flutter/material/TextTheme-class.html>
[fontsource-stm]: <https://api.fontsource.org/v1/fonts/share-tech-mono>
[capsize-bsc]: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/barlowSemiCondensed/index.mjs>
[capsize-jbm]: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/jetBrainsMono/index.mjs>
[capsize-plex]: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/iBMPlexMono/index.mjs>
[martian-mono]: <https://unpkg.com/@capsizecss/metrics@4.5.0/entireMetricsCollection/martianMono/index.mjs>
[jbm-site]: <https://www.jetbrains.com/lp/mono/>
[jbm-features]: <https://github.com/JetBrains/JetBrainsMono/wiki/OpenType-features>
[barlow-69]: <https://github.com/jpt/barlow/issues/69>
[barlow-81]: <https://github.com/jpt/barlow/issues/81>
[gfonts-css]: <https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&family=Barlow:wght@400;500&family=IBM+Plex+Mono:wght@400;500;600&display=swap>
[mdn-synthesis]: <https://developer.mozilla.org/en-US/docs/Web/CSS/font-synthesis>
[mdn-trim]: <https://developer.mozilla.org/en-US/docs/Web/CSS/text-box-trim>
[mdn-font-smooth]: <https://developer.mozilla.org/en-US/docs/Web/CSS/font-smooth>
[mdn-fonts-ready]: <https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/ready>
[shadow-fontface]: <https://blog.francescobedussi.it/til/The-font-face-rule-does-not-work-in-the-shadow-DOM>
[nist-si]: <https://physics.nist.gov/cuu/Units/checklist.html>
[ms-figures]: <https://learn.microsoft.com/en-us/typography/develop/character-design-standards/figures>
[ala-type]: <https://alistapart.com/article/settingtypeontheweb/>
[ala-tables]: <https://alistapart.com/article/web-typography-tables/>
[css-tricks-16]: <https://css-tricks.com/16px-or-larger-text-prevents-ios-form-zoom/>
[baymard-line]: <https://baymard.com/blog/line-length-readability>
[design-observer-type]: <https://designobserver.com/dashboard-type/>
[b612]: <https://github.com/polarsys/b612>
[carbon-spacing]: <https://carbondesignsystem.com/elements/spacing/overview/>
[carbon-grid]: <https://carbondesignsystem.com/elements/2x-grid/usage/>
[atlassian-spacing]: <https://atlassian.design/foundations/spacing>
[fluent-layout]: <https://fluent2.microsoft.design/layout>
[android-grid]: <https://developer.android.com/design/ui/mobile/guides/layout-and-content/grids-and-units>
[m1-keylines]: <https://m1.material.io/layout/metrics-keylines.html>
[cloudfour-radius]: <https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/>
[apple-layout]: <https://developer.apple.com/design/human-interface-guidelines/layout>
[boulton]: <https://alistapart.com/article/whitespace/>
[primer-layout]: <https://primer.style/product/getting-started/foundations/layout/>
[webdev-dpcb]: <https://web.dev/articles/device-pixel-content-box>
[mdn-round]: <https://developer.mozilla.org/en-US/docs/Web/CSS/round>
[android-tv-layout]: <https://developer.android.com/design/ui/tv/guides/styles/layouts>
[wcag-contrast]: <https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html>
[wcag-nontext]: <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html>
[wcag-color]: <https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html>
[wcag-pause]: <https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html>
[wcag-flash]: <https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html>
[wcag-focus]: <https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html>
[wcag-c40]: <https://www.w3.org/WAI/WCAG22/Techniques/css/C40>
[wcag-target]: <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
[wcag-drag]: <https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html>
[wcag-cancel]: <https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html>
[wcag-keys]: <https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html>
[wcag-timing]: <https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html>
[wcag-obscured]: <https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html>
[apg-dialog]: <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>
[apca]: <https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html>
[mcu-spec]: <https://github.com/material-foundation/material-color-utilities/blob/main/typescript/dynamiccolor/color_spec_2021.ts>
[atlassian-elevation]: <https://atlassian.design/foundations/elevation>
[carbon-color]: <https://carbondesignsystem.com/elements/color/overview/>
[carbon-status]: <https://carbondesignsystem.com/patterns/status-indicator-pattern/>
[carbon-dataviz]: <https://carbondesignsystem.com/data-visualization/color-palettes/>
[astro-status]: <https://github.com/wkbrd/astro-www/blob/main/src/pages/patterns/status-system.md>
[okabe-ito]: <https://jfly.uni-koeln.de/color/>
[apple-dark]: <https://developer.apple.com/design/human-interface-guidelines/dark-mode>
[nng-dark]: <https://www.nngroup.com/articles/dark-mode/>
[firetv]: <https://developer.amazon.com/docs/fire-tv/design-and-user-experience-guidelines.html>
[mq4]: <https://www.w3.org/TR/mediaqueries-4/>
[mdn-pointer]: <https://developer.mozilla.org/en-US/docs/Web/CSS/@media/pointer>
[nng-modes]: <https://www.nngroup.com/articles/modes/>
[ha-viewport]: <https://raw.githubusercontent.com/home-assistant/frontend/dev/src/html/_meta_viewport.html.template>
[ha-statistics]: <https://www.home-assistant.io/actions/recorder.get_statistics/>
[ha-scroll-1]: <https://community.home-assistant.io/t/disable-buttons-sliders-etc-while-scrolling-on-android/710170>
[ha-scroll-2]: <https://community.home-assistant.io/t/prevent-number-entities-sliders-from-moving-accidentally-when-scrolling-through-entities/674822>
[nng-touch]: <https://www.nngroup.com/articles/touch-target-size/>
[nng-response]: <https://www.nngroup.com/articles/response-times-3-important-limits/>
[nng-confirm]: <https://www.nngroup.com/articles/confirmation-dialog/>
[nng-anim]: <https://www.nngroup.com/articles/animation-duration/>
[nng-empty]: <https://www.nngroup.com/articles/empty-state-interface-design/>
[nng-onboard]: <https://www.nngroup.com/articles/onboarding-tutorials/>
[nng-drag]: <https://www.nngroup.com/articles/drag-drop/>
[nng-flat]: <https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/>
[ha-arch-740]: <https://github.com/home-assistant/architecture/discussions/740>
[smashing-danger]: <https://www.smashingmagazine.com/2024/09/how-manage-dangerous-actions-user-interfaces/>
[material-motion]: <https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md>
[material-state]: <https://flutter.googlesource.com/mirrors/flutter/+/df64ca0b111147d4ebc71bc8775823617faa82e4/dev/tools/gen_defaults/data/state.json>
[carbon-motion]: <https://carbondesignsystem.com/elements/motion/overview/>
[heer-robertson]: <https://idl.uw.edu/papers/animated-transitions>
[grafana-editor]: <https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/panel-editor-overview/>
[apple-motion]: <https://developer.apple.com/design/human-interface-guidelines/motion>
[apple-drag]: <https://developer.apple.com/design/human-interface-guidelines/drag-and-drop>
[apple-always-on]: <https://developer.apple.com/design/human-interface-guidelines/always-on>
[android-ambient]: <https://developer.android.com/training/wearables/always-on>
[qt-embedded]: <https://www.qt.io/software-insights/embedded-ux-design-principles-design-for-the-conditions-of-use>
[rivian]: <https://insideevs.com/news/742830/rivian-software-artwork-hammoud-interview/>
[ha-scada-board]: <https://community.home-assistant.io/t/dashboard-with-interactive-bullmastiff/1019339>
[scifi-fuigetry]: <https://scifiinterfaces.com/tag/fuigetry/>
[m1-icons]: <https://m1.material.io/style/icons.html>
[bjango-optical]: <https://bjango.com/articles/opticaladjustments/>
[aiga-mono]: <https://eyeondesign.aiga.org/monospaced-fonts-glance-in-the-rearview-mirror-then-look-towards-the-future/>
[aiga-type-science]: <https://eyeondesign.aiga.org/what-have-60-years-of-studies-taught-us-about-the-psychology-of-type/>
[aiga-scifi]: <https://eyeondesign.aiga.org/how-can-designers-responsibly-use-science-fiction-as-inspiration/>
[aiga-a11y]: <https://educators.aiga.org/nothing-about-us-without-us-including-pizza-the-practice-of-designing-with-accessibility-in-mind/>
