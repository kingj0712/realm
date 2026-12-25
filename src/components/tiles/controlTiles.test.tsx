import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { subscribeToasts, type ToastRequest } from '../toasts';
import { ButtonTile } from './ButtonTile';
import { ServerStatsTile } from './ServerStatsTile';
import { SliderTile } from './SliderTile';
import { StatusListTile } from './StatusListTile';
import { ToggleTile } from './ToggleTile';

// The panes built from the controls, rows and meters, against a real store: what
// they send, what they say while they wait, and what they leave out when they do
// not know. How they look is in tests/panes.spec.ts and tests/controls.spec.ts.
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

type Size = [w: number, h: number];
const S: Size = [336, 104];
const M: Size = [336, 216];
const T: Size = [336, 328];
const L: Size = [680, 216];
const PHONE: Size = [175, 104];

interface Options {
  history?: Record<string, RawPoint[]>;
  size?: Size;
}

function mount(ui: ReactElement, entities: HassEntity[], { history = {}, size = M }: Options = {}) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const calls: Array<[string, unknown]> = [];
  store.setServiceHandler((domain, service, data) => void calls.push([`${domain}.${service}`, data]));
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = <E extends Element = HTMLElement>(selector: string) => container.querySelector<E>(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  const all = (selector: string) =>
    [...container.querySelectorAll(selector)].map((n) => (n.textContent ?? '').replace(/\s+/g, ' '));
  const set = (id: string, change: Partial<HassEntity>) => act(() => store.setEntity(id, change));
  return { q, text, all, container, store, calls, set, view: within(container) };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const modal = () => within(document.querySelector<HTMLElement>('.confirm-modal')!);

// On for an hour, twice.
const twice: RawPoint[] = [
  { t: NOW - 2 * DAY_MS, s: 'off' },
  { t: NOW - 9 * HOUR_MS, s: 'on' },
  { t: NOW - 8 * HOUR_MS, s: 'off' },
  { t: NOW - HOUR_MS, s: 'on' },
];
const oneHour: RawPoint[] = [{ t: NOW - HOUR_MS, s: 'on' }];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('ToggleTile', () => {
  const lamp = entity('light.hall', 'on', { friendly_name: 'Hall', brightness: 220 }, HOUR_MS);

  it('switches with the lamp and opens the details with the rest of the pane', () => {
    const { q, calls, view } = mount(<ToggleTile entityId="light.hall" />, [lamp]);
    const button = view.getByRole('button', { name: 'Hall' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(calls).toEqual([['light.turn_off', undefined]]);
    expect(document.querySelector('.tile-modal')).toBeNull();
    fireEvent.click(q('.tile')!);
    expect(document.querySelector('.tile-modal')).not.toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('keeps the reported state beside the request until the light reports', async () => {
    const { text, q, set } = mount(<ToggleTile entityId="light.hall" />, [lamp]);
    fireEvent.click(q('.lamp')!);
    expect(text('.hero-word')).toBe('On');
    expect(text('.context-line')).toBe('Turning off');
    await wait(1000);
    expect(text('.tile__tag')).toBe('Pending');
    expect(q('.lamp--on.is-pending')).not.toBeNull();
    set('light.hall', { state: 'off' });
    expect(text('.hero-word')).toBe('Off');
    expect(q('.tile.is-confirmed')).not.toBeNull();
    expect(q('.tile__tag')).toBeNull();
    await wait(600);
    expect(q('.tile.is-confirmed')).toBeNull();
  });

  it('takes a second press while the first is out as changing your mind', () => {
    const { q, calls } = mount(<ToggleTile entityId="light.hall" />, [lamp]);
    fireEvent.click(q('.lamp')!);
    fireEvent.click(q('.lamp')!);
    expect(calls.map(([call]) => call)).toEqual(['light.turn_off', 'light.turn_on']);
  });

  it('says since when, how bright, and how often in the last day', () => {
    const { text, all } = mount(<ToggleTile entityId="light.hall" />, [lamp], {
      history: { 'light.hall': twice },
    });
    expect(text('.context-line')).toBe('Since 19:47, at 86%');
    expect(all('.tag-row')).toEqual(['On, 24 h2times', 'On time2h']);
  });

  it('drops the strip beside the hero before it cuts the line under it', () => {
    const at = (w: number) =>
      mount(<ToggleTile entityId="light.hall" />, [lamp], {
        history: { 'light.hall': twice },
        size: [w, 104],
      }).q('.state-strip');
    expect(at(336)).not.toBeNull();
    cleanup();
    expect(at(264)).toBeNull();
  });

  it('counts nothing and draws no strip from an hour of history', () => {
    for (const size of [S, M, T, L]) {
      const { q, text } = mount(<ToggleTile entityId="light.hall" />, [lamp], {
        history: { 'light.hall': oneHour },
        size,
      });
      expect(text('.hero-word')).toBe('On');
      expect(q('.stats, .state-strip, .state-days')).toBeNull();
      cleanup();
    }
  });

  it('cannot be switched, and does not say Off, while the switch is offline', () => {
    const { q, text } = mount(<ToggleTile entityId="switch.pump" label="Pump" />, [
      entity('switch.pump', 'unavailable'),
    ]);
    expect(q('.lamp')).toBeNull();
    expect(q('.hero-word')).toBeNull();
    expect(text('.missing-state__line')).toContain('Offline');
  });
});

describe('ButtonTile', () => {
  const door = (state: string) =>
    entity('cover.garage', state, { friendly_name: 'Garage', device_class: 'garage' }, 9 * MINUTE_MS);

  it('says the state in the hero and the verb on the button', async () => {
    const { text, calls, view } = mount(<ButtonTile entityId="cover.garage" />, [door('closed')], {
      size: S,
    });
    expect(text('.hero-word')).toBe('Closed');
    expect(text('.tile__word')).toBe('');
    fireEvent.click(view.getByRole('button', { name: 'Open Garage' }));
    // A garage asks, without having been told to.
    expect(calls).toEqual([]);
    await wait(400);
    fireEvent.click(modal().getByRole('button', { name: 'Open' }));
    expect(calls).toEqual([['cover.open_cover', undefined]]);
    expect(text('.context-line')).toBe('Opening');
    // From now on until it is over the button is the one that stops it, and asks nothing.
    fireEvent.click(view.getByRole('button', { name: 'Stop Garage' }));
    expect(calls[1]).toEqual(['cover.stop_cover', undefined]);
  });

  it('opens a blind at once, and a garage when the owner says so', () => {
    const blind = entity('cover.blind', 'closed', { friendly_name: 'Blind', device_class: 'blind' });
    const one = mount(<ButtonTile entityId="cover.blind" />, [blind]);
    fireEvent.click(one.view.getByRole('button', { name: 'Open Blind' }));
    expect(one.calls).toHaveLength(1);
    cleanup();
    const two = mount(<ButtonTile entityId="cover.garage" ask="never" />, [door('closed')]);
    fireEvent.click(two.view.getByRole('button', { name: 'Open Garage' }));
    expect(two.calls).toHaveLength(1);
  });

  it('keeps a saved states map: its words, its status, its button', () => {
    const states = {
      open: { pill: 'WIDE OPEN', status: 'warn' as const, buttonText: 'SHUT IT' },
      closed: { pill: 'CLOSED', status: 'ok' as const, buttonText: 'OPEN' },
    };
    const open = mount(<ButtonTile entityId="cover.garage" states={states} buttonText="OPERATE" />, [
      door('open'),
    ]);
    expect(open.text('.hero-word')).toBe('WIDE OPEN');
    expect(open.text('.btn')).toBe('SHUT IT');
    expect(open.q('.tile--warn .annunciator--warn')).not.toBeNull();
    cleanup();
    const shut = mount(<ButtonTile entityId="cover.garage" states={states} />, [door('closed')]);
    // The usual word in capitals is written the usual way. CSS sets the capitals.
    expect(shut.text('.hero-word')).toBe('Closed');
  });

  it('asks first when it is told to, and sends nothing on Cancel', async () => {
    const { calls, view } = mount(<ButtonTile entityId="cover.garage" confirmBeforeAction />, [
      door('closed'),
    ]);
    const press = () => fireEvent.click(view.getByRole('button', { name: 'Open Garage' }));
    press();
    expect(document.querySelector('.confirm-modal__msg')?.textContent).toBe('Open Garage?');
    fireEvent.click(modal().getByRole('button', { name: 'Cancel' }));
    expect(calls).toEqual([]);
    press();
    // The second half of a double click is no answer.
    fireEvent.click(modal().getByRole('button', { name: 'Open' }));
    expect(calls).toEqual([]);
    await wait(300);
    fireEvent.click(modal().getByRole('button', { name: 'Open' }));
    expect(calls).toEqual([['cover.open_cover', undefined]]);
  });

  it('stops a moving door without asking', () => {
    const { calls, view } = mount(<ButtonTile entityId="cover.garage" confirmBeforeAction />, [
      door('opening'),
    ]);
    fireEvent.click(view.getByRole('button', { name: 'Stop Garage' }));
    expect(calls).toEqual([['cover.stop_cover', undefined]]);
  });

  it('marks the button that was pressed, not the one beside it', async () => {
    // One that cannot stop. Otherwise Stop takes their place.
    const blinds = entity('cover.blinds', 'open', {
      friendly_name: 'Blinds',
      current_position: 60,
      supported_features: 7,
    });
    const { view } = mount(<ButtonTile entityId="cover.blinds" />, [blinds]);
    fireEvent.click(view.getByRole('button', { name: 'Close Blinds' }));
    await wait(1000);
    expect(view.getByRole('button', { name: 'Close Blinds' }).className).toContain('is-pending');
    expect(view.getByRole('button', { name: 'Open Blinds' }).className).not.toContain('is-pending');
  });

  it('asks for the code of a lock that wants one, and offers no Retry with a wrong one', async () => {
    const front = entity('lock.front', 'locked', { friendly_name: 'Front', code_format: '^\\d{4}$' });
    const toasts: ToastRequest[] = [];
    const off = subscribeToasts((t) => toasts.push(t));
    const { calls, view, store } = mount(<ButtonTile entityId="lock.front" />, [front]);
    store.setServiceHandler((_domain, service, data) => {
      calls.push([service, data]);
      return Promise.reject({ message: 'Wrong code' });
    });
    fireEvent.click(view.getByRole('button', { name: 'Unlock Front' }));
    const field = document.querySelector<HTMLInputElement>('.confirm-modal__code input')!;
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '0000' } });
    await wait(300);
    fireEvent.submit(field.form!);
    await wait(0);
    expect(calls).toEqual([['unlock', { code: '0000' }]]);
    expect(toasts).toHaveLength(1);
    expect(toasts[0].action).toBeUndefined();
    off();
  });

  it('has no button for something nobody can operate', () => {
    const sensor = entity('binary_sensor.door', 'on', { friendly_name: 'Door', device_class: 'door' });
    const { container, q, text } = mount(<ButtonTile entityId="binary_sensor.door" />, [sensor]);
    expect(text('.hero-word')).toBe('Open');
    expect(container.querySelectorAll('button')).toHaveLength(0);
    // Without a control inside, the pane itself is what opens the details.
    expect(q('.tile')?.getAttribute('role')).toBe('button');
  });

  it('gives the button the line under the word where there is no room beside it', () => {
    const { q, text } = mount(<ButtonTile entityId="cover.garage" />, [door('closed')], { size: PHONE });
    expect(q('.annunciator')).not.toBeNull();
    // Never a square without a word on it.
    expect(q('.lamp')).toBeNull();
    expect(text('.has-under .btn')).toBe('Open');
    expect(q('.context-line')).toBeNull();
  });

  it('shows a button nobody has pressed yet as ready, not as broken', async () => {
    const bell = entity('button.bell', 'unknown', { friendly_name: 'Bell' });
    const { q, text } = mount(<ButtonTile entityId="button.bell" />, [bell]);
    expect(text('.hero-word')).toBe('Ready');
    expect(text('.context-line')).toBe('Not pressed yet');
    fireEvent.click(q('.btn')!);
    await wait(0);
    expect(text('.tile__tag')).toBe('Sent');
    cleanup();
    const later = mount(<ButtonTile entityId="button.bell" />, [
      entity('button.bell', new Date(NOW - 2 * HOUR_MS).toISOString()),
    ]);
    expect(later.text('.context-line')).toBe('Last pressed 18:47');
  });
});

describe('SliderTile', () => {
  const dimmer = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('light.den', state, { friendly_name: 'Den', ...attributes }, HOUR_MS);

  it('prints the level, or the word when the light is off', () => {
    const on = mount(<SliderTile entityId="light.den" />, [dimmer('on', { brightness: 128 })]);
    expect(on.text('.hero')).toBe('50%');
    cleanup();
    const off = mount(<SliderTile entityId="light.den" />, [dimmer('off')]);
    expect(off.q('.hero')).toBeNull();
    expect(off.text('.hero-word')).toBe('Off');
    expect(off.q('.slider__fill')).toBeNull();
  });

  it('sends the level, or off at zero, and shows it as asked for', () => {
    const { view, text, q, calls, set } = mount(<SliderTile entityId="light.den" />, [
      dimmer('on', { brightness: 128 }),
    ]);
    const cap = view.getByRole('slider', { name: 'Den brightness' });
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyUp(cap, { key: 'ArrowRight' });
    expect(calls).toEqual([['light.turn_on', { brightness_pct: 55 }]]);
    expect(text('.hero')).toBe('55%');
    expect(q('.hero.is-requested')).not.toBeNull();
    set('light.den', { attributes: { brightness: 140 } });
    expect(q('.hero.is-requested')).toBeNull();
    fireEvent.keyDown(cap, { key: 'Home' });
    fireEvent.keyUp(cap, { key: 'Home' });
    expect(calls[1]).toEqual(['light.turn_off', undefined]);
  });

  it('has a lamp to turn it on again at the level it had', () => {
    const { q, calls } = mount(<SliderTile entityId="light.den" />, [dimmer('off')], { size: S });
    fireEvent.click(q('.lamp')!);
    expect(calls).toEqual([['light.turn_on', undefined]]);
  });

  it('has no slider for a bulb that cannot dim, and none for one that is offline', () => {
    const plain = mount(<SliderTile entityId="light.den" />, [
      dimmer('on', { supported_color_modes: ['onoff'] }),
    ]);
    expect(plain.q('.slider')).toBeNull();
    expect(plain.text('.hero-word')).toBe('On');
    cleanup();
    expect(mount(<SliderTile entityId="light.den" />, [dimmer('unavailable')]).q('.slider')).toBeNull();
  });

  it('adds a row of levels in a tall pane', () => {
    const at = (size: Size) =>
      mount(<SliderTile entityId="light.den" />, [dimmer('on', { brightness: 128 })], { size }).q(
        '.segmented',
      );
    expect(at(M)).toBeNull();
    cleanup();
    expect(at(T)).not.toBeNull();
  });
});

describe('StatusListTile', () => {
  const door = (name: string, state: string, ageMs: number) =>
    entity(`binary_sensor.${name}`, state, { device_class: 'door' }, ageMs);
  const row = (name: string, extra: object = {}) => ({
    entityId: `binary_sensor.${name}`,
    label: name,
    activeStatus: 'warn' as const,
    ...extra,
  });
  const three = [row('Front'), row('Back'), row('Patio')];

  it('counts what is open and marks the door that was forgotten', () => {
    const { text, all, q } = mount(<StatusListTile label="Doors" entries={three} />, [
      door('Front', 'on', 4 * MINUTE_MS),
      door('Back', 'off', 3 * HOUR_MS),
      door('Patio', 'on', 35 * MINUTE_MS),
    ]);
    expect(text('.hero-word')).toBe('2 open');
    expect(all('.row__name')).toEqual(['Front', 'Back', 'Patio']);
    expect(all('.row__aside')).toEqual(['4 min', '3 h', '35 min']);
    expect(all('.row__word')).toEqual(['Open', 'Closed', 'Open']);
    const marks = [...document.querySelectorAll('.row')].map(
      (r) => r.querySelector('.status-glyph--warn') != null,
    );
    expect(marks).toEqual([false, false, true]);
    expect(q('.tile--warn')).not.toBeNull();
  });

  it('stays calm about a door that was only just opened', () => {
    const { q } = mount(<StatusListTile label="Doors" entries={three} />, [
      door('Front', 'on', 4 * MINUTE_MS),
      door('Back', 'off', HOUR_MS),
      door('Patio', 'off', HOUR_MS),
    ]);
    expect(q('.tile--warn')).toBeNull();
    expect(q('.annunciator--active')).not.toBeNull();
  });

  it('raises the alarm for a jammed lock, and never says all locked', () => {
    const locks = (front: string) =>
      mount(
        <StatusListTile
          label="Locks"
          entries={[
            { entityId: 'lock.front', label: 'Front' },
            { entityId: 'lock.back', label: 'Back' },
          ]}
        />,
        [entity('lock.front', front, {}, HOUR_MS), entity('lock.back', 'locked', {}, HOUR_MS)],
      );
    const jammed = locks('jammed');
    expect(jammed.text('.hero-word')).toBe('1 jammed');
    expect(jammed.q('.tile--alarm')).not.toBeNull();
    expect(jammed.all('.row__word')).toEqual(['Jammed', 'Locked']);
    cleanup();
    for (const [state, word] of [
      ['locked', 'All locked'],
      ['locking', '1 unlocked'],
      ['open', '1 unlocked'],
    ]) {
      expect(locks(state).text('.hero-word')).toBe(word);
      cleanup();
    }
  });

  it('does not wait with a leak', () => {
    const leak = entity('binary_sensor.leak', 'on', { device_class: 'moisture' }, MINUTE_MS);
    const { q } = mount(
      <StatusListTile label="Water" entries={[row('leak', { activeStatus: 'alarm' }), row('Back')]} />,
      [leak, door('Back', 'off', HOUR_MS)],
    );
    expect(q('.tile--alarm .annunciator--alarm')).not.toBeNull();
    expect(q('.row .status-glyph--alarm')).not.toBeNull();
  });

  it('names them where it has no room for rows', () => {
    const { text, q } = mount(
      <StatusListTile label="Doors" entries={three} />,
      [door('Front', 'on', 4 * MINUTE_MS), door('Back', 'off', HOUR_MS)],
      { size: S },
    );
    expect(q('.row')).toBeNull();
    expect(text('.context-line')).toBe('Front 4 min, Patio not found');
  });

  it('says all closed only when it knows about all of them', () => {
    const { text, q } = mount(<StatusListTile label="Doors" entries={three} />, [
      door('Front', 'off', HOUR_MS),
      door('Back', 'off', HOUR_MS),
      door('Patio', 'unavailable', HOUR_MS),
    ]);
    expect(text('.hero-word')).toBe('2 closed');
    expect(q('.row .status-glyph--offline')).not.toBeNull();
  });

  it('picks the words by the state of the entity, also when off is the active one', () => {
    const entries = [
      row('Front', { activeWhen: 'off', stateLabels: { on: 'ARMED', off: 'DISARMED' } }),
      row('Back', { activeWhen: 'off', stateLabels: { on: 'ARMED', off: 'DISARMED' } }),
    ];
    const { all, text } = mount(<StatusListTile label="Alarm" entries={entries} />, [
      door('Front', 'off', HOUR_MS),
      door('Back', 'on', HOUR_MS),
    ]);
    expect(all('.row__word')).toEqual(['DISARMED', 'ARMED']);
    expect(text('.row.is-active .row__name')).toBe('Front');
  });

  it('puts the count in the header when every row needs the height', () => {
    const many = Array.from({ length: 7 }, (_, i) => row(`d${i}`));
    const { text, q, all } = mount(
      <StatusListTile label="Doors" entries={many} />,
      many.map((_, i) => door(`d${i}`, i === 0 ? 'on' : 'off', HOUR_MS)),
    );
    expect(q('.hero-word')).toBeNull();
    expect(text('.tile__word')).toBe('1 open');
    expect(all('.row')).toHaveLength(7);
  });

  it('draws the day of each door in a wide pane, and no strip when it does not know it', () => {
    const doors = [door('Front', 'off', 8 * HOUR_MS), door('Back', 'off', HOUR_MS)];
    const entries = [row('Front'), row('Back')];
    const known = mount(<StatusListTile label="Doors" entries={entries} />, doors, {
      size: L,
      history: {
        'binary_sensor.Front': twice.slice(0, 3),
        'binary_sensor.Back': [{ t: NOW - 2 * DAY_MS, s: 'off' }],
      },
    });
    expect(known.container.querySelectorAll('.row .state-strip')).toHaveLength(2);
    expect(known.text('.stats')).toBe('Open, 24 h1time');
    cleanup();
    const thin = mount(<StatusListTile label="Doors" entries={entries} />, doors, { size: L });
    expect(thin.q('.state-strip, .stats')).toBeNull();
  });

  it('says so when there is nothing in it', () => {
    expect(mount(<StatusListTile label="Doors" entries={[]} />, []).text('.missing-state__line')).toBe(
      'Nothing in this list yet',
    );
  });
});

describe('ServerStatsTile', () => {
  const pct = (id: string, state: string) => entity(id, state, { unit_of_measurement: '%' });
  const ids = { cpuEntityId: 'sensor.cpu', memoryEntityId: 'sensor.mem', diskEntityId: 'sensor.disk' };
  const host = (cpu: string, mem: string, disk: string) => [
    pct('sensor.cpu', cpu),
    pct('sensor.mem', mem),
    pct('sensor.disk', disk),
  ];
  const hourly = (value: (h: number) => number): RawPoint[] =>
    Array.from({ length: 30 }, (_, i) => ({ t: NOW - (30 - i) * HOUR_MS, s: String(value(30 - i)) }));

  it('prints the three figures with one precision, each over its bar', () => {
    const { all, view, q } = mount(<ServerStatsTile {...ids} />, host('23.4', '58.7', '34.2'), { size: S });
    expect(all('.host-stats__num .hero__num')).toEqual(['23', '59', '34']);
    expect(view.getByRole('meter', { name: 'CPU' }).getAttribute('aria-valuetext')).toBe('23%');
    expect(q('.tile--warn')).toBeNull();
  });

  it('lights the bar and the pane when a disk runs full, and is never an alarm', () => {
    const { q, container } = mount(<ServerStatsTile {...ids} />, host('99', '40', '92'));
    expect(q('.tile--warn')).not.toBeNull();
    expect(q('.tile--alarm')).toBeNull();
    expect(container.querySelectorAll('.meter__fill--warn')).toHaveLength(2);
    // The number keeps its own color.
    expect(q('.hero__num')!.className).toBe('hero__num');
  });

  it('leaves out a slot nobody filled in, and keeps one whose sensor died', () => {
    const two = mount(<ServerStatsTile {...ids} diskEntityId="" />, host('23', '58', '34'));
    expect(two.all('.host-stats__name')).toEqual(['CPU', 'RAM']);
    cleanup();
    const dead = mount(<ServerStatsTile {...ids} />, host('23', '58', 'unavailable'));
    expect(dead.all('.hero__num')).toEqual(['23', '58', '--']);
    expect(dead.view.queryByRole('meter', { name: 'Disk' })).toBeNull();
    cleanup();
    const gone = mount(<ServerStatsTile {...ids} />, []);
    expect(gone.q('.host-stats')).toBeNull();
    expect(gone.text('.missing-state__line')).toContain('sensor.cpu');
  });

  it('gives the highs of the day in a tall pane, and nothing from an hour', () => {
    const history = {
      'sensor.cpu': hourly((h) => (h === 5 ? 71 : 20)),
      'sensor.mem': hourly(() => 58),
      'sensor.disk': hourly((h) => 34.2 - h / 100),
    };
    const known = mount(<ServerStatsTile {...ids} />, host('23.4', '58.7', '34.2'), { size: T, history });
    expect(known.all('.stat-cell')).toEqual(['CPU high71%', 'RAM high59%', 'Disk change+0.2%']);
    expect(known.q('.host-trend')).not.toBeNull();
    cleanup();
    const thin = mount(<ServerStatsTile {...ids} />, host('23.4', '58.7', '34.2'), { size: T });
    expect(thin.q('.stats, .host-trend')).toBeNull();
  });
});
