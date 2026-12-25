import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { AreaListTile } from './AreaListTile';
import { IrrigationTile } from './IrrigationTile';
import { MultiMetricTile } from './MultiMetricTile';
import { NotificationFeedTile } from './NotificationFeedTile';
import { PersonTile } from './PersonTile';
import { PresenceListTile } from './PresenceListTile';
import { TodoListTile } from './TodoListTile';

// The panes made of rows against a real store: what they say, what they leave out
// when they do not know, and what a press does. How they look is checked in the
// browser (tests/panes/lists.ts).
const NOW = new Date(2026, 11, 24, 20, 47).getTime();

function entity(id: string, state: string, attributes: Record<string, unknown> = {}, ageMs = 0): HassEntity {
  const stamp = new Date(NOW - ageMs).toISOString();
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

interface Options {
  history?: Record<string, RawPoint[]>;
  size?: [w: number, h: number];
}

function mount(ui: ReactElement, entities: HassEntity[], { history = {}, size = [336, 216] }: Options = {}) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const calls = vi.fn();
  store.setServiceHandler(calls);
  const view = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const { container } = view;
  const clean = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const text = (selector: string) => clean(container.querySelector(selector));
  const all = (selector: string) => [...container.querySelectorAll(selector)].map(clean);
  return { ...view, text, all, store, calls, q: (s: string) => container.querySelector(s) };
}

const S: [number, number] = [336, 104];
const M: [number, number] = [336, 216];
const T: [number, number] = [336, 328];
const L: [number, number] = [680, 216];
const XL: [number, number] = [680, 328];
const PHONE: [number, number] = [175, 216];

const at = (ms: number, s: string): RawPoint => ({ t: NOW - ms, s });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('PersonTile', () => {
  const ann = (state: string, ageMs: number, extra = {}) =>
    entity('person.ann', state, { friendly_name: 'Ann Lee', ...extra }, ageMs);

  it('says where, and since when', () => {
    const { text } = mount(<PersonTile entityId="person.ann" />, [ann('home', 95 * MINUTE_MS)], { size: S });
    expect(text('.tile__label')).toBe('Ann Lee');
    expect(text('.hero-word')).toBe('Home');
    expect(text('.context-line')).toBe('Since 19:12');
    expect(text('.avatar')).toBe('AL');
  });

  it('writes a zone the way its owner did, and away as a word', () => {
    expect(mount(<PersonTile entityId="person.ann" />, [ann('co-op', 1000)]).text('.hero-word')).toBe(
      'co-op',
    );
    cleanup();
    expect(mount(<PersonTile entityId="person.ann" />, [ann('not_home', 1000)]).text('.hero-word')).toBe(
      'Away',
    );
  });

  it('draws no day it does not know', () => {
    const { q } = mount(<PersonTile entityId="person.ann" />, [ann('home', HOUR_MS)], {
      history: { 'person.ann': [at(2 * HOUR_MS, 'not_home'), at(HOUR_MS, 'home')] },
    });
    expect(q('.state-strip')).toBeNull();
    expect(q('.stats')).toBeNull();
  });

  it('shows the week when the last day is one long bar', () => {
    const { text, all } = mount(<PersonTile entityId="person.ann" />, [ann('not_home', 2 * DAY_MS)], {
      history: { 'person.ann': [at(8 * DAY_MS, 'home'), at(2 * DAY_MS, 'not_home')] },
    });
    expect(text('.state-strip__foot')).toBe('7 dNow');
    expect(all('.tag-row')).toEqual(['Home, 7 d5d', 'Went out1time']);
  });

  it('shows the picture, and initials when it does not load', () => {
    const { q, text } = mount(<PersonTile entityId="person.ann" />, [
      ann('home', 1000, { entity_picture: '/api/image/ann.jpg' }),
    ]);
    const img = q('.avatar img')!;
    expect(img.getAttribute('src')).toBe('/api/image/ann.jpg');
    fireEvent.error(img);
    expect(text('.avatar')).toBe('AL');
  });

  it('does not put somebody away because their phone is off', () => {
    const { text, q } = mount(<PersonTile entityId="person.ann" />, [ann('unavailable', HOUR_MS)]);
    expect(q('.hero-word')).toBeNull();
    expect(text('.missing-state__line')).toBe('Offline since 19:47');
  });
});

