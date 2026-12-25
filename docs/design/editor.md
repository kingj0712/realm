# Editor: from a device to a pane

Status: contract for the build. How edit mode looks and moves is in `visual-language.md` section 9 and is not repeated here. This page says what the editor knows, what it does by itself, and what it leaves to the person.

## 1. The idea

Today somebody picks one of 61 pane types, gets it filled with sample data, and then types or searches an entity id for each of its fields. That is backwards. Nobody thinks "I need a donut". They think "the sump pump", "the bedroom", "is the garage closed".

So the editor starts from the house. Home Assistant already knows it: floors, areas, the devices in them, and the entities each device has.

- **Drop an entity:** a pane that fits it, at a size that fits it.
- **Drop a device:** one pane with its related entities already in their places.
- **Drop an area:** a whole section, with a header, laid out without holes.
- **Do not like the look?** Switch it. The entities stay where they belong.

The person never sees an entity id unless they want to, never writes JSON, and never fills in a form before there is something to look at.

## 2. Rules

1. **Show first, ask later.** Every action makes something at once, with the best guess. Changing it is one step away, and Undo takes it back as one step.
2. **A guess is explained.** The inspector says where a value came from ("From the same device") and offers the others.
3. **Home Assistant's words.** Names, areas, icons and units come from there and follow it. A pane stores a name of its own only when somebody typed one, or when it stands in the section of its area and repeats the area's name ("Basement temperature" in Basement is "Temperature").
4. **Everything by drag also works by a press**, and by the keyboard.
5. **Nothing is offered that will not work.** A look the entity cannot fill is not in the list. An entity that has never reported comes last and says so.
6. **Hidden stays hidden.** What is hidden or disabled in Home Assistant does not appear. Diagnostic and configuration entities stand under "More" of their device.
7. **The canvas is the preview.** Panes in the editor are the real ones, live, at their true size.
8. **A saved dashboard does not change** because of any of this. No new version of the document. Old panes work in the new editor.

## 3. The house

`src/house/`, pure except for one hook.

`hass` has the registries in memory: `floors`, `areas`, `devices`, `entities` (the display list: device, area, category, hidden, platform, translation key). `main.tsx` hands them to the store, which ignores them unless one was replaced. Without Home Assistant there is a sample house for the demo entities, so the editor can be used and tested in `npm run dev`.

```ts
interface House {
  floors: Floor[]; // by level, then name
  areas: Area[]; // each with its floor, or none
  devices: Device[];
  things: Map<string, Thing>; // by entity id
}
interface Thing {
  id: string;
  name: string; // friendly name
  short: string; // without the name of its device, or of its area
  domain: string;
  deviceClass?: string;
  stateClass?: string;
  unit?: string;
  numeric: boolean;
  features: number;
  category?: 'config' | 'diagnostic';
  deviceId?: string;
  areaId?: string; // its own, else that of its device
  reported: boolean;
  live: boolean;
}
```

- An entity's own area wins over its device's.
- An area can name its own temperature and humidity sensor. They win over any other in that area.
- Devices without entities, and service devices (add-ons, integrations, Home Assistant itself), are left out of the areas and stand under "Not in a room".
- What has neither device nor area (helpers, templates, scripts) is grouped by kind under "Not in a room".
- 2,500 entities have to be built in under 20 ms and searched in under 5 ms per key.

## 4. Looks

A **look** is a pane type together with what it needs and what it can take. It is what the person chooses in the inspector, under a plain name: Number, Dial, Ring, Bar, Trend, Tank, Daily bars. `src/edit/looks/`, pure.

```ts
interface Look {
  id: string;
  type: string; // of the registry
  name: string; // "Dial"
  main: Match; // what it is about
  mainProp: string; // entityId, fanEntityId, ...
  slots: Slot[]; // the rest, filled from the same device or area
  needs?: string[]; // slots without which it is not offered
  sizes: SizeClass[]; // the ones it is good at, best first
  props?: (thing: Thing, house: House) => Record<string, unknown>; // min, max, limits, icon
  fits: (thing: Thing, filled: number) => number; // 0 = not offered, higher = first
}
interface Slot {
  prop: string;
  role: string; // battery, humidity, download, lock, finish: shared between looks
  name: string; // "Download speed"
  match: Match;
  from: 'device' | 'area';
}
```

