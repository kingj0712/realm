# Live data: forecasts, calendars, to-do lists, events and long history

Status: contract for the build. Message formats were read from the Home Assistant 2026.12.3 source, not from memory. Where the code and this page disagree, fix one of them in the same commit.

## 1. Why

Five panes look finished in the demo and are thin on a real install, because Home Assistant does not put their data in the state of the entity:

| Pane                         | On a real install today                 | Where the data is                                    |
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
5. **Old data stays while new data is fetched**, also across a lost connection, a refusal and a new window of days. It goes when the entity goes.
6. **An error is said once and quietly**, in the place where the data would stand ("Forecast not available"), never as a toast. A refused subscription is tried again after 1, 2, 4, 8 and then every 15 minutes, and at once when the connection comes back.
7. **Whatever is missing on this version is left out.** `unknown_command` means older Home Assistant: use the fallback in section 3, or leave the slot out. Do not ask again until the page is loaded again. It means that only when the integration is loaded (`components` of `get_config`, asked for at that moment). For some seconds after a restart the websocket is up and the to-do lists are not, and the answer is the same. Then the slot is left out and the question is asked again, as after a refusal.
8. **Days are the days of the house** (`src/format/zone.ts`).

## 3. Sources

Subscriptions go through `hass.connection.subscribeMessage(callback, message, { resubscribe: false })`, and Realm subscribes again itself when the connection says `ready`. The first message after that is a full answer again. The connection could do it by itself, but:

- it says nothing when the second time is refused, and after a restart of Home Assistant it is (rule 7). The pane would keep its old data until the page is loaded again;
- it sends the same message again, with a `start_time` from hours ago.

**A subscription can also die in silence.** An integration that is reloaded makes new entities, and the subscriptions stay with the old ones. The only sign is the state of the entity: it was `unavailable` and is back, or, when that took a few milliseconds, it is the same state with a new `last_changed`. Then Realm subscribes again too.

### 3.1 Forecast

- `{ type: 'weather/subscribe_forecast', entity_id, forecast_type: 'daily' | 'hourly' | 'twice_daily' }`, events `{ type, forecast: [...] | null }`. `null` is "none at the moment", not an error.
- What an entity has is in `supported_features`: 1 daily, 2 hourly, 4 twice daily. Asking for another one is refused with `forecast_not_supported`.
- Panes use **daily**. Without it, **twice daily** folded into days: the day entry (`is_daytime`) gives the high and the condition, the night entry gives the low, and the higher chance of rain of the two is the chance of the day. Without either, **hourly** folded into days, and only days that are at least three quarters covered (today: whatever is left).
- The details window also shows the **next 24 hours** when there is an hourly forecast: temperature as a line, the chance of rain as bars, on one time axis.
- An old `forecast` attribute (template weather) is still read when the entity supports none of the three.

### 3.2 Calendar

- `{ type: 'calendar/event/subscribe', entity_id, start, end }`, events `{ events: [...] | null }`. `null` is an error of the service behind it: keep what there was.
- Fallback for `unknown_command`: `GET calendars/<entity_id>?start=&end=` through `hass.callApi`, with everything in the query string (`liveHistory.ts` says why), every 15 minutes and whenever the entity changes. Its `start` and `end` are objects, `{ dateTime }` or `{ date }`, where the subscription sends plain text.
- The window starts at the beginning of today and is 28 days long. It is asked for again when the day changes.
- Events have `summary`, `start`, `end`, and maybe `description`, `location`, `uid`, `recurrence_id`, `rrule`. The subscription leaves out what there is not and adds `all_day`, REST says `null` and has no `all_day`. An all-day event ends on the day after its last.

### 3.3 To-do

- `{ type: 'todo/item/subscribe', entity_id }`, events `{ items: [{ uid, summary, status: 'needs_action' | 'completed', due, description, ... }] }`.
- Ticking off is `todo.update_item` with `{ item: uid, status }`, only with `supported_features & 4`. Without it the rows have no box.
- A tick is a command like any other (`useCommand`, one topic per item): it is done when the subscription reports the new status, not when the call returns. The command layer watches an entity today, so it needs a way to be told that an item changed.
- **Done has three forms.** Most lists report the new status. Todoist shows only what is open: the task is gone, or, when it repeats, back as an open one with its next date. All three are the answer to a tick (`hasStatus`).
- An item without a `uid` cannot be ticked.
- An empty state (unknown) is not an empty list. A list that is starting up is sent as `{ items: [] }`, and its state can arrive a moment before or after its items: an empty answer beside a count of 3 is one that is not there yet.

### 3.4 Events of the house

The pane becomes useful without a template sensor. Its feed is made of two things:

