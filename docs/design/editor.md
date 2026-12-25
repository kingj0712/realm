# Editor: from a device to a pane

Status: built, all of it, and kept true: this page says what is there. Section 12 has what turned out different from the plan. How edit mode looks and moves is in `visual-language.md` section 9 and is not repeated here. This page says what the editor knows, what it does by itself, and what it leaves to the person.

## 1. The idea

Before, somebody picked one of 60 pane types, got it filled with sample data, and then typed or searched an entity id for each of its fields. That was backwards. Nobody thinks "I need a donut". They think "the sump pump", "the bedroom", "is the garage closed".

So the editor starts from the house. Home Assistant already knows it: floors, areas, the devices in them, and the entities each device has.

- **Drop an entity:** a pane that fits it, at a size that fits it.
- **Drop a device:** one pane with its related entities already in their places.
- **Drop an area:** a whole section, with a header, laid out without holes.
- **Do not like the look?** Switch it. The entities stay where they belong.

The person never sees an entity id unless they want to, never writes JSON, and never fills in a form before there is something to look at.

## 2. Rules

1. **Show first, ask later.** Every action makes something at once, with the best guess. Changing it is one step away, and Undo takes it back as one step.
2. **A guess is explained.** The panel says where a value came from ("From the same device") and offers the others.
3. **Home Assistant's words.** Names, areas, icons and units come from there and follow it. A pane stores a name of its own in three cases only. Somebody typed one. It stands in the section of its area and would repeat the area's name ("Basement temperature" in Basement is "Temperature"). Or a whole device was dropped and the entity in the middle of the pane is called something else: the pane of a car is "Model Y" and not "Model Y Battery level", that of a contact "Front door" and not "Front door Door".
4. **Everything by drag also works by a press**, and by the keyboard.
5. **Nothing is offered that will not work.** A look the entity cannot fill is not in the list. An entity that has never reported comes last and says so.
6. **Hidden stays hidden.** What is hidden or disabled in Home Assistant does not appear. Diagnostic and configuration entities stand under "More" of their device.
7. **The canvas is the preview.** Panes in the editor are the real ones, live, at their true size.
8. **A saved dashboard does not change** because of any of this. No new version of the document. Old panes work in the new editor.

## 3. The house

`src/house/`, pure except for one hook (`useHouse()`; `houseOf(store)` outside React).

`hass` has the registries in memory: `floors`, `areas`, `devices`, `entities` (the display list: device, area, category, hidden, platform, translation key). `main.tsx` hands them to the store, which ignores them unless one was replaced. The house is read when somebody asks for it and again when a registry changed, when an entity came or went, or when what describes one changed (name, class, unit, features). A state never does that: what a thing says right now comes from `useEntity`. Without Home Assistant there is a sample house for the demo entities, so the editor can be used and tested in `npm run dev`. A house has either real things or samples, never both.

```ts
interface House {
  floors: Floor[]; // from the ground up, then down, then by name
  areas: Area[]; // by floor, and in the order of Home Assistant. Each with its floor, or none
  devices: Device[]; // with something to show, by name
  things: Map<string, Thing>; // by entity id
  unplaced: Device[]; // not in a room: devices without one, and services
  kinds: Kind[]; // neither device nor room: scenes, helpers, automations, by kind
}
interface Thing {
  id: string;
  name: string; // friendly name
  short: string; // without the name of its device, or of its area
  itself: boolean; // it is the device: the light of a lamp
  domain: string;
  deviceClass?: string;
  stateClass?: string;
  unit?: string;
  numeric: boolean;
  features: number;
  colorModes?: string[];
  platform?: string; // which integration, and its own word for the thing:
  key?: string; //      both the same in every language
  category?: 'config' | 'diagnostic';
  deviceId?: string;
  areaId?: string; // its own, else that of its device
  reported: boolean; // it has something to say: not "unknown", not offline
  live: boolean; // from Home Assistant, not a sample
  seen: { state; attributes }; // when the house was read. For guesses, never to be shown
}
```

An area and a device carry their `things`, and an area its `devices`.

