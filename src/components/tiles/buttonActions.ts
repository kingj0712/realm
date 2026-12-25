// What the button of a ButtonTile says and does. Pure.
//
// Notes to self: the label follows the state (Open, Close, Stop) and never says
// Operate or Toggle, which leave you to work out what will happen. Saved panes
// have those two words from the old defaults, so they count as "not set".
import type { HassEntity } from '../../types';
import {
  canSwitch,
  coverCan,
  coverCommand,
  coverIdle,
  lockCommand,
  needsCode,
  positionOf,
  supports,
  switchCommand,
  type CommandSpec,
  type CoverAction,
} from '../pane';
import { vacuumActions } from './vacuum';

export interface ServiceCall {
  domain: string;
  service: string;
  data?: Record<string, unknown>;
}

export interface ButtonAction {
  label: string;
  spec: CommandSpec;
  // Never asks first and never waits: Stop.
  always?: boolean;
  // Always asks first, also where the pane is not set to.
  asks?: boolean;
  // It wants a code: the same command with the code in it.
  withCode?: (code: string | undefined) => CommandSpec;
}

export interface ButtonInput {
  entity: HassEntity;
  // The pane's own words: for this state, and for every state.
  stateLabel?: string;
  buttonText?: string;
  service?: ServiceCall;
}

const GENERIC = /^(operate|toggle)$/i;

// Things that take a press and have no state to show for it. Home Assistant
// gives them the time of the last press, or 'unknown' before the first.
const PRESSED: Record<string, { label: string; service: string }> = {
  button: { label: 'Press', service: 'press' },
  input_button: { label: 'Press', service: 'press' },
  scene: { label: 'Activate', service: 'turn_on' },
};
export const isPressOnly = (entityId: string): boolean => domainOf(entityId) in PRESSED;

export const domainOf = (entityId: string): string => entityId.slice(0, entityId.indexOf('.'));

// The main action first, and a second one where there is one worth a button (a cover
// that stands half open). None at all for something that cannot be operated.
export function buttonActions({ entity, stateLabel, buttonText, service }: ButtonInput): ButtonAction[] {
  const domain = domainOf(entity.entity_id);
  const own = stateLabel ?? (buttonText && !GENERIC.test(buttonText.trim()) ? buttonText : undefined);
  const plainToggle =
    service?.service === 'toggle' &&
    (service.domain === domain || service.domain === 'homeassistant') &&
    !service.data;

  // Somebody else's service: nobody knows what it does to this entity, so do not
  // wait for a change that may never come.
  if (service && !plainToggle) return [{ label: own ?? 'Run', spec: { ...service } }];

  const actions = byDomain(entity, domain);
  return actions.map((action, i) => (i === 0 && own ? { ...action, label: own } : action));
}

// Empty when there is nothing to do about it: a door sensor, a person.
function byDomain(entity: HassEntity, domain: string): ButtonAction[] {
  const press = PRESSED[domain];
  if (press) return [{ label: press.label, spec: { domain, service: press.service } }];
  if (domain === 'cover' || domain === 'valve') return coverActions(entity);
  if (domain === 'lock') {
    const locked = entity.state === 'locked' || entity.state === 'locking';
    return [
      {
        label: locked ? 'Unlock' : 'Lock',
        spec: lockCommand(!locked),
        withCode: needsCode(entity) ? (code) => lockCommand(!locked, code) : undefined,
      },
    ];
  }
  if (domain === 'script') {
    const running = entity.state === 'on';
    return [{ label: running ? 'Stop' : 'Run', spec: scriptCommand(!running), always: running }];
  }
  if (domain === 'vacuum') return vacuumActions(entity);
  if (domain === 'lawn_mower') return mowerActions(entity);
  if (domain === 'alarm_control_panel') return alarmActions(entity);
  if (domain === 'update') return updateActions(entity);
  // Not === 'off': a player that is on says playing, a thermostat says heat.
  const on = entity.state === 'off';
  return canSwitch(entity, on)
    ? [{ label: on ? 'Turn on' : 'Turn off', spec: switchCommand(entity.entity_id, on) }]
    : [];
}

const scriptCommand = (on: boolean): CommandSpec => ({
  domain: 'script',
  service: on ? 'turn_on' : 'turn_off',
  // A short script is over before anybody sees it run.
  done: on ? undefined : (e) => e.state === 'off',
});

