# Live data: forecasts, calendars, to-do lists, events and long history

Status: built, and seen working in a real Home Assistant 2026.12.3 (section 5 says what, section 7 what turned out different from the plan). Message formats were read from its source, not from memory. Where the code and this page disagree, fix one of them in the same commit.

## 1. Why

Five panes looked finished in the demo and were thin on a real install, because Home Assistant does not put their data in the state of the entity:

| Pane                         | On a real install, before               | Where the data is                                    |
| ---------------------------- | --------------------------------------- | ---------------------------------------------------- |
| Weather                      | No forecast                             | `weather/subscribe_forecast`                         |
| Calendar                     | The current or next event only          | `calendar/event/subscribe`, REST on older versions   |
| To-do                        | A count, nothing to tick off            | `todo/item/subscribe`                                |
| Notifications                | Nothing, unless a template sensor feeds it | `persistent_notification/subscribe` and `history/stream` |
| Bars, calendar map, long trends | At most ten days                     | `recorder/statistics_during_period`                  |

The last row is the least visible and the most wrong. The recorder deletes raw history after **ten days** (`purge_keep_days`, default 10). Fourteen bars, a 28 day map and a 30 day tank trend cannot be filled from it, whatever we ask for. Statistics are kept for good, and a day of them is one row instead of thousands.

## 2. Rules

1. **Tiles never see `hass`.** They use a hook per kind of data and get plain, typed, ready values. `main.tsx` stays the only place that touches the object.
2. **One path for demo and live.** The hook answers for a sample entity from the demo store and for a real one from Home Assistant, in the same shape. A tile has no `if (live)`.
3. **One subscription per question.** Two panes on one calendar with the same window share it. It is counted, and let go 30 seconds after the last pane went away, so a tab switch and back costs nothing.
4. **Nothing flashes.** Until the first answer a pane shows what the entity itself says (the temperature, the next event, the count) and leaves the rest out. It never shows an empty list, a zero or "Nothing planned" that turns into something else a moment later.
5. **Old data stays while new data is fetched**, also across a lost connection, a refusal and a new window of days. It goes when the entity goes. That is about the same question. The answer to another one is no older version of it: two weeks of history are not four, and the log of the front door knows nothing about the shed. Then it is `waiting`, or `error`.
6. **An error is said once and quietly**, never as a toast. One sentence for all of them, `notAvailable('Forecast')` in `src/format/missing.ts`, and one look: `.slot-note` where the list or the forecast would stand, the line under the hero for a pane whose data is a number (To-do, the bars, the calendar map), the header of the feed, where its count would be. When there is nothing else to show, it is the line of an empty pane. A refused subscription is tried again after 1, 2, 4, 8 and then every 15 minutes, and at once when the connection comes back.
7. **Whatever is missing on this version is left out.** `unknown_command` means older Home Assistant: use the fallback in section 3, or leave the slot out. Do not ask again until the page is loaded again. It means that only when the integration is loaded (`components` of `get_config`, asked for at that moment). For some seconds after a restart the websocket is up and the to-do lists are not, and the answer is the same. Then the slot is left out and the question is asked again, as after a refusal.
8. **Days are the days of the house** (`src/format/zone.ts`). The days of an agenda are the exception: a pane prints its hours on the clock of the viewer (or of the house, when the HA profile says so), and the day of an event is counted on the same clock.

## 3. Sources

Subscriptions go through `hass.connection.subscribeMessage(callback, message, { resubscribe: false })`, and Realm subscribes again itself when the connection says `ready`. The first message after that is a full answer again. The connection could do it by itself, but:

- it says nothing when the second time is refused, and after a restart of Home Assistant it is (rule 7). The pane would keep its old data until the page is loaded again;
- it sends the same message again, with a `start_time` from hours ago.

**A subscription can also die in silence.** An integration that is reloaded makes new entities, and the subscriptions stay with the old ones. The only sign is the state of the entity: it was `unavailable` and is back, or, when that took a few milliseconds, it is the same state with a new `last_changed`. Then Realm subscribes again too.

### 3.1 Forecast