- **Notifications of Home Assistant:** `{ type: 'persistent_notification/subscribe' }`, events `{ type: 'current' | 'added' | 'updated' | 'removed', notifications: { id: { notification_id, title, message, created_at } } }`. They stay until somebody dismisses them, also after a day. Each can be dismissed in the details window (`persistent_notification.dismiss`, `{ notification_id }`, no target). Level: warning when the text of the title says failed, error, invalid or problem (of the message, when there is no title), otherwise info. The message is Markdown: show it as plain text, never as HTML.
- **What happened:** `{ type: 'history/stream', start_time, entity_ids, no_attributes: true }`, events `{ states: { id: [{ s, lu, lc? }] }, start_time?, end_time? }`, times in seconds. The first message is the past and begins with the state each entity had at `start_time`. A second one has what was not in the database yet, and can come some seconds later. Then every change. Only the messages of the past have a `start_time`.

**An event is a known state that differs from the known state before it.** Unavailable, unknown and what is on its way (opening, locking, arming, pending) are skipped, not compared with.

**Not the logbook**, which this page asked for at first (`logbook/event_stream`). Tried on 2026.12.3:

- After every restart it has an "off" for each contact that was offline while its radio came up, and not the `unavailable` before it, because that one had no state before it. Every door in the house was closed at 5:45, and nothing in the message says that it was not.
- What changed during the restart is missing, for the same reason: a lock that was unlocked before it and locked after it.
- It does not ask whether the user may read an entity. The history does.
- An empty list of entities means all of them.

**The words** come from `stateText`, through `changeText` beside it, so the feed says "Front door opened" the way the pane says Open. The level comes from there as well, with one exception: open and unlocked are a warning while they last, and the pane of the door says so. That a door was opened this morning is not a warning.

**What repeats is folded.** Changes of one entity less than ten minutes apart are one line:

- A door that opens and closes thirty times in an hour is "Garage door opened 30 times", with the time of the last one. Its window says since when. Above 99 it is "99+ times".
- The way back is no line of its own when it follows within those ten minutes. After that it is news ("Garage door closed": it was open all afternoon).
- The cover and the contact of one garage door, with the same words in the same minute, are one line.

- `entityIds` (new, optional) picks what is watched. Left out, it is everything that can matter: safety detectors, doors, garage and entry covers, locks, alarm panels, at most 40, in that order, without what is hidden or a diagnostic. Someone who chose entities gets only those, and the notifications. Numbers and dates never are events.
- The window is 24 hours, as the pane says.
- Both parts are waited for, or the headline would be one thing and then another. When one of them is refused the other is shown.
- `entityId` stays: a sensor with an `items` list works as before and then nothing else is asked. The sensor of the demo in a saved dashboard is nobody's choice: on a real install that pane has the events of the house.

### 3.5 Long history

- `{ type: 'recorder/statistics_during_period', start_time, end_time?, statistic_ids: [entity_id], period: 'hour' | 'day', types: [...] }`, answer `{ [id]: [{ start, end, mean, min, max, change, state, sum }] }`, times in ms.
- Only for entities with a `state_class`. For the others, and when the answer has no rows for the entity, the raw history stays the source, with what the recorder still has.
- **Windows of more than three days** read hourly statistics for the past and raw history for the last 24 hours. A point carries the mean as its value and the real minimum and maximum, which the band behind a line already knows how to draw.
- **Bars and the calendar map** read daily statistics: `change` for something that is counted, `mean` for something that is measured. Days are cut by Home Assistant in the time zone of the house.
- **Today** is not finished, and the last hour is not in the statistics yet. For a counter, today is what the statistics say plus what the meter counted since the end of their last row (`counted`, through a reset). For a reading it is the mean of the hours and the raw points after them, weighted by time.
- Statistics are refreshed at 12 minutes past the hour (Home Assistant writes them at about ten past) and not at every change of the state.
- Units: the rows come in the unit the entity shows. Check it against the state, and convert or refuse. Never print a number in the wrong unit.
- A pane that asks for 28 days and gets 9 says so, as it does now.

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
  statistics.ts      Pure: rows in, points and days out, today put together
  use*.ts            One hook each: useForecast, useAgenda, useTodoItems, useHouseEvents, useDays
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
- The pure part is tested with messages recorded from a real Home Assistant, kept in `fixtures/`.
- `HistoryCache` stays the only owner of series over time. Statistics are a second provider inside it, not a second cache.

## 5. Proof

Not done until it has run against a real Home Assistant (`npm run test:ha`, the container from the storage work):

- Weather, calendar and to-do against the `demo`, `local_calendar` and `local_todo` integrations. A task ticked in Realm is ticked in Home Assistant, and one added there appears here without a reload.
- A notification made in Home Assistant appears and can be dismissed. A lock that opens is in the feed with the right words.
- Statistics: imported with `recorder/import_statistics` for 30 days, then the bars, the map and a 30 day trend compared with the numbers put in, on a day with a clock change as well.
- The connection cut and restored: nothing empties, nothing doubles.
- **Every pane on a real device.** The `demo` integration has a lock, covers, climate, fans, a vacuum, media players, lights, valves, an alarm panel and more. Each pane that commands something does it there once, and the entity in Home Assistant is checked, not only the pane.

## 6. Not in this step

Adding or editing tasks and events, several calendars in one pane, weather alerts, camera events, statistics of external sources.
