// What a robot vacuum can be told to do in the state it is in. Pure.
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

// VacuumEntityFeature.
const PAUSE = 4;
const STOP = 8;
const RETURN_HOME = 16;
const FAN_SPEED = 32;
const LOCATE = 512;

const can = (entity: HassEntity, feature: number): boolean => {
  const features = entity.attributes.supported_features;
  return typeof features !== 'number' || (features & feature) !== 0;
};

export interface VacuumAction {
  label: string;
  spec: CommandSpec;
}

const call = (service: string, says: string, states?: readonly string[]): CommandSpec => ({
  domain: 'vacuum',
  service,
  says,
  value: service,
  done: states && ((e) => states.includes(e.state)),
});

// The buttons, the most likely one first. Never the one for what it is already
// doing.
export function vacuumActions(entity: HassEntity): VacuumAction[] {
  const { state } = entity;
  const start = (label: string): VacuumAction => ({ label, spec: call('start', 'Starting', ['cleaning']) });
  const halt: VacuumAction | null = can(entity, PAUSE)
    ? { label: 'Pause', spec: call('pause', 'Pausing', ['paused', 'idle']) }
    : can(entity, STOP)
      ? { label: 'Stop', spec: call('stop', 'Stopping', ['idle', 'paused']) }
      : null;
  const dock: VacuumAction | null = can(entity, RETURN_HOME)
    ? { label: 'Dock', spec: call('return_to_base', 'Going home', ['returning', 'docked']) }
    : null;
  const find: VacuumAction | null = can(entity, LOCATE)
    ? { label: 'Find it', spec: call('locate', 'Calling it') }
    : null;
  const byState: Record<string, Array<VacuumAction | null>> = {
    cleaning: [halt, dock],
    returning: [halt, start('Clean')],
    paused: [start('Resume'), dock],
    docked: [start('Clean')],
    error: [find, dock],
  };
  const actions = (byState[state] ?? [start('Clean'), dock]).filter((a): a is VacuumAction => a != null);
  return actions.length > 0 ? actions : [start('Clean')];
}

export function fanSpeedsOf(entity: HassEntity): string[] {
  const speeds = entity.attributes.fan_speed_list;
  if (!can(entity, FAN_SPEED) || !Array.isArray(speeds)) return [];
  return speeds.filter((s): s is string => typeof s === 'string');
}

export const suctionCommand = (speed: string): CommandSpec => ({
  domain: 'vacuum',
  service: 'set_fan_speed',
  data: { fan_speed: speed },
  value: `speed:${speed}`,
  done: (e) => e.attributes.fan_speed === speed,
});