describe('PresenceListTile', () => {
  const ids = ['person.ann', 'person.bo', 'person.gone'];
  const two = [
    entity('person.ann', 'home', { friendly_name: 'Ann' }, 35 * MINUTE_MS),
    entity('person.bo', 'Work', { friendly_name: 'Bo' }, 4 * HOUR_MS),
  ];

  it('counts who is home and gives everybody a row', () => {
    const { text, all } = mount(<PresenceListTile personIds={ids.slice(0, 2)} />, two, { size: T });
    expect(text('.hero-word')).toBe('1 home');
    expect(text('.context-line')).toBe('Ann came home 20:12');
    expect(all('.row__name')).toEqual(['Ann', 'Bo']);
    expect(all('.row__word')).toEqual(['Home', 'Work']);
  });

  it('keeps the row of somebody who is not there any more', () => {
    const { all, text } = mount(<PresenceListTile personIds={ids} />, two);
    expect(all('.row__word')).toEqual(['Home', 'Work', 'Not found']);
    expect(text('.hero-word')).toBe('1 home');
  });

  it('says where in words next to the faces of a short pane too', () => {
    const { all, text } = mount(<PresenceListTile personIds={ids} />, two, { size: S });
    expect(text('.tile__word')).toBe('1 home');
    expect(all('.faces__one .sr-only')).toEqual(['Home', 'Work', 'Not found']);
  });

  it('opens everybody in a window', () => {
    const { q, getByRole } = mount(<PresenceListTile personIds={ids} />, two);
    fireEvent.click(q('.tile')!);
    expect(getByRole('dialog').querySelectorAll('.row')).toHaveLength(3);
  });
});

