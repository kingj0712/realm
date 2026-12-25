import { describe, expect, it } from 'vitest';
import type { HassEntity } from '../../types';
import { DAY_MS, HOUR_MS, MINUTE_MS } from '../historySeries';
import {
  notificationEvent,
  plainText,
  readItems,
  readNotifications,
  readStates,
  stateEvents,
  watchedIds,
  type FeedEvent,
  type HouseNotification,
  type StateLog,
} from './events';
import { fakeEntity } from './fakeHass';
import history from './fixtures/history.json';
import notifications from './fixtures/notifications.json';

// The messages in fixtures/ are those of a real Home Assistant.
const NOW = Date.parse(history.recordedAt);

function fold(messages: readonly unknown[], now = NOW): StateLog {
  return messages.reduce<StateLog>((soFar, message, i) => {
    const reading = readStates(message, i === 0 ? undefined : soFar, now);
    if (typeof reading === 'string') throw new Error(reading);
    return reading.data;
  }, {});
}

const lock = fakeEntity('lock.front_door', 'locked', { friendly_name: 'Front Door' });
const door = fakeEntity('binary_sensor.front_door', 'off', {
  friendly_name: 'Front door',
  device_class: 'door',
});
const back = fakeEntity('binary_sensor.back_door', 'off', {
  friendly_name: 'Back door',
  device_class: 'door',
});
const leak = fakeEntity('binary_sensor.basement_water_leak', 'off', {
  friendly_name: 'Basement water leak',
  device_class: 'moisture',
});
const garage = fakeEntity('cover.garage', 'closed', { friendly_name: 'Garage door', device_class: 'garage' });

// Minutes ago and the state from then on, as Home Assistant sends the past.
type Row = [minutesAgo: number, state: string];
const past = (states: Record<string, Row[]>) => ({
  states: Object.fromEntries(
    Object.entries(states).map(([id, rows]) => [
      id,
      rows.map(([ago, s]) => ({ s, a: {}, lu: (NOW - ago * MINUTE_MS) / 1000 })),
    ]),
  ),
  start_time: (NOW - DAY_MS) / 1000,
  end_time: NOW / 1000,
});
const live = (states: Record<string, Row[]>) => ({ states: past(states).states });
const ago = (event: FeedEvent) => Math.round((NOW - event.at!) / MINUTE_MS);
const told = (entity: HassEntity, rows: Row[]) =>
  stateEvents(fold([past({ [entity.entity_id]: rows })]), [entity]).map((e) => `${ago(e)} ${e.text}`);

