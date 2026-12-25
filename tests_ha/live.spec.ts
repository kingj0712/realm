// What is not in the state of an entity, from a real Home Assistant: forecasts, calendars,
// to-do lists, notifications, what happened in the house, and thirty days of statistics.
// The contract is docs/design/live-data.md. How the messages are read has unit tests with
// recorded ones (src/hass/live); here is whether they are the right questions, and what
// happens to the panes when something changes or the connection goes.

import type { Locator } from '@playwright/test';
import { board, pane } from './board';
import { expect, test, type Device } from './device';
import {
  Socket,
  addIntegration,
  callService,
  firstMessage,
  importStatistics,
  setState,
  stateOf,
  store,
  type StatisticsHour,
} from './homeAssistant';
import { HOUR, dateAt, hourAt, houseDate, inWords } from './houseClock';

const FAMILY = 'calendar.family';
const GROCERIES = 'todo.groceries';

const texts = (where: Locator, selector: string) => where.locator(selector).allInnerTexts();
async function details(desk: Device, id: string): Promise<Locator> {
  await desk.tile(id).locator('.tile__label').click();
  const window = desk.page.locator('.tile-modal');
  await expect(window).toBeVisible();
  return window;
}

// ---- a calendar and a list of our own ----

interface CalendarEvent {
  uid: string;
  summary: string;
}
async function eventsOf(entityId: string): Promise<CalendarEvent[]> {
  const { events } = await firstMessage<{ events: CalendarEvent[] }>('calendar/event/subscribe', {
    entity_id: entityId,
    start: new Date(Date.now() - 24 * HOUR).toISOString(),
    end: new Date(Date.now() + 40 * 24 * HOUR).toISOString(),
  });
  return events;
}
async function calendar(command: 'create' | 'delete', data: Record<string, unknown>) {
  const socket = await Socket.open('admin');
  await socket.call(`calendar/event/${command}`, { entity_id: FAMILY, ...data });
  socket.close();
}
const addEvent = (summary: string, dtstart: string, dtend: string) =>
  calendar('create', { event: { summary, dtstart, dtend } });
async function removeEvent(summary: string) {
  for (const { uid } of (await eventsOf(FAMILY)).filter((event) => event.summary === summary)) {
    await calendar('delete', { uid });
  }
}

interface Task {
  summary: string;
  status: 'needs_action' | 'completed';
}
const tasksOf = async (entityId: string): Promise<Task[]> =>
  (await firstMessage<{ items: Task[] }>('todo/item/subscribe', { entity_id: entityId })).items;
const statusOf = (task: string) => async () =>
  (await tasksOf(GROCERIES)).find(({ summary }) => summary === task)?.status;

test.beforeAll(async () => {
  await addIntegration('local_calendar', { calendar_name: 'Family', import: 'create_empty' });
  await addIntegration('local_todo', { todo_list_name: 'Groceries' });
  await expect.poll(async () => (await stateOf(GROCERIES)).state).toMatch(/^\d+$/);
  // From a run before this one, when the container was kept.
  for (const event of await eventsOf(FAMILY)) await calendar('delete', { uid: event.uid });
  for (const task of await tasksOf(GROCERIES)) {
    await callService('todo.remove_item', { entity_id: GROCERIES, item: task.summary });
  }
  await addEvent('Dentist', `${houseDate(1)}T09:00:00`, `${houseDate(1)}T10:00:00`);
  await addEvent('Birthday', houseDate(3), houseDate(4));
  await addEvent('Furnace service', `${houseDate(6)}T10:30:00`, `${houseDate(6)}T12:00:00`);
  for (const item of ['Milk', 'Bread', 'Eggs']) {
    await callService('todo.add_item', { entity_id: GROCERIES, item });
  }
});