- Every one of the 61 types is in the table, also those about the whole house (Sankey, Energy, Presence, Notifications). Those have no main entity: they fill themselves from the house and are offered in the gallery and by the starter, not for a dropped sensor.
- **First guess.** The most specific look that can be filled wins: a look that fills four slots from the same device beats one that shows a number. Some fixed points:

| Dropped | First | Also |
| --- | --- | --- |
| Temperature, humidity, any reading | Number (S) | Trend, Dial, Ring for %, Bar, Plot |
| A level of a tank, oil, propane, salt | Tank (M) | Number, Bar, Ring, Trend |
| A meter that only goes up | Daily bars (M) | Number, Calendar map |
| Smoke, water, CO, gas, glass | Alarm (S) | Status |
| Door, window, motion, plug | Status (S) | |
| Light: on and off, dimmable, with colors | Toggle, Slider, Color | each other |
| Switch | Toggle (S) | |
| Lock, garage door, gate | Button (S) | Status |
| Blind, curtain, awning | Blinds, Curtain (M) | Button |
| Thermostat | Thermostat (M) | Setpoint (S) |
| Fan, fan with a light, purifier | Toggle, Light and fan, Air purifier | |
| Player, camera, vacuum, lawn mower, weather, person, calendar, to-do list, timer, scene, script | Their own pane | Button, Status |
| Car, washer, dryer, dishwasher, printer | Vehicle, Laundry, Appliance (M) with every sensor of the device in place | Status |
| Router, NAS, server | Network, NAS, Server | Number |

- **A dropped device** gives the one best pane over all its entities. The inspector then lists what is left ("Also on this device") with a plus on each.
- **Switching looks** carries everything over by role: the main entity, the slots both have, name, icon, limits, precision, minimum and maximum. What the new look has no place for is kept until the pane is deselected, so switching back brings it back.
- **Limits** come along for kinds everybody agrees on: a battery warns at 20 and alarms at 10, a freezer above 15 °F. For everything else there are none. An invented limit is a false alarm.
- The look a pane has now is found from its type. A type with no look (a removed one) shows its fields as before.

## 5. Sections

A section is what stands between two headers. There is no section in the document, only `HeaderTile`s, and `sectionsOf(items)` reads them.

- `buildSection(area, house)` makes a header and panes for an area. It picks **what somebody looks at**, not everything: alarms first, then climate, lights, covers and locks, doors and windows, media and machines, readings. At most eight panes are checked, the rest is in the list, unchecked.
- **Many of a kind become one pane:** from three doors and windows a Status list, from five lights a list with switches, from four readings of one kind a Multi metric.
- **No holes.** `packSection(panes)` places them in full-width bands. It may give a pane another size out of `sizes` to close a band. It never invents a size, and never leaves a gap: a section of three small panes becomes one band of three wider ones.
- A section goes in at the nearest edge between two sections, where the line shows: in a long section that is often the one above. What is below moves down, as one undo step.
- A header moves its whole section: up, down, to another tab, duplicate, delete. All of it one undo step.

## 6. Starting

| Start | What happens |
| --- | --- |
| **Build from my home** | Choose floors and areas (all are checked). A first tab with what concerns the whole house: alarms, doors and locks, who is home, weather, energy, notifications. Then a tab per floor, a section per area. Everything can be looked at before it is made, and unchecked. |
| **From a template** | The template with the devices of this house in it (6.1). |
| **Empty** | A tab with one line that says what to do. |

They are the three cards of the first tab of a new installation, and stand in the dock under More.

### 6.1 Templates in a real house

A template is full of sample devices. On a real installation that made a page of placeholders. `fitTemplate(items, house)` finds a real one for every pane: same domain and device class, then the likeness of the name, then what the look needs. Each is used once. A pane nothing fits is left out, and its band is packed again. The preview says how it went: "23 of 31 panes found a device". The Showcase tab of a new installation offers the same with one button.

## 7. The panel

One panel at the right (visual-language.md 9.5 for its frame), with two faces:

**Add**

