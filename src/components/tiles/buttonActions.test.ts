import { describe, expect, it } from 'vitest';
import type { HassEntity } from '../../types';
import { buttonActions, isPressOnly, mainOf, type ButtonInput } from './buttonActions';

const entity = (id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id: id,
  state,
  attributes,
  last_changed: '',
  last_updated: '',
  context: { id: 'c', user_id: null, parent_id: null },
});
const act = (id: string, state: string, more: Partial<ButtonInput> & { attributes?: object } = {}) =>
  buttonActions({ entity: entity(id, state, { ...more.attributes }), ...more }).map(
    ({ label, spec }) => `${label}: ${spec.domain}.${spec.service}`,
  );

describe('buttonActions', () => {
  it('names what the press will do, from the state', () => {
    expect(act('cover.garage', 'closed')).toEqual(['Open: cover.open_cover']);
    expect(act('cover.garage', 'open')).toEqual(['Close: cover.close_cover']);
    expect(act('lock.front', 'locked')).toEqual(['Unlock: lock.unlock']);
    expect(act('lock.front', 'jammed')).toEqual(['Lock: lock.lock']);
    expect(act('light.hall', 'off')).toEqual(['Turn on: light.turn_on']);
    expect(act('script.bedtime', 'off')).toEqual(['Run: script.turn_on']);
    expect(act('input_button.bell', 'unknown')).toEqual(['Run: input_button.press']);
    // A button has nothing but its name to say what it does.
    expect(act('button.car_remote_start', 'unknown')).toEqual(['Start: button.press']);
    expect(act('button.router', 'unknown', { attributes: { device_class: 'restart' } })).toEqual([
      'Restart: button.press',
    ]);
    expect(act('scene.movie', 'unknown')).toEqual(['Activate: scene.turn_on']);
  });

  it('offers Stop while a cover moves, if it can stop, and never asks before it', () => {
    const moving = buttonActions({ entity: entity('cover.garage', 'opening', { supported_features: 11 }) });
    expect(moving).toHaveLength(1);
    expect(moving[0]).toMatchObject({ label: 'Stop', always: true });
    expect(act('cover.garage', 'opening', { attributes: { supported_features: 3 } })).toEqual([
      'Close: cover.close_cover',
    ]);
  });

  it('offers Stop as soon as it was told to move, whatever it reports', () => {
    const shut = (attributes: Record<string, unknown> = {}) =>
      buttonActions({
        entity: entity('cover.garage', 'closed', attributes),
        buttonText: 'Let me in',
        sent: true,
      });
    expect(shut().map((a) => a.label)).toEqual(['Stop']);
    // One that cannot stop keeps its button.
    expect(shut({ supported_features: 3 })).toHaveLength(1);
    expect(shut({ supported_features: 3 })[0].spec.service).toBe('open_cover');
  });

  it('has both ways to go for a cover that stands half open', () => {
    expect(act('cover.blinds', 'open', { attributes: { current_position: 60 } })).toHaveLength(2);
    expect(act('cover.blinds', 'open', { attributes: { current_position: 100 } })).toHaveLength(1);
  });

  it('has both ways for a cover whose state is a guess', () => {
    const guess = { attributes: { assumed_state: true } };
    expect(act('cover.garage', 'closed', guess)).toEqual([
      'Open: cover.open_cover',
      'Close: cover.close_cover',
    ]);
    // Open left, Close right, whichever is the likely one.
    expect(act('cover.garage', 'open', guess)).toEqual([
      'Open: cover.open_cover',
      'Close: cover.close_cover',
    ]);
    const main = (state: string) =>
      mainOf(buttonActions({ entity: entity('cover.garage', state, guess.attributes) }))?.label;
    expect([main('closed'), main('open')]).toEqual(['Open', 'Close']);
  });

  it('calls only what Home Assistant has for the domain', () => {
    expect(act('group.downstairs', 'on')).toEqual(['Turn off: homeassistant.turn_off']);
    expect(act('valve.garden', 'closed')).toEqual(['Open: valve.open_valve']);
    expect(act('vacuum.den', 'cleaning')).toEqual(['Pause: vacuum.pause', 'Dock: vacuum.return_to_base']);
    expect(act('lawn_mower.lawn', 'docked')).toEqual(['Mow: lawn_mower.start_mowing']);
    expect(act('lawn_mower.lawn', 'error')).toEqual(['Dock: lawn_mower.dock']);
    expect(act('alarm_control_panel.h', 'armed_away')).toEqual(['Disarm: alarm_control_panel.alarm_disarm']);
    expect(act('alarm_control_panel.h', 'disarmed', { attributes: { supported_features: 2 } })).toEqual([
      'Arm away: alarm_control_panel.alarm_arm_away',
    ]);
    expect(act('update.core', 'on', { attributes: { supported_features: 1 } })).toEqual([
      'Install: update.install',
    ]);
    expect(act('media_player.den', 'playing')).toEqual(['Turn off: media_player.turn_off']);
    expect(act('climate.den', 'heat', { attributes: { supported_features: 385 } })).toEqual([
      'Turn off: climate.turn_off',
    ]);
  });

  it('offers nothing where there is nothing to do', () => {
    expect(act('binary_sensor.front_door', 'on')).toEqual([]);
    expect(act('sensor.temperature', '21')).toEqual([]);
    expect(act('person.jo', 'home')).toEqual([]);
    expect(act('group.family', 'home')).toEqual([]);
    expect(act('update.core', 'off')).toEqual([]);
    expect(act('climate.den', 'heat', { attributes: { supported_features: 1 } })).toEqual([]);
  });

  it('asks for a code where one is wanted, and always before an update', () => {
    const coded = (id: string, state: string, more: Record<string, unknown> = {}) =>
      buttonActions({ entity: entity(id, state, { code_format: 'number', ...more }) })[0];
    expect(coded('lock.front', 'locked').withCode?.('12').data).toEqual({ code: '12' });
    // Left empty: Home Assistant may have it saved.
    expect(coded('lock.front', 'locked').withCode?.(undefined).data).toBeUndefined();
    expect(coded('alarm_control_panel.h', 'armed_away').withCode).toBeDefined();
    expect(coded('alarm_control_panel.h', 'disarmed', { code_arm_required: false }).withCode).toBeUndefined();
    expect(buttonActions({ entity: entity('update.core', 'on') })[0].asks).toBe(true);
  });

  it("keeps the owner's words, but not the old defaults", () => {
    expect(act('cover.garage', 'closed', { buttonText: 'OPERATE' })).toEqual(['Open: cover.open_cover']);
    expect(act('light.hall', 'on', { buttonText: 'Toggle' })).toEqual(['Turn off: light.turn_off']);
    expect(act('light.hall', 'on', { buttonText: 'Lamp' })).toEqual(['Lamp: light.turn_off']);
    expect(act('cover.garage', 'closed', { buttonText: 'OPERATE', stateLabel: 'Let me in' })).toEqual([
      'Let me in: cover.open_cover',
    ]);
  });

  it('calls a service of the owner as it is and does not wait for the entity', () => {
    const service = { domain: 'script', service: 'open_gate', data: { who: 'me' } };
    const [action] = buttonActions({ entity: entity('cover.gate', 'closed'), service });
    expect(action.label).toBe('Run');
    expect(action.spec).toEqual({ ...service, what: 'Run' });
    expect(action.spec.done).toBeUndefined();
    // A plain toggle written out is the default written out.
    expect(act('cover.gate', 'closed', { service: { domain: 'cover', service: 'toggle' } })).toEqual([
      'Open: cover.open_cover',
    ]);
  });

  it('knows which entities have no state to wait for', () => {
    expect(isPressOnly('button.start')).toBe(true);
    expect(isPressOnly('cover.garage')).toBe(false);
  });
});