describe('what happened, from the states', () => {
  const [recorded, nobody] = history.takes.map((take) => take.events);
  const all = (messages: readonly unknown[]) => stateEvents(fold(messages), [lock, door, back, leak]);
  const texts = (messages: readonly unknown[]) => all(messages).map((e) => e.text);

  it('reads the past, and what the database did not have yet', () => {
    // Twice each, a quarter of an hour apart.
    expect(texts(recorded.slice(0, 1))).toEqual([
      'Front door opened',
      'Front Door unlocked',
      'Front Door unlocked',
      'Basement water leak detected',
      'Front door opened',
    ]);
    // The leak that was over a moment before the question was asked.
    expect(all(recorded.slice(0, 2))[0]).toMatchObject({
      text: 'Basement water leak detected',
      level: 'alarm',
    });
    expect(texts(recorded.slice(0, 2))).toHaveLength(6);
  });

  it('follows what happens, and says nothing of a door that went offline', () => {
    const steps = recorded.slice(2).map((_, i) => texts(recorded.slice(0, i + 3))[0]);
    expect(steps).toEqual([
      // Unlocking is on its way to something.
      'Basement water leak detected',
      'Front Door unlocked 2 times',
      'Front door opened 2 times',
      // Offline, back, closed, locking and locked.
      ...Array(5).fill('Front door opened 2 times'),
    ]);
  });

  it('has nothing of a contact that only came back after every restart', () => {
    expect(texts(recorded).filter((text) => text.startsWith('Back'))).toEqual([]);
  });

  it('does not count what comes twice, or late', () => {
    const [first, second, ...rest] = recorded;
    const once = all(recorded);
    expect(all([first, second, second, ...rest, second])).toEqual(once);
    expect(all([first, rest[0], rest[1], second, ...rest.slice(2)])).toEqual(once);
  });

  it('has an entity nobody has heard of, and a message that is none', () => {
    expect(fold(nobody)).toEqual({});
    expect(readStates({ events: [] })).toBe('failed');
    expect(readStates(null)).toBe('failed');
    const { data } = readStates(past({ [door.entity_id]: [] })) as { data: StateLog };
    expect(stateEvents(data, [door, null])).toEqual([]);
  });

  it('knows how it was when the day began, and that this did not happen', () => {
    expect(told(door, [[1440, 'on']])).toEqual([]);
    expect(
      told(door, [
        [1440, 'on'],
        [300, 'off'],
      ]),
    ).toEqual(['300 Front door closed']);
  });

  it('does not tell a leak that has been there for days as one of today', () => {
    // The first row of the past is how it was when the day began, also for an alarm.
    expect(told(leak, [[1440, 'on']])).toEqual([]);
  });

  it('sees through a restart, and sees what changed during it', () => {
    expect(
      told(door, [
        [1440, 'off'],
        [300, 'unavailable'],
        [299, 'off'],
      ]),
    ).toEqual([]);
    expect(
      told(garage, [
        [1440, 'open'],
        [300, 'unavailable'],
        [298, 'closed'],
      ]),
    ).toEqual(['298 Garage door closed']);
  });

  it('does not say that a door was opened when it only came back open, but says an alarm', () => {
    expect(
      told(door, [
        [1440, 'unavailable'],
        [60, 'on'],
        [20, 'off'],
      ]),
    ).toEqual(['20 Front door closed']);
    expect(
      told(leak, [
        [1440, 'unavailable'],
        [60, 'on'],
      ]),
    ).toEqual(['60 Basement water leak detected']);
    expect(
      told(leak, [
        [1440, 'unavailable'],
        [60, 'off'],
      ]),
    ).toEqual([]);
  });

  it('is one line for a door that was opened and closed, and two for one that stood open', () => {
    expect(
      told(door, [
        [1440, 'off'],
        [100, 'on'],
        [99, 'off'],
      ]),
    ).toEqual(['100 Front door opened']);
    expect(
      told(garage, [
        [1440, 'closed'],
        [300, 'opening'],
        [299, 'open'],
        [60, 'closing'],
        [59, 'closed'],
      ]),
    ).toEqual(['59 Garage door closed', '299 Garage door opened']);
  });

  it('is one line for a garage door that opens thirty times in an hour', () => {
    const rows = Array.from({ length: 30 }, (_, i): Row[] => [
      [200 - 2 * i, 'open'],
      [199 - 2 * i, 'closed'],
    ]).flat();
    const [event, ...more] = stateEvents(fold([past({ [garage.entity_id]: [[1440, 'closed'], ...rows] })]), [
      garage,
    ]);
    expect(more).toEqual([]);
    expect(event).toMatchObject({ text: 'Garage door opened 30 times', level: 'info' });
    // The last time, and since when.
    expect(ago(event)).toBe(142);
    expect(event.from).toBe(NOW - 200 * MINUTE_MS);
  });

  it('knows whether something serious goes on, or since when it is over', () => {
    const until = (entity: HassEntity, rows: Row[]) =>
      stateEvents(fold([past({ [entity.entity_id]: rows })]), [entity]).map((e) =>
        typeof e.until === 'number' ? Math.round((NOW - e.until) / MINUTE_MS) : e.until,
      );
    const wet: Row[] = [
      [1440, 'off'],
      [60, 'on'],
    ];
    expect(until(leak, wet)).toEqual([null]);
    expect(until(leak, [...wet, [55, 'off']])).toEqual([55]);
    // It is back: one line, and it goes on.
    expect(until(leak, [...wet, [55, 'off'], [52, 'on']])).toEqual([null]);
    expect(until(leak, [...wet, [55, 'off'], [52, 'on'], [50, 'off']])).toEqual([50]);
    // The sensor is offline. Nobody knows, and nothing is said about it.
    expect(until({ ...leak, state: 'unavailable' }, [...wet, [55, 'unavailable']])).toEqual([undefined]);
    // A door that was opened is nothing serious.
    expect(until(door, wet)).toEqual([undefined]);
    // From one trouble into another, and out of it.
    const lockRows: Row[] = [
      [1440, 'locked'],
      [90, 'jammed'],
      [30, 'unlocked'],
    ];
    expect(until(lock, lockRows)).toEqual([undefined, 30]);
  });

  it('stops counting at some point', () => {
    const rows = Array.from({ length: 3000 }, (_, i): Row => [1200 - i / 10, i % 2 ? 'off' : 'on']);
    const log = fold([past({ [door.entity_id]: [[1440, 'off'], ...rows] })]);
    expect(log[door.entity_id].changes.length).toBe(400);
    const [event] = stateEvents(log, [door]);
    expect(event.text).toBe('Front door opened 99+ times');
    expect(event.from).toBeUndefined();
  });

  it('says a garage door once that is there as a cover and as a contact', () => {
    const contact = {
      ...door,
      entity_id: 'binary_sensor.garage',
      attributes: { ...garage.attributes, device_class: 'garage_door' },
    };
    const log = fold([
      past({
        [garage.entity_id]: [
          [1440, 'closed'],
          [50, 'opening'],
          [49.7, 'open'],
        ],
        [contact.entity_id]: [
          [1440, 'off'],
          [50, 'on'],
        ],
      }),
    ]);
    expect(stateEvents(log, [garage, contact]).map((e) => e.text)).toEqual(['Garage door opened']);
  });

  it('forgets what is older than a day, but not how it left things', () => {
    const later = NOW + 23 * HOUR_MS;
    const first = readStates(
      past({
        [door.entity_id]: [
          [1440, 'off'],
          [100, 'on'],
        ],
      }),
      undefined,
      NOW,
    ) as { data: StateLog };
    const rows = [{ s: 'off', lu: later / 1000 }];
    const { data } = readStates({ states: { [door.entity_id]: rows } }, first.data, later) as {
      data: StateLog;
    };
    expect(data[door.entity_id]).toEqual({ was: 'on', changes: [[later, 'off']] });
  });

  it('leaves out numbers and dates, and has scenes and buttons, whose state is a time', () => {
    const power = fakeEntity('sensor.power', '5', { unit_of_measurement: 'W' });
    const next = fakeEntity('sensor.next_alarm', '', { device_class: 'timestamp' });
    const scene = fakeEntity('scene.movie', '', { friendly_name: 'Movie night' });
    const log = fold([
      past({
        'sensor.power': [
          [1440, '5'],
          [30, 'low'],
        ],
        'sensor.next_alarm': [
          [1440, '2026-12-24T06:00:00Z'],
          [30, '2026-12-25T06:00:00Z'],
        ],
        'scene.movie': [
          [1440, '2026-12-23T20:00:00Z'],
          [30, '2026-12-25T05:00:00Z'],
        ],
      }),
    ]);
    expect(stateEvents(log, [power, next, scene]).map((e) => e.text)).toEqual(['Movie night activated']);
  });

  it('has the words of Home Assistant in another language', () => {
    const log = fold([
      past({
        [door.entity_id]: [
          [1440, 'off'],
          [30, 'on'],
          [29, 'off'],
          [28, 'on'],
        ],
      }),
    ]);
    const formatEntityState = (e: HassEntity) => (e.state === 'on' ? 'Offen' : 'Geschlossen');
    const [event] = stateEvents(log, [door], { language: 'de', formatEntityState });
    expect(event).toMatchObject({ text: 'Front door: Offen (2)', level: 'info' });
  });

  it('takes live news of something the recorder does not keep from the second one on', () => {
    const id = door.entity_id;
    const log = fold([past({}), live({ [id]: [[30, 'on']] }), live({ [id]: [[5, 'off']] })]);
    expect(stateEvents(log, [door]).map((e) => e.text)).toEqual(['Front door closed']);
  });
});