- A search field over names, areas, devices and ids. Typing "bed light" finds the light in the bedroom.
- Chips: Everything, Not on this dashboard, Sensors, Controls.
- The house as a tree: floor, area, device, entity. Areas start closed, except the only one. A row has a name, its value now, a mark when it is already on this tab, and a plus that shows on hover and always on touch.
- Dragging a row: the panel steps aside so the whole canvas is free, the grid shows where it will land at its true size, and a chip under the pointer says what it becomes ("Sump pump, Tank, 3 sensors").
- Dropping on a pane that can take it: "Use here". The pane keeps its look and size.
- Second tab, **Gallery:** every look rendered live at its S or M size with sample data, by what it is for. Choosing one asks for the device last, with the ones that fit it already listed.

**Pane** (something is selected)

- Its entity: name, area, value now, change. The id is there in small mono.
- **Look:** the ones that fit, as small live pictures.
- **Parts:** one row per slot, filled or empty. An empty one offers what the device has. Then "Also on this device".
- **Size:** the classes this look is good at, as small rectangles in proportion, and Fit, which takes the recommended one.
- **Name and icon.** Empty follows Home Assistant and shows what that gives.
- **Limits:** warn and alarm, above and below, as four number fields on a small scale with the value of now on it. No JSON.
- **More**, closed: the remaining fields of the schema, each in words. JSON is left only for a service of one's own.

Several panes selected (Shift, or a drag over the empty canvas): move, size, delete, to another tab. No fields.

## 8. The canvas

visual-language.md 9.1 to 9.4. `src/edit/canvas/`. In addition:

- Resizing snaps to the classes a look is good at. Alt gives any size.
- A dropped or new pane arrives selected.
- Copy and paste of panes with Ctrl+C and Ctrl+V, also between tabs. A header alone stands for its section. They are text on the clipboard, so they also go to Realm in another window.
- Phone and tablet: the plus and Undo work everywhere. Below 900px panes are not dragged, they are moved in a list (9.3).

How it is made:

- **react-grid-layout only places the panes.** It can neither trade two of them nor say why a drop was refused. The gestures are ours, on pointer events: `follow.ts` follows one pointer (press or rest, edge scrolling, Escape), `pointer.ts` has the gestures, `lift.ts` moves what is held by hand on the element, so no pane is drawn again while it moves.
- **Where something lands is one pure function**, `landAt` in `landing.ts`: a free place, a swap, a new row, a pane that can use it, or no room. `dropHeld` and `insertHeld` make the new tab out of that answer. `moves.ts` does the same for the keyboard and the Move menu.
- **`canvasStore.ts`** knows what is held and where it would land, and nothing else does. It changes only when the answer does. `useCanvasBusy()` is true while something is held: what lies over the canvas makes way.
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
onClick={() => placeNext(spec)}       // the same without a pointer
```

`placePane(spec, place.landing)` and `placeSection(panes, place.before)` put it there. Without a pointer an area goes to `placeSection(panes, edgeAfterSelected())`. The element needs the class `drag-source` and has to stay in the page while it is held: hide a panel, do not take it down.

## 9. What goes

`Palette`, `EntityPicker` as a list box, `StarterFromLiveModal`, `SampleBrowser`, `EditModeBanner` (gone), the width and height buttons, the JSON fields for limits and state words, the Welcome tab of instructions. **Remap** stays under More as "Replace devices", for a dashboard that came from another house.

## 10. Proof

- The looks table is tested with every entity of a real Home Assistant (the `demo` integration, `local_todo`, `local_calendar`) and of a made-up large house: each gets a look, no look is offered that shows nothing, and the first one is what a person would choose. That list is written to a file and read by a human once.
- `buildSection` and `packSection` over a few thousand random areas: no overlap, no hole, no size a look does not have.
- Every template in an empty house, a small one and a large one.
- In a browser: a pane from drop to finished without the keyboard, in under ten seconds. The same without a mouse. The same on a tablet.
- In a real Home Assistant: a person with nothing gets a dashboard of their house in four presses.

## 11. In this order

1. The house and the looks, the sections and the templates. No interface.
2. The canvas: dock, no jump, dragging, swapping, snapping.
3. The panel: Add and Pane.
4. Starting: from my home, from a template, the first tab.