test('the forecast is that of Home Assistant, on the days of the house', async ({ open }) => {
  const south = 'weather.demo_weather_south';
  await store(
    board([
      pane('south', 'WeatherTile', south, 'L'),
      pane('north', 'WeatherTile', 'weather.demo_weather_north', 'L'),
    ]),
  );
  const desk = await open();
  const days = desk.tile('south').locator('.forecast__day');
  await expect(days.first()).toBeVisible();
  const { forecast } = await firstMessage<{
    forecast: Array<{ datetime: string; temperature: number; templow: number }>;
  }>('weather/subscribe_forecast', { entity_id: south, forecast_type: 'daily' });
  const ahead = forecast
    .map((day) => ({ ...day, date: dateAt(Date.parse(day.datetime)) }))
    .filter(({ date }) => date > houseDate(0));
  const shown = await texts(desk.tile('south'), '.forecast__day');
  expect(shown.length).toBeGreaterThanOrEqual(4);
  const expected = ahead.slice(0, shown.length);
  const degrees = (value: number) => `${Math.round(value)}°`;
  expect(shown.map((day) => day.toLowerCase())).toEqual(
    expected.map(({ date }) => inWords(date).slice(0, 3).toLowerCase()),
  );
  expect(await texts(desk.tile('south'), '.forecast__hi')).toEqual(
    expected.map((day) => degrees(day.temperature)),
  );
  expect(await texts(desk.tile('south'), '.forecast__lo')).toEqual(
    expected.map((day) => degrees(day.templow)),
  );
  await expect(desk.tile('north').locator('.forecast__day').first()).toBeVisible();
  await desk.shot('50-weather');
});

test('the agenda has the events, and those that are made or deleted meanwhile', async ({ open }) => {
  await store(board([pane('family', 'CalendarTile', FAMILY, 'XL')]));
  const desk = await open();
  const family = desk.tile('family');
  await expect(family.locator('.headline')).toHaveText('Dentist');
  await expect(family).toContainText('Birthday');
  await expect(family).toContainText('Furnace service');
  await addEvent('Plumber', `${houseDate(2)}T08:00:00`, `${houseDate(2)}T09:00:00`);
  await expect(family).toContainText('Plumber');
  await removeEvent('Plumber');
  await expect(family).not.toContainText('Plumber');
  // Not for a frame, while the list was on its way.
  for (const { text } of await desk.frames()) expect(text).not.toMatch(/Nothing planned|No events/i);
  const window = await details(desk, 'family');
  const what = await window
    .locator('.agenda-detail__what')
    .evaluateAll((rows) => rows.map((row) => row.firstChild!.textContent));
  expect(what).toEqual(['Dentist', 'Birthday', 'Furnace service']);
  await desk.shot('51-calendar');
});

test('tasks are ticked in both places, and a list that refuses says so', async ({ open }) => {
  await store(
    board([
      pane('list', 'TodoListTile', GROCERIES, 'T'),
      pane('refusing', 'TodoListTile', 'todo.refusing_list', 'T'),
      pane('council', 'TodoListTile', 'todo.council_pickups', 'T'),
    ]),
  );
  const desk = await open();
  desk.expectComplaints(/\[realm\] callService failed/);
  const [list, refusing] = [desk.tile('list'), desk.tile('refusing')];
  await expect(list.locator('.row__name')).toHaveText(['Milk', 'Bread', 'Eggs']);
  await list.getByRole('checkbox', { name: /^Milk/ }).click();
  await expect.poll(statusOf('Milk')).toBe('completed');
  await expect(list.locator('.task.is-asked')).toHaveCount(0);

  await callService('todo.add_item', { entity_id: GROCERIES, item: 'Coffee' });
  await expect(list).toContainText('Coffee');
  await callService('todo.update_item', { entity_id: GROCERIES, item: 'Milk', status: 'needs_action' });
  await expect(list.locator('.row__name')).toHaveText(['Milk', 'Bread', 'Eggs', 'Coffee']);
  await callService('todo.remove_item', { entity_id: GROCERIES, item: 'Coffee' });
  await expect(list).not.toContainText('Coffee');

  await refusing.getByRole('checkbox', { name: /^Milk/ }).click();
  await expect(refusing).toContainText('The service is not reachable');
  await expect(
    desk.page.locator('.toast', { hasText: 'Ticking off, Milk: The service is not reachable' }),
  ).toHaveCount(1);
  await expect(refusing.locator('.task.is-done')).toHaveCount(0);

  // One that cannot be changed has no boxes, and neither has it a word about that.
  await expect(desk.tile('council')).toContainText('Paper');
  await expect(desk.tile('council').getByRole('checkbox')).toHaveCount(0);
  await desk.shot('52-tasks');
});