function coverActions(entity: HassEntity): ButtonAction[] {
  const verbs: Record<CoverAction, string> = { open: 'Open', close: 'Close', stop: 'Stop' };
  const all = (actions: readonly CoverAction[]): ButtonAction[] =>
    actions
      .filter((action) => coverCan(entity, action))
      .map((action) => ({
        label: verbs[action],
        spec: coverCommand(action, entity),
        always: action === 'stop',
      }));
  const { state } = entity;
  if (state === 'opening' || state === 'closing') {
    const stop = all(['stop']);
    return stop.length > 0 ? stop : all([state === 'opening' ? 'close' : 'open']);
  }
  // Only what would do something, the likely one first. One whose state is a guess
  // gets both, or a garage that is really open could not be closed from here.
  const ways: CoverAction[] = state === 'closed' ? ['open', 'close'] : ['close', 'open'];
  const useful = all(ways.filter((way) => !coverIdle(entity, way)));
  // Open, as far as it says, and no position to tell how far: closing is what the
  // button is for. The blind panes have a button for every way.
  const sure = entity.attributes.assumed_state !== true && positionOf(entity) == null;
  return sure ? useful.slice(0, 1) : useful;
}

// LawnMowerEntityFeature.
const MOW = 1;
const PAUSE_MOWING = 2;
const DOCK = 4;

function mowerActions(entity: HassEntity): ButtonAction[] {
  const call = (label: string, feature: number, service: string, says: string, states: string[]) =>
    supports(entity, feature)
      ? [
          {
            label,
            spec: { domain: 'lawn_mower', service, says, done: (e: HassEntity) => states.includes(e.state) },
          },
        ]
      : [];
  const mow = (label: string) => call(label, MOW, 'start_mowing', 'Starting', ['mowing']);
  const pause = call('Pause', PAUSE_MOWING, 'pause', 'Pausing', ['paused', 'idle']);
  const dock = call('Dock', DOCK, 'dock', 'Going home', ['returning', 'docked']);
  switch (entity.state) {
    case 'mowing':
      return [...pause, ...dock];
    case 'returning':
      return [...pause, ...mow('Mow')].slice(0, 2);
    case 'paused':
      return [...mow('Resume'), ...dock];
    case 'docked':
      return mow('Mow');
    case 'error':
      return dock;
    default:
      return [...mow('Mow'), ...dock];
  }
}

// AlarmControlPanelEntityFeature.
const ARM_HOME = 1;
const ARM_AWAY = 2;

function alarmActions(entity: HassEntity): ButtonAction[] {
  const call = (
    label: string,
    service: string,
    says: string,
    asks: boolean,
    states: string[],
  ): ButtonAction => {
    const spec = (code?: string): CommandSpec => ({
      domain: 'alarm_control_panel',
      service,
      says,
      data: code ? { code } : undefined,
      retry: !code,
      done: (e) => states.includes(e.state),
    });
    return { label, spec: spec(), withCode: asks ? spec : undefined };
  };
  const code = needsCode(entity);
  if (entity.state !== 'disarmed') {
    return [call('Disarm', 'alarm_disarm', 'Disarming', code, ['disarmed', 'disarming'])];
  }
  const toArm = code && entity.attributes.code_arm_required !== false;
  const arm = (feature: number, label: string, where: string): ButtonAction[] =>
    supports(entity, feature)
      ? [call(label, `alarm_arm_${where}`, 'Arming', toArm, ['arming', 'pending', `armed_${where}`])]
      : [];
  return [...arm(ARM_AWAY, 'Arm away', 'away'), ...arm(ARM_HOME, 'Arm home', 'home')];
}

const INSTALL = 1; // UpdateEntityFeature

function updateActions(entity: HassEntity): ButtonAction[] {
  if (entity.state !== 'on' || !supports(entity, INSTALL) || entity.attributes.in_progress === true)
    return [];
  return [
    {
      label: 'Install',
      // It restarts something, sometimes the whole of Home Assistant.
      asks: true,
      spec: {
        domain: 'update',
        service: 'install',
        says: 'Installing',
        // Many say nothing until it is over.
        timeoutMs: 10 * 60_000,
        done: (e) => e.state === 'off' || e.attributes.in_progress === true,
      },
    },
  ];
}