- An entity's own area wins over its device's.
- An area can name its own temperature and humidity sensor. They win over any other in that area. Where nobody did, it is a guess (`roomFit`): never one of something in the room (a fridge, a freezer, a boiler, an aquarium, a disk, a plug, the coop in the yard, though in the area Chicken coop a Coop sensor is right, and an Outdoor sensor on the patio), by its own name or by that of its device, and of the rest first a device that measures both. When there is none left the room has none. Such a thermometer gets a pane under the name of its device, "Chest freezer", and is never called Temperature or Climate.
- A device without anything to show is left out altogether: there is nothing to drop. Service devices (add-ons, integrations, Home Assistant itself) stand under "Not in a room", unless somebody gave one an area.
- A part of a device (an outlet of a power strip, `parent_device_id`, new in 2026) is a device of its own and stands where the other one stands, unless it was moved.
- The insides of Home Assistant (speech, notifiers, zones, transmitters) are not in the house. They have a state and nothing to look at.
- Names are those of the frontend. An entity's own name comes without its device in front since Home Assistant has `next_name_part`; before that Realm takes it off. `src/house/fixtures/demo-house.json` has the answers of the real frontend for a whole house.
- What has neither device nor area (helpers, templates, scripts) is grouped by kind under "Not in a room".
- 2,500 entities have to be built in under 20 ms and searched in under 5 ms per key (`searchHouse`, over names, areas, devices, ids and what the thing is).

## 4. Looks

A **look** is a pane type together with what it needs and what it can take. It is what the person chooses in the panel, under a plain name: Number, Dial, Ring, Bar, Trend, Tank, Daily bars. `src/edit/looks/`, pure.

```ts
interface Look {
  id: string;
  type: string; // of the registry. One look per type
  name: string; // "Dial"
  purpose: Purpose; // for the gallery: readings, states, controls, devices, lists, house, page
  main?: Match; // what it is about
  mainProp?: string; // entityId, fanEntityId, ...
  slots: Slot[]; // the rest, filled from the same device or area
  needs?: string[]; // slots without which it is not offered
  members?: Members; // a list: which prop, how many, one entry of it
  compose?: (things, house) => Props | null; // about several things at once: energy, rooms
  sizes: SizeClass[]; // the ones it is good at, best first
  sizesFor?: (props) => SizeClass[]; // where that hangs on how many rows it has
  props?: (thing: Thing, house: House) => Props; // min, max, limits
  fits: (thing, filled, whole, house) => number; // 0 = not offered, higher = first
}
interface Slot {
  prop: string;
  role: string; // battery, humidity, download, lock, finish: shared between looks
  name: string; // "Download speed"
  match: Match; // 0 = does not fit, the highest is taken
  from: 'device' | 'area' | 'house'; // the device always goes first
}
```

- Every one of the 60 types is in the table, also those about the whole house (Sankey, Energy, Presence, Notifications). Those have no main entity: they fill themselves from the house and are offered in the gallery and by the starter, not for a dropped sensor. A list (Readings, Status list, Table) is offered for a device that has several of a kind.
- Every look has a size that is 12 columns wide, or a section with one pane in it could not be closed. All 59 were looked at across the page before they got one.
- **First guess.** For a dropped **device** the most specific look that can be filled wins: one that fills four slots from the same device beats one that shows a number. A dropped **entity** stays what it is: the battery of a car is a number, and the pane of the whole car is offered beside it. Only where the entity is the machine (its status, its fan) does the pane of the machine come first. Some fixed points:

| Dropped | First | Also |
| --- | --- | --- |
| Temperature, humidity, any reading | Number (S) | Trend, Dial, Ring for %, Bar, Chart |
| A level of a tank, oil, propane, salt | Tank (M) | Number, Bar, Ring, Trend |
| A meter that only goes up | Daily bars (M) | Number, Calendar map |
| Smoke, water, CO, gas, glass | Alarm (S) | Status |
| Door, window, motion, plug | Status (S) | |
| Light: on and off, dimmable, with colors | Toggle, Slider, Color | each other |
| Switch | Toggle (S) | |
| Lock, garage door, gate | Button (S) | Status |
| Blind, curtain, awning | Blinds, Curtain (M) | Button. A motor that opens a window is a Button first |
| Thermostat | Thermostat (M) | Setpoint (S) |
| Fan, fan with a light, purifier | Toggle, Light and fan, Air purifier | |
| Player, camera, vacuum, lawn mower, weather, person, calendar, to-do list, timer, scene, script | Their own pane | Button, Status |
| Car, washer, dryer, dishwasher, 3D printer, wallbox | Vehicle, Appliance (M) with every sensor of the device in place | Status, Laundry when the other machine stands in the same room |
| Router, NAS, server | Internet or Gateway, NAS, Server | Number |
| An access point, a switch of the network | Status (S) | its load as numbers |
| A device with several readings: a boiler, a fridge, a thermometer that has the humidity as well, the ink of a printer | Readings, the up to four somebody looks at, under short names | Number for each |
| A power strip, an aquarium: several switches | Table, a switch per row | Toggle for each |