test('notifications come and go, and a lock that opens is in the feed', async ({ open }) => {
  const door = 'lock.front_door';
  await callService('persistent_notification.dismiss_all', {});
  if ((await stateOf(door)).state !== 'locked') await callService('lock.lock', { entity_id: door });
  await callService('persistent_notification.create', {
    notification_id: 'backup',
    title: 'Backup failed',
    message: 'No space left on **the disk**',
  });
  await store(
    board([
      pane('feed', 'NotificationFeedTile', {}, 'XL'),
      pane('door', 'NotificationFeedTile', { entityIds: [door], label: 'Front door' }, 'M'),
    ]),
  );
  const desk = await open();
  await expect(desk.tile('feed')).toContainText('Backup failed');
  await callService('persistent_notification.create', {
    notification_id: 'dryer',
    title: 'The dryer is done',
    message: 'Since a minute',
  });
  await expect(desk.tile('feed')).toContainText('The dryer is done');

  const window = await details(desk, 'feed');
  // Markdown, shown as the text it is.
  await expect(window).toContainText('No space left on the disk');
  await expect(window.locator('.feed__row :is(strong, b, img, a)')).toHaveCount(0);
  await window.getByRole('button', { name: 'Dismiss, Backup failed' }).click();
  const socket = await Socket.open('admin');
  const there = async () =>
    (await socket.call<Array<{ notification_id: string }>>('persistent_notification/get')).map(
      ({ notification_id: id }) => id,
    );
  await expect.poll(there).toEqual(['dryer']);
  await expect(window).not.toContainText('Backup failed');
  await callService('persistent_notification.dismiss', { notification_id: 'dryer' });
  await expect(window).not.toContainText('The dryer is done');
  socket.close();
  await desk.page.keyboard.press('Escape');

  await callService('lock.unlock', { entity_id: door });
  for (const id of ['feed', 'door']) await expect(desk.tile(id)).toContainText('Front Door unlocked');

  // A leak goes on until it does not, and the pane knows the difference.
  const leak = 'binary_sensor.basement_floor_wet';
  const [headline, line] = ['.headline', '.context-line'].map((part) => desk.tile('feed').locator(part));
  await setState(leak, 'on');
  await expect(headline).toContainText('Basement Floor Wet');
  await expect(line).toContainText('Ongoing since');
  await setState(leak, 'off');
  await desk.shot('53-feed');
  // In the window, by its name: the other tests have left alarms of their own here, and one
  // of those may still go on.
  const entry = (await details(desk, 'feed')).locator('.feed__row', { hasText: 'Basement Floor Wet' });
  await expect(entry).toHaveClass(/is-over/);
  await expect(entry).toContainText('Cleared');
  await expect(entry.locator('[aria-label="Alarm, cleared"]')).toHaveCount(1);
});

