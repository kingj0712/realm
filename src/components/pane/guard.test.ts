import { describe, expect, it } from 'vitest';
import type { HassEntity } from '../../types';
import { coverCommand, coverPositionCommand, lockCommand, switchCommand } from './commands';
import { asksFirst } from './guard';

const entity = (id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id: id,
  state,
  attributes,
  last_changed: '',
  last_updated: '',
  context: { id: 'c', user_id: null, parent_id: null },
});

describe('asksFirst', () => {
  it('asks before it unlocks, by whichever command, and never before it locks', () => {
    const lock = entity('lock.front', 'locked');
    expect(asksFirst(lockCommand(false), lock)).toBe(true);
    // The switch of a room list.
    expect(asksFirst(switchCommand('lock.front', true), lock)).toBe(true);
    expect(asksFirst(lockCommand(true), lock)).toBe(false);
  });

  it('asks before a garage, a gate or a door opens, and not for a blind', () => {
    const cover = (device_class?: string) =>
      entity('cover.x', 'closed', { device_class, current_position: 40 });
    const opens = (kind?: string) => asksFirst(coverCommand('open', cover(kind)), cover(kind));
    expect(['garage', 'gate', 'door'].map(opens)).toEqual([true, true, true]);
    expect(['blind', 'curtain', undefined].map(opens)).toEqual([false, false, false]);
    for (const action of ['close', 'stop'] as const)
      expect(asksFirst(coverCommand(action, cover('garage')), cover('garage'))).toBe(false);
    // On the slider: further open is opening.
    expect(asksFirst(coverPositionCommand(60), cover('garage'))).toBe(true);
    expect(asksFirst(coverPositionCommand(20), cover('garage'))).toBe(false);
  });

  it('goes by the name of a button, which has nothing else', () => {
    const press = (id: string, name?: string) =>
      asksFirst(
        { domain: 'button', service: 'press', what: 'Run' },
        entity(id, 'unknown', { friendly_name: name }),
      );
    expect(press('button.car_remote_start')).toBe(true);
    expect(press('button.relay_2', 'Open the gate')).toBe(true);
    expect(press('button.router_restart')).toBe(false);
    expect(press('button.doorbell_chime')).toBe(false);
  });

  it('takes the word of the owner, both ways', () => {
    const lamp = entity('light.hall', 'off');
    expect(asksFirst(switchCommand('light.hall', true), lamp)).toBe(false);
    expect(asksFirst(switchCommand('light.hall', true), lamp, 'always')).toBe(true);
    expect(asksFirst(lockCommand(false), entity('lock.front', 'locked'), 'never')).toBe(false);
  });
});