- **The other way round**, for the gallery: `offersOf(look, house)` lists what there is in the house for one look, best first. A pane about the whole house comes ready made.
- **A dropped device** gives the one best pane over all its entities. The panel then lists what is left ("Also on this device") with a plus on each.
- **Switching looks** (`carry`) takes everything over by role: the main entity, the slots both have, name, icon, limits, precision, minimum and maximum. A name or an icon that came with the look goes with it. What the new look has no place for is in the `kept` that comes back; the editor holds on to it until the pane is deselected and hands it in again, so switching back brings everything back, to the letter when nothing was changed in between. A pane that was given another device meanwhile gets nothing back: the lock and the name were those of the first car. A look the pane has had since it was selected is always offered, first of all, also when it does not fit by our rules (a list of three doors is not a look of the first of them).
- **Limits** come along for kinds everybody agrees on: a battery warns at 20 and alarms at 10, a freezer above 15 °F (-9 °C). A battery is one that somebody has to change: a phone, a car, a robot and the battery of the house are empty now and then, and that is no news. Where that is not certain (it moves around, or its device has to do with power) there are none; a UPS is the exception. A freezer is one by its own name first: the fridge of a "Fridge freezer" is none, and neither is the plug it hangs on. A tank of something that has to be bought keeps the marks of its pane (25 and 10), a rain barrel has none. For everything else there are none. An invented limit is a false alarm.
- **None has to be said** in a Ring and a Tank: left out, they draw the marks of a tank. `warnBelow: null` is no mark.
- The look a pane has now is found from its type. A type with no look (a removed one) shows its fields as before.

## 5. Sections

A section is what stands between two headers. There is no section in the document, only `HeaderTile`s, and `sectionsOf(items)` (`src/layout/sections.ts`) reads them. Only a header across the whole page is one: narrow ones beside each other are panes. Building new ones is `src/edit/sections/`, moving them `src/edit/canvas/`.

- `buildSection(area, house)` makes a header and panes for an area. It picks **what somebody looks at**, not everything: alarms first, then climate, lights, covers and locks, doors and windows, media and machines, readings. At most eight panes are checked, the rest is in the list, unchecked. A thing is said once: where a thermostat shows how warm it is, the readings are about the rest.
- **Many of a kind become one pane:** from two doors and windows a Status list, from three lights a Table with a switch each (up to eight that are alone in their section get a pane each: one list across the page would be a column of names and a lot of nothing), from two readings of one kind Readings, from three servers a Homelab, from three circuits their power side by side.
- **A machine is one pane.** The doors of a car are not doors of the garage, and what a radiator thinks of the window is not a window.
- **No holes.** `packSection(panes)` places them in full-width bands, in the grammar of the templates. It may give a pane another size out of `sizes` to close a band, and takes the page that costs the least of that. Small panes between the others can make bands that do not close, so it also tries them at the end, all but the first few (alarms stay where they are). Where a band is high, the height goes to what can use it: a light before a window that only says Closed. It never invents a size, and never leaves a gap: of three small panes one gets half the page, and a lone one all of it. (Three panes of a third each would be against R22: they do not survive a tablet.)
- A pane that would only fill (somebody moved, a second speaker) is taken in when it closes a band, and left out when it would open one.
- **Rooms with a single thing share a section** at the end of their floor ("Den and Sunroom", from three on "More rooms"), and there a pane says its room. A header and a pane across the whole page for the one lamp of the hallway, and again for the one of the landing, is a page of headers. A room alone in that has its own.
- The order is Home Assistant's: rooms as somebody arranged them on its areas page. Floors come from the ground up and then down, so that a dashboard does not open on the cellar, and every list of rooms has them in that order.
- A section goes in at the nearest edge between two sections, where the line shows: in a long section that is often the one above. What is below moves down, as one undo step.
- A header moves its whole section: up, down, to another tab, duplicate, delete. All of it one undo step.

## 6. Starting