test('thirty days of statistics are the numbers that were put in', async ({ open }) => {
  const [shed, meter, solar] = ['sensor.shed_temperature', 'sensor.water_meter', 'sensor.solar_meter'];
  // Home Assistant writes the row of an hour ten seconds after its end, and calls it an
  // error when there is one already.
  const sinceTheHour = Date.now() % HOUR;
  if (sinceTheHour < 20_000) await new Promise((done) => setTimeout(done, 20_000 - sinceTheHour));
  // Every hour of thirty days and a bit, up to the one that is going on.
  const until = Math.floor(Date.now() / HOUR) * HOUR;
  const from = until - 31 * 24 * HOUR;
  const starts = Array.from({ length: (until - from) / HOUR }, (_, i) => from + i * HOUR);
  // Another height every day, and warmer in the afternoon.
  const day = (ms: number) =>
    Math.round((Date.parse(`${dateAt(ms)}T12:00:00Z`) - Date.UTC(2026, 0, 1)) / 864e5);
  const warm = (ms: number) => 8 + (day(ms) % 7) + 3 * Math.cos(((hourAt(ms) - 15) / 12) * Math.PI);
  const litres = (ms: number) => 5 + (day(ms) % 5);
  await importStatistics(
    shed,
    { unit: '°C', unitClass: 'temperature' },
    starts.map((start) => ({
      start,
      mean: warm(start),
      min: warm(start) - 0.5,
      max: warm(start) + 0.5,
    })),
  );
  // It ends at the 5000 it shows, and at a total of nothing: the recorder has counted from
  // there since the house was started.
  const left = starts.reduce((sum, start) => sum + litres(start), 0);
  let counted = 0;
  await importStatistics(
    meter,
    { unit: 'L', unitClass: 'volume' },
    starts.map((start): StatisticsHour => {
      counted += litres(start);
      return { start, state: 5000 - left + counted, sum: counted - left };
    }),
  );
  // Nine hours of sun a day, and offline in between: no row for the night.
  const sunny = starts.filter((start) => hourAt(start) >= 8 && hourAt(start) < 17);
  await importStatistics(
    solar,
    { unit: 'kWh', unitClass: 'energy' },
    sunny.map((start, i): StatisticsHour => ({
      start,
      state: 800 - sunny.length + i + 1,
      sum: i + 1 - sunny.length,
    })),
  );
  // What a day has to be, from the same hours.
  const perDay = (value: (ms: number) => number) => {
    const days = new Map<string, number[]>();
    for (const start of starts) days.set(dateAt(start), [...(days.get(dateAt(start)) ?? []), value(start)]);
    return days;
  };
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

  await store(
    board([
      pane('warm', 'HistoryBarsTile', { entityId: shed, bars: 28, precision: 2 }, 'XL'),
      pane('used', 'HistoryBarsTile', { entityId: meter, bars: 28, precision: 1 }, 'XL'),
      pane('map', 'HeatmapTile', { entityId: meter }, 'XL'),
      pane('month', 'PlotTile', { entityId: shed, hours: 720, precision: 2 }, 'XL'),
      pane('solar', 'HistoryBarsTile', { entityId: solar, bars: 28 }, 'XL'),
    ]),
  );
  const desk = await open({ height: 1100 });
  // "Thu, Nov 26: 14.20 °C"
  const shown = async (id: string, cells: string) =>
    new Map(
      (
        await desk
          .tile(id)
          .locator(cells)
          .evaluateAll((all) => all.map((cell) => cell.getAttribute('title') ?? ''))
      ).map((title) => {
        const [, date, number] = /^(\w+, \w+ \d+): ([-\d.,]+)/.exec(title) ?? [title, title, 'NaN'];
        return [date, Number(number.replace(/,/g, ''))] as const;
      }),
    );
  const [bars, cells] = ['.day-bars__col', '.heatmap-tile__cell'];
  for (const [id, selector] of [
    ['warm', bars],
    ['used', bars],
    ['map', cells],
    ['solar', bars],
  ]) {
    await expect(desk.tile(id).locator(selector), id).toHaveCount(28);
  }
  const [warmth, water] = [perDay(warm), perDay(litres)];
  const screens = {
    warm: await shown('warm', bars),
    used: await shown('used', bars),
    map: await shown('map', cells),
    solar: await shown('solar', bars),
  };
  // Today is not over, and the readings of the recorder have their part in it.
  for (let ago = 27; ago >= 1; ago -= 1) {
    const date = houseDate(-ago);
    const [measured, used] = [warmth.get(date)!, water.get(date)!];
    const title = inWords(date);
    expect.soft(screens.warm.get(title), `warm ${title}`).toBeCloseTo(sum(measured) / measured.length, 1);
    expect.soft(screens.used.get(title), `used ${title}`).toBeCloseTo(sum(used), 0);
    expect.soft(screens.map.get(title), `map ${title}`).toBeCloseTo(sum(used), 0);
    expect.soft(screens.solar.get(title), `solar ${title}`).toBeCloseTo(9, 0);
  }
  // The number is today, and not the 5000 of the meter.
  const used = desk.tile('used');
  const soFar = Number(await used.locator('.hero__num').innerText());
  expect(soFar).toBeCloseTo(screens.used.get(inWords(houseDate(0)))!, 0);
  await expect(used.locator('.tile__meta')).toHaveText('Today');

  // The month as a line: its highest and lowest hour, which no average has.
  const month = starts.filter((start) => start >= Date.now() - 30 * 24 * HOUR);
  const figure = async (name: string) =>
    Number(new RegExp(`${name}\\s*([-\\d.]+)`, 'i').exec(await desk.tile('month').innerText())?.[1]);
  await expect.poll(() => figure('High')).toBeCloseTo(Math.max(...month.map(warm)) + 0.5, 1);
  await expect.poll(() => figure('Low')).toBeCloseTo(Math.min(...month.map(warm)) - 0.5, 1);
  await desk.page.waitForTimeout(500);
  await desk.shot('54-statistics');

  // Behind it the same days, and today by the hour beside what is usual.
  const window = await details(desk, 'used');
  await expect(window.locator('.day-window__days .day-bars__col')).toHaveCount(28);
  // The pane has as many figures as stand in a row, and from six in the morning on this is
  // the fourth. The window has all of them.
  await expect(window.locator('.stat-cell', { hasText: 'Meter' })).toContainText('5,000');
  await expect(window.locator('.hour-bars .day-bars__col')).toHaveCount(24);
  await expect(window.locator('.day-bars__col > .hour-bars__usual')).toHaveCount(24);
  await desk.page.waitForTimeout(500);
  await desk.shot('54-statistics-window');
});