describe('notifications', () => {
  const [take] = notifications.takes;
  const steps = take.events.reduce<HouseNotification[][]>((all, message) => {
    const reading = readNotifications(message, all[all.length - 1]);
    if (typeof reading === 'string') throw new Error(reading);
    return [...all, reading.data];
  }, []);

  it('are there, are added, changed and removed', () => {
    expect(steps.map((list) => list.map((n) => n.title || n.message))).toEqual([
      ['Example Notification', 'Update available'],
      ['Example Notification', 'Update available', 'Backup failed'],
      ['Example Notification', 'Update available', 'Backup failed'],
      ['Example Notification', 'Update available', 'Backup failed', 'Only a message, no title'],
      ['Example Notification', 'Update available', 'Only a message, no title'],
    ]);
    expect(steps[2][2].message).toBe('No space left on the disk. Tried twice.');
    expect(steps[2][2].at).toBeGreaterThan(steps[1][2].at!);
  });

  it('are read again from the start after a reconnect', () => {
    expect(readNotifications(take.events[0], undefined)).toEqual({ data: steps[0] });
    expect(readNotifications(take.events[0], steps[4])).toEqual({ data: steps[0] });
    expect(readNotifications({ type: 'current', notifications: {} }, steps[4])).toEqual({ data: [] });
    expect(readNotifications({ type: 'current' })).toBe('failed');
  });

  it('are a line of plain text, with a warning for what went wrong', () => {
    const [example, update, backup] = steps[1].map(notificationEvent);
    // The title, or both twice as long and without the end. The window has the message.
    expect(example.text).toBe('Example Notification');
    expect(update).toMatchObject({ level: 'info', text: 'Update available' });
    expect(backup).toMatchObject({ level: 'warn', text: 'Backup failed' });
    expect(backup.notification!.message).toBe('No space left on the disk');
    const say = (title: string, message = '') => notificationEvent({ id: 'x', title, message, at: 0 });
    for (const title of ['Invalid config', 'Login attempt failed', 'A problem', 'Failure', '3 errors']) {
      expect(say(title).level).toBe('warn');
    }
    // A title says what it is about. Without one the message does.
    expect(say('Laundry', 'The dryer did not fail').level).toBe('info');
    expect(say('', 'Backup failed').level).toBe('warn');
    expect(say('Terrors of the deep').level).toBe('info');
    expect(say('').text).toBe('Notification');
    // One word is who says it, and not what.
    expect(say('Laundry', 'The dryer is done.').text).toBe('Laundry: The dryer is done.');
    expect(say('Laundry').text).toBe('Laundry');
    expect(say('', 'The dryer is done.').text).toBe('The dryer is done.');
  });

  it('are cut to what a pane can hold, and whole in the window', () => {
    const message = 'A very long story. '.repeat(100).trim();
    const event = notificationEvent({ id: 'x', title: 'Story', message, at: 0 });
    expect(event.text.length).toBeLessThan(250);
    expect(event.text.endsWith('...')).toBe(true);
    expect(event.notification!.message).toBe(message);
  });
});