- `{ type: 'weather/subscribe_forecast', entity_id, forecast_type: 'daily' | 'hourly' | 'twice_daily' }`, events `{ type, forecast: [...] | null }`. `null` is "none at the moment", not an error: Home Assistant sends it when its own forecast is too old to pass on. An empty list is the same.
- What an entity has is in `supported_features`: 1 daily, 2 hourly, 4 twice daily. Asking for another one is refused with `forecast_not_supported`.
- Panes use **daily**. Without it, **twice daily** folded into days: the day entry (`is_daytime`) gives the high and the condition, the night entry gives the low, and the higher chance of rain of the two is the chance of the day. Without either, **hourly** folded into days, and only days that are at least three quarters covered (today: whatever is left, as long as that is six hours. Two hours before midnight have a high and a low, and neither is the day's).
- **Whose day it is.** A day is a day of the house, on any screen. Most services give noon or midnight of the house. Open-Meteo gives midnight UTC, which names a day and is no moment: read as one, the whole week was off by one in America. It counts as a name when every entry is at midnight UTC, because the night of the US weather service begins at 18:00, and that is midnight UTC in Chicago. A day given as 23:00 is the next one (steps of 24 hours over the end of summer time).
- In the evening some services know only the night that is left of today. Then today has a low and no high.
- **The unit is part of the key.** When somebody changes the unit of the entity its state has the new one at once, and the forecast is sent again only when there is a new one.
- The line under the number begins with the chance of rain today from 30% on ("Rain 80%"), because today is not in the columns and a coat is what most people look for.
- With **fewer than three days ahead** and an hourly forecast the columns have hours, every third one from the next on. That is the one case in which a pane asks for the hours by itself.
- The details window also shows the **next 24 hours** when there is an hourly forecast: temperature as a line, the chance of rain as bars, on one time axis. They are asked for when the window opens (or before, see above). A pane keeps the place of the days until they are there, so nothing in it moves.
- An old `forecast` attribute (template weather) is still read when the entity supports none of the three.

### 3.2 Calendar

- `{ type: 'calendar/event/subscribe', entity_id, start, end }`, events `{ events: [...] | null }`. `null` is an error of the service behind it: keep what there was.
- Fallback for `unknown_command`: `GET calendars/<entity_id>?start=&end=` through `hass.callApi`, with everything in the query string (`liveHistory.ts` says why), every 15 minutes and whenever the entity changes. Its `start` and `end` are objects, `{ dateTime }` or `{ date }`, where the subscription sends plain text.
- The window starts at the beginning of today and is 28 days long. It is asked for again when the day changes. Home Assistant sends what touches the window, so an event that began last week and is still on is in it.
- Until the list is there the pane has the event of the entity itself, and keeps the place of the others. It also has that one when the list is empty, because the next event can be further off than 28 days. With neither, nothing is said until there is an answer.
- The pane leads with what is next (`inPaneOrder` in `agenda.ts`). Today first, what has an hour before what takes all day. Then the **long** ones, the first to end first: through a midnight and for 24 hours or more, a school holiday or a trip, also on their first day. Then what is later. The headline is never a long one when there is something else until the end of tomorrow, or the holiday is all a small pane says for two weeks of evenings. When the event of the entity is a long one, the pane waits for the list instead of naming it and then something else.
- A long event says until when ("to Jan 1") where the others have their hour. The window has the order of the pane.
- Events have `summary`, `start`, `end`, and maybe `description`, `location`, `uid`, `recurrence_id`, `rrule`. The subscription leaves out what there is not and adds `all_day`, REST says `null` and has no `all_day`. An all-day event ends on the day after its last. Every turn of a recurring event has the same `uid`. An event may have no title (a calendar that only says somebody is busy) and is an event all the same.

### 3.3 To-do

- `{ type: 'todo/item/subscribe', entity_id }`, events `{ items: [{ uid, summary, status: 'needs_action' | 'completed', due, description, ... }] }`.
- Ticking off is `todo.update_item` with `{ item: uid, status }`, only with `supported_features & 4`. Without it the rows have no box.
- A tick is a command like any other (`useCommand`, one topic per item): it is done when the subscription reports the new status, not when the call returns. It `follows` the list, because a task is not in the state of the entity (section 4).
- **Done has three forms.** Most lists report the new status. Todoist shows only what is open: the task is gone, or, when it repeats, back as an open one with its next date. All three are the answer to a tick (`hasStatus`).
- An item without a `uid` cannot be ticked.
- An empty state (unknown) is not an empty list. A list that is starting up is sent as `{ items: [] }`, and its state can arrive a moment before or after its items: an empty answer beside a count of 3 is one that is not there yet. The hook says `waiting` for it, to a pane and to a tick that is out: a task that is not in such a list has not been ticked off.

### 3.4 Events of the house

The pane becomes useful without a template sensor. Its feed is made of two things:

- **Notifications of Home Assistant:** `{ type: 'persistent_notification/subscribe' }`, events `{ type: 'current' | 'added' | 'updated' | 'removed', notifications: { id: { notification_id, title, message, created_at } } }`. They stay until somebody dismisses them, also after a day. Each can be dismissed in the details window (`persistent_notification.dismiss`, `{ notification_id }`, no target). Level: warning when the text of the title says failed, error, invalid or problem (of the message, when there is no title), otherwise info. The message is Markdown: show it as plain text, never as HTML. A pane has the title, and the message only when the title is one word ("Laundry: The dryer is done") or missing. The window has both.
- **What happened:** `{ type: 'history/stream', start_time, entity_ids, no_attributes: true }`, events `{ states: { id: [{ s, lu, lc? }] }, start_time?, end_time? }`, times in seconds. The first message is the past and begins with the state each entity had at `start_time`. A second one has what was not in the database yet, and can come some seconds later. Then every change. Only the messages of the past have a `start_time`.

**An event is a known state that differs from the known state before it.** Unavailable, unknown and what is on its way (opening, locking, arming, pending) are skipped, not compared with.

**Not the logbook**, which this page asked for at first (`logbook/event_stream`). Tried on 2026.12.3:

- After every restart it has an "off" for each contact that was offline while its radio came up, and not the `unavailable` before it, because that one had no state before it. Every door in the house was closed at 5:45, and nothing in the message says that it was not.
- What changed during the restart is missing, for the same reason: a lock that was unlocked before it and locked after it.
- It does not ask whether the user may read an entity. The history does.
- An empty list of entities means all of them.

**The words** come from `stateText`, through `changeText` beside it, so the feed says "Front door opened" the way the pane says Open. The level comes from there as well, with one exception: open and unlocked are a warning while they last, and the pane of the door says so. That a door was opened this morning is not a warning.

**Something serious goes on, or is over** (`until` of a `FeedEvent`): `null` while the entity is still in that state, else when it left it, and left out when it is offline. What goes on is the headline before anything that is over, with "Ongoing since 4:19 PM" under it, and only that is counted in the header. What is over keeps its shape, hollow, and says "Cleared 4:19 PM, after 3 min". A notification is neither: that nobody has dismissed it does not mean that the login still fails.

**What repeats is folded.** Changes of one entity less than ten minutes apart are one line:

- A door that opens and closes thirty times in an hour is "Garage door opened 30 times", with the time of the last one. Its window says since when. Above 99 it is "99+ times".
- The way back is no line of its own when it follows within those ten minutes. After that it is news ("Garage door closed": it was open all afternoon).
- The cover and the contact of one garage door, with the same words in the same minute, are one line.

- `entityIds` (new, optional) picks what is watched. Left out, it is everything that can matter: alarm panels, locks, garage and entry covers, safety detectors, doors, at most 120, in that order (what there is least of first, or forty leak sensors leave no room for the front door), without what is hidden or a diagnostic. Someone who chose entities gets only those, and the notifications. Numbers and dates never are events.
- The window is 24 hours, as the pane says.
- Both parts are waited for, or the headline would be one thing and then another. When one of them is refused the other is shown.
- `entityId` stays: a sensor with an `items` list works as before and then nothing else is asked. An item can have an `until` of its own. The sensor of the demo in a saved dashboard is nobody's choice: on a real install that pane has the events of the house.

### 3.5 Long history

- `{ type: 'recorder/statistics_during_period', start_time, end_time?, statistic_ids: [entity_id], period: 'hour', types: [...] }`, answer `{ [id]: [{ start, end, mean, min, max, change, state, sum }] }`, times in ms. A field that was asked for and that the entity does not have is `null`, an entity without rows is left out.
- Only for entities with a `state_class` of `measurement`, `total` or `total_increasing`. `measurement_angle` (wind direction) has an average and no extremes, so it stays with the readings. For the others, and when the answer has no rows for the entity, the raw history stays the source, with what the recorder still has.
- **Windows of more than three days** read hourly statistics for the past and raw history for the last 24 hours. A point carries the mean as its value and the real minimum and maximum, which the band behind a line already knows how to draw. Both are stored in one go: a day on the axis of a month, and the month a moment later, is a chart that jumps. A timeline (on and off, zones) of a week is raw history, the statistics know nothing of it.
- **The seam.** The hour in which the readings begin is taken from the statistics, and the readings count from its end. So no hour is there twice and none is missing, and the hour that is not compiled yet never matters.
- **Bars and the calendar map** are made of the same hours: `change` for something that is counted, `mean` for something that is measured, cut at the midnights of the house. Not `period: 'day'`, for two reasons found on a real install. A row of a day does not say how much of the day it knows: a thermometer that was offline from five in the morning got a day of 2.6 degrees between days of 10. And yesterday lacks its last hour until ten past midnight. Home Assistant reads the same rows from its database either way (50 ms and 30 ms for ten entities over 30 days).
- **A finished day of a reading** that is known for less than three quarters is a gap. It has its real lowest and highest beside the average.
- **A finished day of a meter** is known when there is a reading from before it and one in it, however long it was offline: `change` and `counted` both have what went by in a gap. An inverter is offline from dusk to dawn, and judged by its hours it had no day at all. When a radio was silent for two days, all of it is on the day it came back, as on Home Assistant's own energy page, and the day between them is a gap. For the first day it takes the evening before, so a day more is asked for than is shown.
- Every day of a meter knows what it had come to **by this time of the day** (`byNow`), by the clock of the house. That is what today is compared with.
- A viewer in another zone sees the days of the house. A midnight that does not exist (Chile, where the clocks go forward at twelve) is the moment they do.
- **Today** is the hours up to where the readings begin, and then the readings: `counted` for a counter, through a reset, from what the meter showed at the end of the last hour, and weighted by time for a reading.
- The statistics are asked for again **every 12 hours**. The readings cover the last 24, so nothing is missing in between. A refusal is tried again after 1, 2, 4, 8 and then every 10 minutes, like the raw history, and the readings of the whole window stand in for as long.
- **After a long sleep** a tablet asks for the window of its panes and not for the time it was away. What was held from before that is let go, or the last reading would be drawn through the gap.
- **Statistics younger than the recorder's ten days** (a `state_class` that was added last week) have less than the readings do. Then the readings are asked for over the whole window as well, and the hours are only used for what comes before them.
- Units: the rows come in the unit the entity shows, if Home Assistant can convert. If it cannot, they come in the old unit and the answer does not say so. `display_unit_of_measurement` of `recorder/get_statistics_metadata` does: rows in any other unit than that of the state are not used. When the unit of an entity changes, everything held for it is dropped.
- The raw history has the same trap: the recorder keeps what was recorded, 15 (°C) and then 60 (°F). The first row comes with its unit (`minimal_response` without `no_attributes`, which costs nothing). When that is another one, the history is asked for again with the unit in every row, and the part in the old unit is left out.
- **What is asked for in one go is one question**, for the statistics and for the raw history. This matters more than the number of rows: Home Assistant took two seconds for a day of ten sensors in ten requests, and 0.2 in one. What one of them still needs (its history in the new unit) or is refused is its own affair: the others have their answer.
- A pane that asks for 28 days and gets 9 says so. A window is `ready` when its own stretch is in, and `error` when that was refused, whatever another pane has (`phase` in `HistoryCache.ts`).
- **The two day panes lead with today**, whatever the meter shows: 12,856 kWh over four weeks of bars is the one number nobody can do anything with. While the days are on their way only the place of the number is there. After a second it is what the meter shows, and the header says "Meter". The same when the days are refused, with "History not available" under it. A meter whose `last_reset` is today is today already.

## 4. Shape of the code

```
src/hass/live/
  link.ts            What we need from hass: connection, callApi, callWS. Set by main.tsx.
  shared.ts          One subscription per key: counted, kept 30 s, retried. No React.
  useLive.ts         The one hook on top of it. For the hooks below, not for tiles.
  fakeHass.ts        A connection that is answered by hand, for the unit tests.
  forecast.ts        Pure: messages in, ForecastDay[] and hours out
  calendar.ts        Pure: both shapes of an event in, AgendaEvent[] out
  todo.ts            Pure
  events.ts          Pure: notifications and states in, FeedEvent[] out
  statistics.ts      Rows in, hours out, and how they are asked for. For HistoryCache only.
  batched.ts         What is asked for in one go, as one question
  use*.ts            One hook each: useForecast, useHourlyForecast, useAgenda, useTodoItems,
                     useHouseEvents. Tiles import them from src/hass, like every other hook.
```

- A hook returns `{ data, phase }` with `phase: 'waiting' | 'ready' | 'none' | 'error'`. `none` is "this entity does not have it". `data` is there exactly when the phase is `ready`: as long as there is something to show, older or not, there is no error to speak of.
- A source is a **query**: a key, whose data it is, how to ask Home Assistant and how to read the answer, and how to read a sample.

```ts
const todoQuery = (entityId: string): LiveQuery<TodoItem[]> => ({
  key: `todo:${entityId}`,
  entityId,
  live: {
    kind: 'subscription',
    message: () => ({ type: 'todo/item/subscribe', entity_id: entityId }),
    read: (message) => ({ data: readItems(message) }), // todo.ts
  },
  sample: { kind: 'entity', read: ([entity]) => ({ data: sampleItems(entity) }) },
});
export const useTodoItems = (entityId: string) => useLive(useMemo(() => todoQuery(entityId), [entityId]));
```

- Three kinds of source: `subscription`, `request` (again at a time of its choosing, and when the entity changes if it says so) and `entity` (what is in the store already: every sample, and an attribute of a real entity). `older` is the fallback for `unknown_command`.
- `read` answers `{ data }`, `'none'` or `'failed'` (a `null` that means trouble at the other end: what was there stays). A source that sends changes gets what it has so far as the second argument, and says `more: true` for a part that is not to be shown yet.
- The key says everything about the question. A window of days is in it, and `family` (the key without the window) lets a new day show the answer of the day before until it has its own.
- Without an `entityId` it is about the house: live on a real install, a sample in the demo and in the catalog.
- The store has them all in `HassStore.liveData`, and the link is private to the store.
- A command that is about something in there says so with `follows: { watch, done }` in its `CommandSpec`, in place of `done`. `watch` is that of `useLiveSource(query)`, and `done` looks at its `read()`. A command about the house itself (dismissing a notification) is `useCommand('')`: it goes out without a target.
- The pure part is tested with messages recorded from a real Home Assistant, kept as fixtures in `src/hass/live/fixtures/`.
- `HistoryCache` stays the only owner of series over time. Statistics are a second provider inside it, not a second cache. So the hook for days is with the other history hooks: `useHistoryDays` in `useHistory.ts`, `{ data, phase }` like the rest. Beside it are `useHistoryHours` (the hours of today and what is usual in each, for the window) and `useHistoryPhase`, for a pane whose picture changes when its history comes: the points of a long window are an empty list while they are on their way, when they were refused and when there are none. The arithmetic (`resample`, `summarize`, `daysOf`, `hoursOfToday`) is in `historySeries.ts`.

## 5. Proof

Seen in a container of Home Assistant 2026.12.3 with Realm open inside it, and kept as tests: `npm run test:ha`, in `tests_ha/live.spec.ts` and, for the last point, `tests_ha/devices.spec.ts`. What the demo integration does not have (a lock with a code, a plug and a list that refuse, sensors with a past) is in `tests_ha/house/`.

- Weather, calendar and to-do against the `demo`, `local_calendar` and `local_todo` integrations. A task ticked in Realm is ticked in Home Assistant, and one added there appears here without a reload.
- A notification made in Home Assistant appears and can be dismissed. A lock that opens is in the feed with the right words, and a leak goes on until it has cleared.
- Statistics: imported with `recorder/import_statistics` for 30 days, then the bars, the map and a 30 day trend compared with the numbers put in, on a day with a clock change as well. One of the meters is offline every night.
- The connection cut and restored: nothing empties, nothing doubles.
- **Every pane on a real device.** The `demo` integration has a lock, covers, climate, fans, a vacuum, media players, lights, valves, an alarm panel and more. Each pane that commands something does it there once, and the entity in Home Assistant is checked, not only the pane. The harness of `tests/panes.spec.ts` measures the same devices at five sizes and on a phone.

What a kind without a pane of its own gets:

| Kind | Button pane | Toggle pane | Value or Status pane |
| --- | --- | --- | --- |
| Siren, remote | On or off, and a button for the other | The lamp switches it | On or off |
| Humidifier, water heater | The same, with the reading and the target. Neither can be set | The lamp switches it | The mode, without the numbers |
| Lawn mower | Mow, pause, dock | Its word, nothing to press | Its word |
| Valve | Open, stop, close, and how far it is open. The position cannot be set | The lamp opens and closes it | Open or closed |
| Alarm panel | Arm away, arm home, disarm, with the code. Night and vacation cannot be armed | Its word, nothing to press | Its word |
| Update | Both versions and Install, which asks, then how much is done | Its word, nothing to press | Its word |
| Select, number, text, date, time | What it is set to, nothing to press | The same | The same. A number has its trend in a Value pane |
| Button, scene | Run, and when it last ran | "No data" until the first press, then the moment of the last one | The same |
| Script | Run and Stop | The lamp runs and stops it | On or off |
| Notify, event | "No data" until something happens, then the moment of the last time | The same | The same |

## 6. Not in this step

Adding or editing tasks and events, several calendars in one pane, weather alerts, camera events, statistics of external sources.

## 7. What turned out different

The plan is above as it is now. What it said before, and why it changed:

| Plan | Now | Because |
| --- | --- | --- |
| Events from the logbook | `history/stream` | After every restart the logbook has a "closed" for each contact that came up offline, misses what changed meanwhile, and shows a user entities he may not read. |
| Bars and map from `period: 'day'` | From the hours | A row of a day does not say how much of the day it knows. |
| Statistics again every hour | Every 12 hours | The readings cover the last 24 hours, so nothing is missing in between. |
| A request per series | Everything asked in one go is one question | Home Assistant took 2 s for a day of ten sensors in ten requests, 0.2 s in one. |
| All days in the zone of the house | The agenda is on the clock the pane prints | "Tomorrow 1:00 AM" has to be tomorrow on the same clock. |
| The next event by start time | What is next today, then what has been on for days | A school holiday was the headline for two weeks and hid the dentist. |
| Whatever is left of today makes a day | Six hours of it, at least | The two hours before midnight have a high and a low that are not the day's. |
| A day known for less than 18 hours is a gap | That is for readings. A meter needs a reading before it and one in it | An inverter is offline every night and had no days at all. |
| The bars lead with the state of the entity | With today | A meter that never starts over is what most installs have. |
| Today beside the average of a day | Beside what is usual by now | Until the evening every heavy day read as a light one. |
| Forty entities in the feed, the detectors first | 120, what there is least of first | A house with a leak sensor under every sink did not watch its front door. |
| The feed tells what happened | And whether it is over | A smoke detector that had cleared stood over a leak that was still running. |

Found when the parts were put together on real data, and good to know for the next pane:

- **XL is 572px beside the sidebar of Home Assistant** and 680 in the demo. A plan that assumes two columns there has to ask (`columnsThatFit`). Two lists had one column and left half of their rows out over an empty half.
- **A lead column beside a list is never wider than 300px** (`heroRoom`, pane.css). In a pane of 12 columns the arithmetic said 507, and headlines were cut off.
- **A pane of six rows** (160px) has 32px under its hero. One row of three figures is a leftover: put them in the header or in the line, or leave them out.
- **Keep the place with an empty block**, `<div className="day-bars chart-first" />`. Without one a long number beside a chart is 44px until the answer comes and 32 from then on.
- **Several screens at the same moment** wait for each other in the database of Home Assistant: one page of 26 live panes had everything 0.35 s after it asked, three pages opened together 4 to 6 s. What is shown meanwhile matters.
- **The first hours of a day are no day.** They count in the total and can be the high, but not in the low or the average, nor in the scale of the colors.
- **Look at a meter that never starts over**, one that counts back and a thermometer, not only at the sample. All three are in the demo now (`sensor.house_meter`, `sensor.grid_meter`, `sensor.outdoor_temperature`).
- **Several browsers at once** still wait: with four of them the days took over three seconds, alone 0.15 s. That is what the meter after one second is for.

Found with real devices, and good to know for the next pane that commands something:

- **Ask the features, every time.** Two of the demo's five vacuums cannot start and had a Clean button. `supports`, `canSwitch`, `coverCan` and `mediaCan` know, and an entity that sends 0 can do nothing.
- **On is not "anything but off".** A lock that is locked and a valve that is closed do not say off (`isOn`), and a mower in its dock is neither.
- **An attribute that is missing is not zero.** A player with a length and no position does not stand at 0:00, and a light that shows a color has no temperature of white.
- **A refusal can be a key** (`invalid_code`), with its text in Home Assistant (`src/hass/refusal.ts`). And `hass.callService` shows a message of its own unless its fifth argument is `false`.
- **Its words are not always the ones of our demo**, and the size of a word hangs on the longest one: "Returning to dock" made every robot small.