test('the connection is cut and restored: nothing empties, nothing doubles', async ({ open }) => {
  await callService('persistent_notification.dismiss_all', {});
  await callService('persistent_notification.create', {
    notification_id: 'filter',
    title: 'Change the filter',
    message: 'Now',
  });
  await store(
    board([
      pane('weather', 'WeatherTile', 'weather.demo_weather_south', 'L'),
      pane('family', 'CalendarTile', FAMILY, 'L'),
      pane('list', 'TodoListTile', GROCERIES, 'M'),
      pane('lamp', 'ToggleTile', 'light.bed_light'),
      // High enough for what the other tests have left in it: a door jammed, an alarm.
      pane('feed', 'NotificationFeedTile', {}, 'XL'),
    ]),
  );
  const desk = await open();
  desk.expectComplaints(/WebSocket connection to/, /\[realm\]/, /^page error: Object$/);
  const [family, list, feed] = [desk.tile('family'), desk.tile('list'), desk.tile('feed')];
  await expect(family).toContainText('Furnace service');
  await expect(list).toContainText('Eggs');
  await expect(feed).toContainText('Change the filter');
  await expect(desk.tile('weather').locator('.forecast__day').first()).toBeVisible();
  const seen = (await desk.frames()).length;

  await desk.disconnect();
  await expect(desk.page.locator('.shell__status')).toHaveText('offline');
  // Something is asked for meanwhile, and that is said and not done later by surprise.
  await desk.tile('lamp').locator('.lamp').click();
  await expect(desk.tile('lamp')).toContainText('Connection lost');
  await addEvent('Chimney sweep', `${houseDate(2)}T11:00:00`, `${houseDate(2)}T12:00:00`);
  await callService('todo.add_item', { entity_id: GROCERIES, item: 'Tea' });
  await callService('persistent_notification.create', {
    notification_id: 'mail',
    title: 'Mail has arrived',
    message: 'Two letters',
  });
  await desk.page.waitForTimeout(1000);
  await desk.shot('55-cut');
  await desk.reconnect();
  await expect(family).toContainText('Chimney sweep', { timeout: 30_000 });
  await expect(list).toContainText('Tea');
  await expect(feed).toContainText('Mail has arrived');
  await desk.page.waitForTimeout(500);

  // Once each.
  for (const [rows, what] of [
    [family.locator('.agenda__what, .headline'), 'Chimney sweep'],
    [family.locator('.agenda__what, .headline'), 'Dentist'],
    [list.locator('.row__name'), 'Tea'],
    [list.locator('.row__name'), 'Milk'],
    [feed.locator('.feed__text, .headline'), 'Change the filter'],
    [feed.locator('.feed__text, .headline'), 'Mail has arrived'],
  ] as const) {
    await expect(rows.filter({ hasText: what }), what).toHaveCount(1);
  }
  const frames = (await desk.frames()).slice(seen);
  for (const what of ['Dentist', 'Milk', 'Change the filter', 'Sunny']) {
    const gone = frames.filter(({ text }) => !text.toLowerCase().includes(what.toLowerCase()));
    expect(gone, `${what} was there all the time`).toEqual([]);
  }
  // And it still hears what happens now.
  await removeEvent('Chimney sweep');
  await expect(family).not.toContainText('Chimney sweep');
  await callService('todo.remove_item', { entity_id: GROCERIES, item: 'Tea' });
  await expect(list).not.toContainText('Tea');
  await desk.shot('56-restored');
});
