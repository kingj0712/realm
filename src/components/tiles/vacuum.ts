// What a robot vacuum can be told to do in the state it is in. Pure.
import { sentenceCase } from '../../format/stateText';
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';
import { supports } from '../pane/commands';

// VacuumEntityFeature.
const PAUSE = 4;
const STOP = 8;
const RETURN_HOME = 16;
const FAN_SPEED = 32;
const LOCATE = 512;
const START = 8192;

// What it does, how hard it sucks, and the call that makes it beep.
export const RUN = 'run';
export const SUCTION = 'suction';

export interface VacuumAction {
  label: string;
  spec: CommandSpec;
}

const call = (service: string, says: string, states?: readonly string[]): CommandSpec => ({
  domain: 'vacuum',
  service,
  topic: service === 'locate' ? service : RUN,
  says,
  value: service,
  done: states && ((e) => states.includes(e.state)),
});

// The buttons, the most likely one first. Never the one for what it is already
// doing, and none at all for one that only reports.
export function vacuumActions(entity: HassEntity): VacuumAction[] {
  const { state } = entity;
  const start = (label: string): VacuumAction | null =>
    supports(entity, START) ? { label, spec: call('start', 'Starting', ['cleaning']) } : null;
  const halt: VacuumAction | null = supports(entity, PAUSE)
    ? { label: 'Pause', spec: call('pause', 'Pausing', ['paused', 'idle']) }
    : supports(entity, STOP)
      ? { label: 'Stop', spec: call('stop', 'Stopping', ['idle', 'paused']) }
      : null;
  const dock: VacuumAction | null = supports(entity, RETURN_HOME)
    ? { label: 'Dock', spec: call('return_to_base', 'Going home', ['returning', 'docked']) }
    : null;
  const find: VacuumAction | null = supports(entity, LOCATE)
    ? { label: 'Find it', spec: call('locate', 'Calling it') }
    : null;
  const byState: Record<string, Array<VacuumAction | null>> = {
    cleaning: [halt, dock],
    returning: [halt, start('Clean')],
    paused: [start('Resume'), dock],
    docked: [start('Clean')],
    error: [find, dock],
  };
  const able = (list: Array<VacuumAction | null>) => list.filter((a): a is VacuumAction => a != null);
  const actions = able(byState[state] ?? [start('Clean'), dock]);
  return actions.length > 0 ? actions : able([start('Clean')]);
}

export function fanSpeedsOf(entity: HassEntity): string[] {
  const speeds = entity.attributes.fan_speed_list;
  if (!supports(entity, FAN_SPEED) || !Array.isArray(speeds)) return [];
  return speeds.filter((s): s is string => typeof s === 'string');
}

export const suctionCommand = (speed: string): CommandSpec => ({
  domain: 'vacuum',
  service: 'set_fan_speed',
  data: { fan_speed: speed },
  topic: SUCTION,
  what: `Suction ${sentenceCase(speed).toLowerCase()}`,
  value: speed,
  done: (e) => e.attributes.fan_speed === speed,
});