describe('IrrigationTile', () => {
  const zones = [
    { entityId: 'switch.lawn', label: 'Lawn' },
    { entityId: 'switch.beds', label: 'Beds' },
  ];
  const lawn = (state: string, ageMs = 10 * MINUTE_MS) => entity('switch.lawn', state, {}, ageMs);
  const beds = (state: string, ageMs = DAY_MS) => entity('switch.beds', state, {}, ageMs);
  const timer = entity('timer.water', 'active', {
    finishes_at: new Date(NOW + 12 * MINUTE_MS).toISOString(),
  });

  it('says how much longer, and stops it', () => {
    const { text, getByRole, calls } = mount(
      <IrrigationTile zones={zones} timerEntityId="timer.water" />,
      [lawn('on'), beds('off'), timer],
      { size: S },
    );
    expect(text('.hero-word')).toBe('Running');
    expect(text('.context-line')).toBe('Lawn, 12 min left');
    act(() => fireEvent.click(getByRole('button', { name: 'Stop Lawn' })));
    expect(calls).toHaveBeenCalledWith('switch', 'turn_off', undefined, { entity_id: 'switch.lawn' });
  });

  it('counts the minutes it has run when nobody knows how many are left', () => {
    const { text } = mount(<IrrigationTile zones={zones} />, [lawn('on'), beds('off')], { size: S });
    expect(text('.context-line')).toBe('Lawn, for 10 min');
  });

  it('does not guess whose time it is when two run', () => {
    const { container } = mount(
      <IrrigationTile zones={zones} timerEntityId="timer.water" />,
      [lawn('on'), beds('on', 5 * MINUTE_MS), timer],
      { size: T },
    );
    expect(container.textContent).toContain('2 running');
    expect(container.textContent).not.toContain('left');
  });

  it('gives every zone a switch, and a press on it opens nothing', () => {
    const { getByRole, queryByRole, calls } = mount(<IrrigationTile zones={zones} />, [
      lawn('off'),
      beds('off'),
    ]);
    act(() => fireEvent.click(getByRole('switch', { name: 'Beds' })));
    expect(calls).toHaveBeenCalledWith('switch', 'turn_on', undefined, { entity_id: 'switch.beds' });
    expect(queryByRole('dialog')).toBeNull();
  });

  it('answers in the row that was pressed', async () => {
    const { getByRole, all, store } = mount(<IrrigationTile zones={zones} />, [lawn('off'), beds('off')]);
    store.setServiceHandler(() => Promise.reject({ message: 'Valve is stuck' }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await act(async () => fireEvent.click(getByRole('switch', { name: 'Beds' })));
    expect(all('.zone__failed')).toEqual(['Valve is stuck']);
    expect(getByRole('switch', { name: 'Beds' }).getAttribute('aria-checked')).toBe('false');
  });

  it('waters through a valve, and waits for it to move', async () => {
    const beds = [{ entityId: 'valve.beds', label: 'Beds' }];
    const { calls, store, getByRole, q } = mount(<IrrigationTile zones={beds} />, [
      entity('valve.beds', 'closed'),
    ]);
    fireEvent.click(getByRole('button', { name: 'Start Beds' }));
    expect(calls).toHaveBeenLastCalledWith('valve', 'open_valve', undefined, { entity_id: 'valve.beds' });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    // Closed is not off, and it used to count as open.
    expect(q('.tile.is-confirmed')).toBeNull();
    act(() => store.setEntity('valve.beds', { state: 'opening' }));
    expect(q('.tile.is-confirmed')).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    fireEvent.click(getByRole('button', { name: 'Stop Beds' }));
    expect(calls).toHaveBeenLastCalledWith('valve', 'close_valve', undefined, { entity_id: 'valve.beds' });
    act(() => store.setEntity('valve.beds', { state: 'closed' }));
    expect(q('.tile.is-confirmed')).not.toBeNull();
  });

  it('keeps quiet about the past it has not seen', () => {
    const { text, all, q } = mount(<IrrigationTile zones={zones} />, [lawn('off'), beds('off')], {
      size: XL,
    });
    expect(text('.hero-word')).toBe('All off');
    expect(all('.row__note')).toEqual([]);
    expect(q('.stats')).toBeNull();
    expect(q('.state-strip')).toBeNull();
  });

  it('has no switch for a zone that is offline', () => {
    const { queryByRole, all } = mount(<IrrigationTile zones={zones} />, [lawn('off'), beds('unavailable')]);
    expect(queryByRole('switch', { name: 'Beds' })).toBeNull();
    expect(all('.row__word')).toEqual(['Offline']);
  });
});

describe('TodoListTile', () => {
  const items = [
    { uid: '1', summary: 'Mow lawn', status: 'needs_action' },
    { uid: '2', summary: 'Oil the gate', status: 'completed' },
    { uid: '3', summary: 'Order propane', status: 'needs_action', due: '2026-12-22' },
  ];
  const list = (state: string, attributes = {}) =>
    entity('todo.chores', state, { friendly_name: 'Chores', ...attributes });

  it('has the open ones first and the done ones under them', () => {
    const { text, all } = mount(<TodoListTile entityId="todo.chores" />, [list('2', { items })], { size: T });
    expect(text('.hero')).toBe('2left');
    expect(text('.context-line')).toBe('1 late, 1 of 3 done');
    expect(all('.row__name')).toEqual(['Mow lawn', 'Order propane', 'Oil the gate']);
    expect(all('.row__aside')).toEqual(['2 d late']);
  });

  it('says in a short pane which one is late, and how many there are besides', () => {
    const more = [
      ...items,
      ...['Call the bank', 'Order salt'].map((summary) => ({ summary, status: 'needs_action' })),
    ];
    const at = (all: typeof items) =>
      mount(<TodoListTile entityId="todo.chores" />, [list('4', { items: all })], { size: S }).text(
        '.context-line',
      );
    expect(at(more as typeof items)).toBe('Late: Order propane, +3 more');
    cleanup();
    expect(at(more.slice(0, 2) as typeof items)).toBe('Mow lawn');
  });

  it('does not count a second time what its big number has counted', () => {
    // jsdom has no layout: two rows of 32 in a strip.
    const high = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(64);
    const six = Array.from({ length: 6 }, (_, i) => ({
      uid: `${i}`,
      summary: `Task ${i}`,
      status: 'needs_action',
    }));
    const { all, text, q } = mount(<TodoListTile entityId="todo.chores" />, [list('6', { items: six })], {
      size: [680, 104],
    });
    expect(text('.hero')).toBe('6left');
    expect(all('.row__name')).toEqual(['Task 0', 'Task 1']);
    expect(q('.list-slot__more, .tile__more')).toBeNull();
    high.mockRestore();
  });

  it('leaves the done ones out when asked to', () => {
    const { all } = mount(
      <TodoListTile entityId="todo.chores" showCompleted={false} />,
      [list('2', { items })],
      {
        size: T,
      },
    );
    expect(all('.row__name')).toEqual(['Mow lawn', 'Order propane']);
  });

  it('ticks a task off, and only that', () => {
    const { getByRole, queryByRole, calls } = mount(<TodoListTile entityId="todo.chores" />, [
      list('2', { items }),
    ]);
    const box = getByRole('checkbox', { name: /Mow lawn/ });
    expect(box.getAttribute('aria-checked')).toBe('false');
    act(() => fireEvent.click(box));
    expect(calls).toHaveBeenCalledWith(
      'todo',
      'update_item',
      { item: '1', status: 'completed' },
      { entity_id: 'todo.chores' },
    );
    expect(queryByRole('dialog')).toBeNull();
  });

  it('keeps a task ticked when the next one is ticked before the list has answered', async () => {
    const items = ['a', 'b', 'c'].map((uid) => ({ uid, summary: `Task ${uid}`, status: 'needs_action' }));
    const { container } = mount(<TodoListTile entityId="todo.x" />, [entity('todo.x', '3', { items })], {
      size: [336, 328],
    });
    const boxes = [...container.querySelectorAll('[role=checkbox]')];
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    const asked = [...container.querySelectorAll('.task')].map((t) => t.classList.contains('is-asked'));
    expect(asked).toEqual([true, true, false]);
  });

  it("shows the count of a list that keeps its items to itself (Home Assistant's own do)", () => {
    const { text, q } = mount(<TodoListTile entityId="todo.chores" />, [list('4')]);
    expect(text('.hero')).toBe('4left');
    expect(q('.list-slot')).toBeNull();
  });

  it('is done when everything is, and empty when there was nothing', () => {
    const done = items.map((i) => ({ ...i, status: 'completed' }));
    expect(
      mount(<TodoListTile entityId="todo.chores" />, [list('0', { items: done })]).text('.hero-word'),
    ).toBe('All done');
    cleanup();
    expect(
      mount(<TodoListTile entityId="todo.chores" />, [list('0', { items: [] })]).text('.missing-state__line'),
    ).toBe('Nothing to do');
  });
});

describe('NotificationFeedTile', () => {
  const iso = (ms: number) => new Date(NOW - ms).toISOString();
  const log = (items: unknown[]) =>
    entity('sensor.log', String(items.length), { friendly_name: 'Log', items });
  const items = [
    { time: iso(27 * HOUR_MS), level: 'info', text: 'Dryer finished' },
    { time: iso(12 * MINUTE_MS), level: 'info', text: 'Garage door opened' },
    { time: iso(2 * HOUR_MS), level: 'alarm', text: 'Basement water leak' },
  ];

  it('leads with the most serious of the last day, and has the rest newest first', () => {
    const { text, all, q } = mount(<NotificationFeedTile entityId="sensor.log" />, [log(items)], { size: L });
    expect(text('.headline')).toBe('Basement water leak');
    expect(text('.context-line')).toBe('2 h ago');
    expect(all('.feed__text')).toEqual(['Garage door opened', 'Dryer finished']);
    expect(all('.feed__day')).toEqual(['Yesterday']);
    // It says so itself, with its mark.
    expect(text('.tile__word')).toBe('');
    // A log is not an alarm: it does not know whether the leak is still there.
    expect(q('.tile')!.className).toContain('tile--idle');
  });

  it('counts a second alarm, the newer one big, and is a log again after a day', () => {
    const more = [...items, { time: iso(3 * HOUR_MS), level: 'alarm', text: 'Smoke' }];
    const two = mount(<NotificationFeedTile entityId="sensor.log" />, [log(more)]);
    expect(two.text('.headline')).toBe('Basement water leak');
    expect(two.text('.tile__word')).toBe('2 alarms');
    cleanup();
    const old = [items[1], { ...items[2], time: iso(25 * HOUR_MS) }];
    expect(mount(<NotificationFeedTile entityId="sensor.log" />, [log(old)]).text('.headline')).toBe(
      'Garage door opened',
    );
  });

  it('does not count an alarm next to itself', () => {
    const { text, q } = mount(<NotificationFeedTile entityId="sensor.log" />, [log(items.slice(2))]);
    expect(text('.headline')).toBe('Basement water leak');
    expect(q('.headline__glyph [aria-label="Alarm"]')).not.toBeNull();
    expect(text('.tile__word')).toBe('');
  });

  it('says a headline whole where one step smaller does it', () => {
    const at = (text: string, size: [number, number]) => {
      const now = [{ time: iso(10_000), level: 'alarm', text }];
      const { q, text: said } = mount(<NotificationFeedTile entityId="sensor.log" />, [log(now)], { size });
      const headline = q('.headline') as HTMLElement;
      const found = [headline.classList.contains('is-long'), /\d+/.exec(headline.style.fontSize)?.[0]];
      // In the first minute it is a word, and a line begins with a capital.
      expect(said('.context-line')).toBe('Now');
      cleanup();
      return found;
    };
    expect(at('Basement water leak detected', [336, 216])).toEqual([false, '20']);
    expect(at('Basement water leak detected', [175, 216])).toEqual([true, '16']);
    // This one is cut at any size, so it stays the bigger of the two.
    expect(at('Backup failed: the backup of last night could not be stored', [175, 216])).toEqual([
      true,
      '20',
    ]);
  });

  it('keeps to the most it was asked for', () => {
    const { all } = mount(<NotificationFeedTile entityId="sensor.log" max={2} />, [log(items)], { size: L });
    expect(all('.feed__text')).toEqual(['Garage door opened']);
    // The leak is third, and it is not what a limit of two leaves out.
    expect(all('.headline')).toEqual(['Basement water leak']);
  });

  it('copes with entries that make no sense', () => {
    const odd = [{ time: 'soon', level: 'info', text: 'When?' }, null, { level: 'info' }];
    const { text, all } = mount(<NotificationFeedTile entityId="sensor.log" />, [log(odd)]);
    expect(text('.headline')).toBe('When?');
    expect(all('.feed__text')).toEqual([]);
    cleanup();
    expect(
      mount(<NotificationFeedTile entityId="sensor.log" />, [log([])]).text('.missing-state__line'),
    ).toBe('Nothing has happened');
  });
});

describe('AreaListTile', () => {
  const room = (name: string, warnBelow?: number) => ({
    label: name,
    cells: [
      {
        type: 'value' as const,
        entityId: `sensor.${name}_temp`,
        precision: 0,
        thresholds: warnBelow ? { warn: { lt: warnBelow } } : undefined,
      },
      { type: 'binary' as const, entityId: `binary_sensor.${name}_occupancy` },
      { type: 'toggle' as const, entityId: `light.${name}` },
    ],
  });
  const states = (name: string, temp: string, there: string, light: string) => [
    entity(`sensor.${name}_temp`, temp, { unit_of_measurement: '°F', device_class: 'temperature' }),
    entity(`binary_sensor.${name}_occupancy`, there, { device_class: 'occupancy' }),
    entity(`light.${name}`, light),
  ];
  const house = [...states('den', '72.4', 'on', 'on'), ...states('loft', '65.6', 'off', 'off')];

  it('says what is on, and what the rooms have between them', () => {
    const { text, all } = mount(<AreaListTile label="Rooms" rows={[room('den'), room('loft')]} />, house, {
      size: T,
    });
    expect(text('.hero-word')).toBe('1 light on');
    expect(text('.context-line')).toBe('66 to 72 °F, 1 occupied');
    expect(all('.area__name')).toEqual(['den', 'loft']);
    expect(all('.figure')).toEqual(['72°F', '66°F']);
    expect(all('.area__head')).toEqual(['Temp', 'Presence', 'Light']);
  });

  it('marks what is past its limit and lights the pane, not the number', () => {
    const { q, container } = mount(
      <AreaListTile label="Rooms" rows={[room('den'), room('loft', 68)]} />,
      house,
    );
    expect(q('.tile')!.className).toContain('tile--warn');
    expect(container.querySelectorAll('.figure [aria-label="Warning"]')).toHaveLength(1);
  });

  it('keeps kinds under each other when a room has fewer', () => {
    const rows = [room('den'), { label: 'shed', cells: [room('shed').cells[2]] }];
    const { container } = mount(<AreaListTile label="Rooms" rows={rows} />, [
      ...house,
      entity('light.shed', 'on'),
    ]);
    const [, shed] = [...container.querySelectorAll('.list-slot .area__row')];
    // Name, no temperature, nobody to see, the light.
    expect([...shed.children].map((c) => c.childElementCount > 0)).toEqual([false, false, false, true]);
  });

  it('switches a light and opens nothing', () => {
    const { getByRole, queryByRole, calls } = mount(
      <AreaListTile label="Rooms" rows={[room('den'), room('loft')]} />,
      house,
    );
    act(() => fireEvent.click(getByRole('switch', { name: 'loft, light' })));
    expect(calls).toHaveBeenCalledWith('light', 'turn_on', undefined, { entity_id: 'light.loft' });
    expect(queryByRole('dialog')).toBeNull();
  });

  it('has a switch only for what can be switched', () => {
    const rows = [
      {
        label: 'Hall',
        cells: [
          { type: 'toggle' as const, entityId: 'binary_sensor.hall' },
          { type: 'toggle' as const, entityId: 'light.hall' },
        ],
      },
    ];
    const { container } = mount(
      <AreaListTile label="Rooms" rows={rows} />,
      [entity('binary_sensor.hall', 'on'), entity('light.hall', 'on')],
      { size: [680, 216] },
    );
    expect(container.querySelectorAll('[role=switch]')).toHaveLength(1);
  });

  it('shows the reading that matters on a phone', () => {
    const rows = [room('den'), room('loft', 68)];
    const { container } = mount(<AreaListTile label="Rooms" rows={rows} />, house, { size: [175, 104] });
    expect(container.querySelectorAll('.room')).toHaveLength(2);
    expect(container.querySelector('[role="switch"]')).toBeNull();
  });
});

describe('MultiMetricTile', () => {
  const temp = (id: string, state: string) =>
    entity(`sensor.${id}`, state, { unit_of_measurement: '°F', device_class: 'temperature' });
  const metrics = [
    { entityId: 'sensor.supply', label: 'Supply', precision: 1, thresholds: { warn: { gt: 160 } } },
    { entityId: 'sensor.return', label: 'Return', precision: 1 },
    { entityId: 'sensor.gone', label: 'Gone' },
  ];
  const boiler = [temp('supply', '162.4'), temp('return', '148.7')];

  it('is a table with the one past its limit marked', () => {
    const { all, q } = mount(<MultiMetricTile label="Boiler" metrics={metrics} />, boiler);
    expect(all('.metric__label')).toEqual(['Supply', 'Return', 'Gone']);
    expect(all('.metric__num')).toEqual(['162.4', '148.7']);
    expect(all('.metric__word')).toEqual(['Not found']);
    expect(q('.tile')!.className).toContain('tile--warn');
    expect(q('.metric [aria-label="Warning"]')).not.toBeNull();
  });

  it('lets the owner say how the pane is', () => {
    const { q, text } = mount(
      <MultiMetricTile label="Boiler" metrics={metrics} status="idle" pill="Firing" />,
      boiler,
    );
    expect(q('.tile')!.className).toContain('tile--idle');
    expect(text('.tile__word')).toBe('Firing');
  });

  it('gives a high and a low only for a day it knows', () => {
    const hour = { 'sensor.supply': [at(HOUR_MS, '150'), at(0, '162.4')] };
    expect(
      mount(<MultiMetricTile label="Boiler" metrics={metrics} />, boiler, { history: hour }).all(
        '.metric__range',
      ),
    ).toEqual([]);
    cleanup();
    const day = {
      'sensor.supply': Array.from({ length: 26 }, (_, i) => at((26 - i) * HOUR_MS, String(150 + (i % 5)))),
    };
    expect(
      mount(<MultiMetricTile label="Boiler" metrics={metrics} />, boiler, { history: day }).all(
        '.metric__range',
      )[0],
    ).toMatch(/^H \d+\.\d L 150\.0$/);
  });

  it('writes a number shorter before it cuts a label', () => {
    const energy = [entity('sensor.total', '12345678.9', { unit_of_measurement: 'kWh' })];
    const { all } = mount(
      <MultiMetricTile
        label="Energy"
        metrics={[1, 2, 3, 4].map(() => ({ entityId: 'sensor.total', label: 'Total' }))}
      />,
      energy,
      { size: PHONE },
    );
    expect(all('.metric__num')[0]).toBe('12.3M');
  });

  it('never has more beside each other than asked for', () => {
    const across = (columns?: number) =>
      mount(<MultiMetricTile label="Boiler" metrics={metrics.slice(0, 2)} columns={columns} />, boiler, {
        size: [680, 104],
      }).q('.metrics--cells');
    expect(across()).not.toBeNull();
    cleanup();
    expect(across(1)).toBeNull();
  });
});

describe('the empty lists', () => {
  it.each([
    [<PresenceListTile key="a" personIds={[]} />, 'Nobody in this list yet'],
    [<IrrigationTile key="b" zones={[]} />, 'No zones yet'],
    [<AreaListTile key="c" label="Rooms" rows={[]} />, 'No rooms yet'],
    [<MultiMetricTile key="d" label="Metrics" metrics={[]} />, 'Nothing to measure yet'],
  ])('say so', (tile, line) => {
    expect(mount(tile, [], { size: M }).text('.missing-state__line')).toBe(line);
  });
});