| Start | What happens |
| --- | --- |
| **Build from my home** | Choose floors and areas (all are checked). A first tab with what concerns the whole house: House status (alarms, doors and locks, who is home, notifications), Today (weather, calendar, to-do list, trash), Energy, Heating (the boiler, the tanks and the thermostats, wherever they stand; offered and not ticked, because all of it is in the rooms already), and Systems (the line and the computers that stand in no room). Then a tab per floor, a section per area, and one for the areas without a floor. What is in no room is a last tab that is offered and not checked; where most of the house is in none (Home Assistant itself comes with three empty rooms) it is the second one, by kind, and is. Everything can be looked at before it is made, and unchecked (`buildHome`, `layOutHome`, the store's `addTabs`). |
| **From a template** | The template with the devices of this house in it (6.1). |
| **Empty** | Edit mode, with the grid, the place of the first pane to press, and the house open beside it. |

They are the three cards on a tab with nothing on it (visual-language.md 9.7), which is what the first tab of a new installation is. The first two also stand in the dock under More. What is made takes the place of the open tab when that is empty, else it comes at the end, and a name that is taken gets a number.

How it is made (`src/edit/start/`):

- **One window for both** (`StartWindow.tsx`): what goes in at the left, the page it makes at the right, what will be made in words at the bottom, one button. Under 900px they are two steps.
- **It knows what it was opened on.** Outside edit mode a change from another device is on screen at once, and nobody sees that behind the window. So when the dashboard is another one than it was, the foot of the window says so, with Show it, and the button is called Add these as well. Two people who set up Realm together had every tab twice.
- **The plan is made once per house** (`homePlan.ts`): the picture on the card has it already when somebody presses Build. Opened from More the window comes first and the plan a moment later, because in a large house on a tablet it takes a second.
- **`PageView.tsx` is the picture of a page:** the real panes, live, laid out for a page and scaled as a whole. What can be pressed lies over it at its true size. Under 900px it is the page as this very screen shows it. A part of it is only drawn when somebody has scrolled near it, because a pane asks for its history when it appears.
- **What is ticked is kept apart from the plan** (`choice.ts`, pure). The plan is made again when something in the house gets another name, and the ticks stay.
- **From everything or from nothing.** "Nothing" over the list is for somebody who wants three rooms of eleven, "As suggested" the way back. When less than four sections are left on several tabs, "All on one tab" stands under the last one.
- **A press on a pane leaves it out**, and the section closes again. "7 more" at the end of the line of a section has everything that could be in it, with a mark on what is. The box at the left ticks, the name goes to its section at the right and is in the accent while that is in view. A tick goes there too. On a phone, where the page is the next step, all of the row is the box.
- A section has its own `checked`, and a tab is what has a section left. `HomePlan.empty` has the rooms with nothing to show, and the window says which.

### 6.1 Templates in a real house

A template is full of sample devices. On a real installation that made a page of placeholders. `fitTemplate(items, house)` finds a real one for every pane: same domain and device class, then the likeness of the name, then what the look needs. The best pairs go first, not the first panes. Each device is used once. A pane nothing fits is left out, and its section is packed again (one band alone would stretch what is left of it over the page). A pane that needs no device stays; one that needs an address to be typed (radar, digest) goes. The preview says how it went: "23 of 31 panes found a device", and what was left out. Without Home Assistant the templates show their samples and say nothing.

A tab that is still full of samples in a real house (half of its panes or more, `isStillSamples`) offers the same with one button, once and over its first section. The panes themselves only say that they show a sample. What somebody has made on that page in the meantime is not a sample: it stays as it is and where it is, and what it is about is not used a second time. Outside edit mode, where nothing keeps the old page, a snapshot "Before filling" does.

### 6.2 Replace devices

For a tab that came from another house, or a template somebody has already changed. One list of what is not in this house, the best thing here beside each, one press, one undo step (`replace.ts`).

- **A row is a device and not an entity.** A pane is about one thing and takes the rest from the same device, so choosing another car brings its lock and its charger along, exactly as dropping it on the pane would (`dropOn`). Only in a list every line has its own row, and a pane that finds everything by itself (energy, servers, the readings of a boiler) is one row as a whole: filled with what this house has for it, or not.
- For a sample it is known what it was. Of a thing from another house there is only the id, so its words have to do: `sensor.wine_cellar_humidity` finds the humidity in the wine cellar. Where that would be a guess (any of twenty windows) nothing is suggested, and the row stands under "Nothing like it here" with everything that would fit behind it.
- Each thing is suggested once, and not when it is on the tab already.
- What to take instead is chosen with the chooser of the panel (`EntityPicker`): what comes closest first, then everything that fits, room by room. The cross beside it means: leave it as it is.

### 6.3 What a new installation has

In Home Assistant an empty tab called Home and nothing else (`src/state/defaults.ts`). The demo has the Showcase beside it, an example of a finished page. In somebody's house that was a second tab of forty boxes that said "Sample data"; there it is one of the templates, with their devices in it. Where it is left from before and nobody has touched it, the first pages that are made take its place in the same step. An untouched default of any version counts as no dashboard: it is replaced without a question, by the shared one of Home Assistant or by the default of today, because the instructions on the old Welcome tab are not true any more.

## 7. The panel

One panel at the right (visual-language.md 9.5 for its frame), with two faces. `src/edit/panel/`. The settings of a pane lie over the house, so going back finds it as it was left: what was searched, which rooms are open, how far it was scrolled.

**Add**

- A search field over names, areas, devices and ids. Typing "bed light" finds the light in the bedroom. What it finds says where it stands. Rooms with nothing in them are not found: Home Assistant comes with three.
- Chips: Everything, Not on a page yet, Sensors, Controls. A page, because a dashboard has several: it asks all tabs, the tick in a row only this one.
- **New section** is the first row, and the first shelf of the gallery: a title is what a page begins with, and nobody looks for it after sixty looks. A search for "section", "header" or "title" finds it. It is the one thing whose settings open by themselves, with its name to type over, because without a name it is nothing. Two presses on a title do the same.
- The house as a tree: floor, area, device, entity. Areas start closed, except the only one. A row has a name, its value now, a tick when it is already on this tab, and a plus that shows on hover and always on touch. Settings and diagnostics are one row, "12 more".
- A press opens a row that has something in it, and adds one that has not. The plus always adds.
- Dragging a row: the panel steps aside so the whole canvas is free, the grid shows where it will land at its true size, and a chip under the pointer says what it becomes ("Model Y, Vehicle, 7 sensors", "Kitchen, 8 panes"). Beside a canvas that is docked nothing has to step aside.
- Over a gap that is too small for the size it would like, it takes the largest of its sizes that fits there, and says so ("Small").
- Dropping on a pane that can take it: "Use here". The pane keeps its look, its size and how it is drawn (decimals, how many days, what it shows). Everything else was about the old entity and goes with it: name, scale, limits, what counts as an alarm, its words, and the action of a button. What stays is a short list in `pane.ts`, so a new prop that is forgotten there goes.
- **What was just added stands at the foot of the panel**, with four other looks to press and the way to its settings. Notes to self: the settings do not open by themselves. Somebody who fills a page drags one thing after the other, and would have to come back every time.
- Second tab, **Gallery:** every look rendered live at M size with sample data, by what it is for. Choosing one asks for the device last, with the ones that fit it already listed: a few suggestions, then room by room. One that finds what it needs by itself is one press. Dragged out of the gallery it comes with the best guess in it.

**Pane** (something is selected)

- **What it shows:** its entity with area and value now. A press chooses another one: what is on the same device first, then everything this look can show, room by room. Of the device also what the look can not show is there and is found, with the look it would become at the right ("Number"): the pit level of the pump whose alarm this is. "Show everything" and an id that is typed go further, also to what is hidden in Home Assistant. Something the look cannot show is never put into it: the pane becomes what fits, as if it had just been dropped, in one step. An alarm about a number would say Clear for ever, and one that is saved that way says "Not an alarm". The id is there in small mono. For a list the list itself stands here.
- **Look:** the ones that fit, as small live pictures of this very pane. They are drawn when there is time, after what stands over them. After them the looks of what else stands on the device, with its name under them: somebody drops the sump pump, gets its high water alarm, and wants a dial of the pit level. A pane nobody has given a size gets the one its new look is made for, if there is room. Any other keeps the size it has, and nobody beside it ever moves for a look: on a page from before the size classes nearly every pane has a size of its own, and one press on a picture threw the neighbors across the page. Going back gives the page as it was, as long as nothing on it was moved since.
- **Limits:** warn and alarm, below and above, as four number fields under a ruler with the value of now on it and what the limits say about it ("a warning now"). The ends of a dial or a bar are the fields at the ends of the ruler. A limit past the end moves the end to the next round number (`withRoom`), in the same step. It stays there, except after a slip: 1400 typed for 14. That takes back only an end this field has moved since the pane was selected, never one somebody typed. Without that a pit with its warning at 14 had a dial to 10. A number counts when nobody has typed for half a second, or at Enter: 14 is not a limit of 1 on the way.
- **The limits of a tank are percent,** and the ruler says so also when its sensor has gallons. Where nobody has said how much a full one holds there is no percent: then they are gallons, for the pane and for the ruler, and the usual marks do not count.
- **Also shown:** one row per slot, and where it came from ("Same device"). What nothing in the house fits is folded away.
- **Name and icon.** Empty follows Home Assistant and shows what that gives.
- **Size:** the classes this look is good at, as small rectangles in proportion, and Best fit, which takes the recommended one and is only there when it is another one. A pane that has its rows to itself moves what is below it; otherwise neighbors in the way go to the next free place.
- **Also on this device,** and for the header of a room **Also in this room**: what is on no page of this tab yet, with a plus. The pane stays selected, so the next one is where the last one was. On a laptop the new one may be under the panel, so the row says "Added" and stays for two seconds, the page steps aside far enough for both where they fit, and the keyboard goes to the plus of the next row.
- **More**, closed: the remaining fields of the schema, each in words, with what the pane does by itself in the empty field. JSON is left only for the data of an action of one's own.

Several panes selected (Shift, or a drag over the empty canvas): move, size, delete, to another tab. No fields.

A pane that cannot be drawn, or of a kind Realm no longer has, says so in its place, in neutral tones, and is selected, changed and deleted like any other.

How it is made:

- **`plan.ts`** gives every prop of every type its place, out of the look and the schema. Nothing is listed by hand per type, and a test fails for a prop with two places or none. A new kind of prop is a `PropKind` and a field in `panel/fields/`, a new kind of list a row in `rowKinds.ts`.
- **`tree.ts`** makes rows out of the house: the tree, what a search finds, the lists to choose from. Pure. `RowList` draws the ones on screen and no others: the heights are known beforehand and nothing is measured.
- **`bring.ts`** is the way onto the page, the same for a drag, a press and a key: `bringOf(subject, house)` says what it becomes, `putAt` and `putNext` put it there. A name that would repeat the room is shortened in the section of that room and nowhere else (rule 3).
- **`lookChoices.ts`** has the looks with the pane each would be (`carry`), and holds on to what a switch could not take along.
- **`EntityPicker`** is the field for one entity, here and in the windows. It opens `ThingPicker`.
- Measured in a house with 2,400 entities (production build): a key in the search 10 ms to the next picture, 45 on a machine four times slower; a room opens in under 20; scrolling keeps every frame.

## 8. The canvas

visual-language.md 9.1 to 9.4. `src/edit/canvas/`. In addition:

- Resizing snaps to the classes a look is good at. Alt gives any size.
- A dropped or new pane arrives selected.
- Copy and paste of panes with Ctrl+C and Ctrl+V, also between tabs. A header alone stands for its section. They are text on the clipboard, so they also go to Realm in another window.
- Phone and tablet: the plus and Undo work everywhere. Below 900px panes are moved in a list, by a finger, by the buttons of a row or by its menu (9.3, `rowDrag.ts`).
- Enter selects a pane, and once more goes to its settings. Escape comes back from there, one step at a time.

How it is made:

- **react-grid-layout only places the panes.** It can neither trade two of them nor say why a drop was refused. The gestures are ours, on pointer events: `follow.ts` follows one pointer (press or rest, edge scrolling, Escape), `pointer.ts` has the gestures, `lift.ts` moves what is held by hand on the element, so no pane is drawn again while it moves.
- **Where something lands is one pure function**, `landAt` in `landing.ts`: a free place, a swap, a pane that can use it, or a new row at the nearest edge (`nearestRow`). It never says no. `dropHeld` and `insertHeld` make the new tab out of that answer. `moves.ts` does the same for the keyboard and the Move menu.
- **`canvasStore.ts`** knows what is held and where it would land, and nothing else does. It changes only when the answer does. `useCanvasBusy()` is true while something is held: what lies over the canvas makes way.
- **`changes.ts`** says what is different between two documents, in words: for the title of Undo, and for going there after it (`undoLast`, `redoLast`), on the tab where it happened. Nothing is written down when something is changed, but for what was in the hand (`byHand`): Kitchen going down past Hall and Hall going up give the same page.
- **`commands.ts`** is everything that can be done to the panes of the open tab. Each one is a single undo step, says what it did to a screen reader, and leaves the focus somewhere.

For what comes from outside, such as a row of the panel:

```ts
onPointerDown={(e) =>
  beginExternalDrag(e, {
    label: 'Sump pump, Tank, 3 sensors',
    w: 3, h: 8,                       // cells
    asSection: false,                 // true for an area: it lands between two sections
    canUse: (item) => ...,            // panes that can take it
    onStart, onCancel,                // the panel steps aside and comes back
    onDrop: (place) => ...,           // { kind: 'place' | 'section' | 'pane' }
  })
}
onClick={() => placeNext(spec, true)} // the same without a pointer; true: the keyboard stays
```

`placePane(spec, place.landing)` and `placeSection(panes, place.before)` put it there. Without a pointer an area goes to `placeSection(panes, edgeAfterSelected())`. The element needs the class `drag-source` and has to stay in the page while it is held: hide a panel, do not take it down.

## 9. What is gone

`EditModeBanner`, `Palette`, `Inspector`, `RowEditor`, `EntityPicker` as a list box, `StarterFromLiveModal`, `SampleBrowser`, `RemapEntitiesModal` (now `ReplaceDevices`, 6.2), the Welcome tab of instructions, the width and height buttons, and every JSON field. Three props lost their field, because they have done nothing for a long time: the color of a scene, the accent of a title and the word a chart printed for its span. The icon of a number in a table has none either: the pane does not draw it. A saved one keeps them all. "Confirm before action" of a button is "Ask before it acts" now; a saved one shows as Always, and Always is written both ways, so that an older version asks as well (`older` in the schema).

## 10. Proof

- The looks table is tested with every entity of a real Home Assistant (the `demo` integration, `local_todo`, `local_calendar`) and of a made-up large house: each gets a look, no look is offered that shows nothing, and the first one is what a person would choose. That list is written to a file and read by a human once: `src/edit/looks/fixtures/first-looks-*.txt`, and the same for the sections in `src/edit/sections/fixtures/home-*.txt`. A change of the table fails there and shows what it changes for whom.
- `buildSection` and `packSection` over a few thousand random areas: no overlap, no hole, no size a look does not have.
- Every template in an empty house, a small one and a large one.
- In a browser: a pane from drop to finished without the keyboard, in under ten seconds. The same without a mouse. The same on a tablet. `tests/start`, `canvas` and `panel.spec.ts` have one part each, `editor.spec.ts` whole paths: from an empty page to a finished one, with every step undone and done again.
- In a real Home Assistant: a person with nothing gets a dashboard of their house in four presses. It takes two, three on a phone (`tests_ha/dashboard.spec.ts`). And a room that somebody fills there while the panel is open can be added at once.

## 11. In this order

1. The house and the looks, the sections and the templates. No interface.
2. The canvas: dock, no jump, dragging, swapping, snapping.
3. The panel: Add and Pane.
4. Starting: from my home, from a template, the first tab.
5. One hand over all of it: one frame for the windows, one chooser, one order of the floors, the paths from one part to the next.

## 12. What turned out different

Notes to self: worth knowing before somebody plans it again.

- **The settings do not open after something was added.** Whoever fills a page adds one thing after the other. The new pane stands at the foot of the house with four looks and a Settings button (7).
- **A pane also offers the looks of what else stands on its device.** Without that there was no way from the sump pump, which becomes its alarm first, to a dial of its level (7).
- **"No room" was the wrong answer over a small gap.** People aim at the gap and do not think of the size first. So the pane takes the size that fits (7). And over a pane of another size it goes into a row of its own there, since a swap would leave a hole (8).
- **Limits have no colors.** An amber and a red number field in the panel said that something was the matter. Warn and alarm are told apart by their signs.
- **Rooms with a single thing share a section, and lamps that are alone in one get a pane each** (5). The first pages that were made from a real house were pages of headers.
- **The house of a new Home Assistant has three rooms and nothing in them.** So "has rooms" says nothing; what counts is where the devices are (6).
- **An empty tab is the first run.** The three ways are not a page of their own: Reset, and a tab somebody emptied, lead back to them (6).
- **Floors come from the ground up and then down**, in the tabs and in every list. By level both began in the cellar (3).
- **The panel is no window, and everything else behind More is one.** Only what somebody looks at the page for stays beside it.