describe('plainText', () => {
  it.each([
    ['**Bold** and *soft* and ~~gone~~ and `code`', 'Bold and soft and gone and code'],
    ['[Check it out](/config/integrations)', 'Check it out'],
    ['[wiki](https://example.com/a_(b)) now', 'wiki now'],
    ['[![a cat](/local/cat.png)](https://example.com)', 'a cat'],
    ['<https://example.com/x>', 'https://example.com/x'],
    ['# Heading\n\n\n\n* one\n+ two\n- three', 'Heading\n\n- one\n- two\n- three'],
    ['> quoted\n\n---\nafter', 'quoted\n\nafter'],
    ['```yaml\nfoo: bar\n```', 'foo: bar'],
    ['one<br>two<br/>three', 'one\ntwo\nthree'],
    ['<b>no</b> <img src=x onerror="alert(1)"> tag', 'no  tag'],
    ['one <script>alert(1)</script>two <script>three', 'one two three'],
    ['<ha-alert alert-type="error">Look</ha-alert>', 'Look'],
    ['a &amp; b &lt; c', 'a & b < c'],
    // Marks that are none.
    ['sensor.front_door_battery is at 5 * 3 * 2', 'sensor.front_door_battery is at 5 * 3 * 2'],
    ['below < 5 and above > 3', 'below < 5 and above > 3'],
    ['snake_case_name and __init__.py', 'snake_case_name and init.py'],
    ['\\*not soft\\*', '*not soft*'],
    ['', ''],
  ])('%s', (markdown, text) => {
    expect(plainText(markdown)).toBe(text);
  });

  it('is done with a hostile message in no time', () => {
    const started = performance.now();
    for (const piece of ['<!--', '<script>', '[', '![](', '**a', '_a ', '- - ', '<a', '`', '((((', '> > ']) {
      plainText(piece.repeat(20_000));
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('what is watched by itself', () => {
  const make = (id: string, deviceClass?: string) => fakeEntity(id, 'off', { device_class: deviceClass });

  it('is what can matter, what there is least of first', () => {
    const house = [
      make('alarm_control_panel.home'),
      make('lock.front'),
      make('cover.garage', 'garage'),
      make('cover.blinds', 'blind'),
      make('cover.awning'),
      make('binary_sensor.front', 'door'),
      make('binary_sensor.hall', 'motion'),
      make('binary_sensor.window', 'window'),
      make('binary_sensor.smoke', 'smoke'),
      make('binary_sensor.leak', 'moisture'),
      make('light.hall'),
      make('sensor.door_battery', 'battery'),
    ];
    expect(watchedIds(house)).toEqual([
      'alarm_control_panel.home',
      'lock.front',
      'cover.garage',
      'binary_sensor.leak',
      'binary_sensor.smoke',
      'binary_sensor.front',
    ]);
  });

  it('has the front door in a house with a leak sensor under every sink', () => {
    const leaks = Array.from({ length: 42 }, (_, i) => make(`binary_sensor.leak_${100 + i}`, 'moisture'));
    const door = make('binary_sensor.front', 'door');
    const ids = watchedIds([...leaks, door, make('lock.front'), make('alarm_control_panel.home')]);
    expect(ids).toHaveLength(45);
    expect(ids).toContain(door.entity_id);
  });

  it('has an end, and not what is hidden or a diagnostic', () => {
    const doors = Array.from({ length: 160 }, (_, i) => make(`binary_sensor.door_${100 + i}`, 'door'));
    const ids = watchedIds([make('lock.front'), ...doors, make('binary_sensor.smoke', 'smoke')], {
      'binary_sensor.door_100': { entity_id: 'binary_sensor.door_100', hidden: true },
      'binary_sensor.door_101': { entity_id: 'binary_sensor.door_101', entity_category: 'diagnostic' },
    });
    expect(ids).toHaveLength(120);
    expect(ids.slice(0, 3)).toEqual(['lock.front', 'binary_sensor.smoke', 'binary_sensor.door_102']);
  });
});

describe('a sensor with a log of its own', () => {
  it('is read newest first, without what makes no sense', () => {
    const items = [
      { time: '2026-12-24T10:00:00Z', level: 'alarm', text: 'Leak', entity_id: 'binary_sensor.leak' },
      { time: '2026-12-24T12:00:00Z', level: 'loud', text: 'Dryer finished', notification_id: 'dryer' },
      { time: 'soon', text: 'When?' },
      { text: '' },
      null,
    ];
    const events = readItems(fakeEntity('sensor.log', '3', { items }));
    expect(events.map((e) => `${e.level} ${e.text}`)).toEqual([
      'info Dryer finished',
      'alarm Leak',
      'info When?',
    ]);
    expect(events[0].notification?.id).toBe('dryer');
    expect(events[2].at).toBeNull();
    expect(readItems(fakeEntity('sensor.log', '3'))).toEqual([]);
    expect(readItems(null)).toEqual([]);
  });
});
