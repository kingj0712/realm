// What the button of a ButtonTile says and does. Pure.
//
// Notes to self: the label follows the state (Open, Close, Stop) and never says
// Operate or Toggle, which leave you to work out what will happen. Saved panes
// have those two words from the old defaults, so they count as "not set".
import type { HassEntity } from '../../types';
import { coverCommand, lockCommand, positionOf, switchCommand, type CommandSpec } from '../pane';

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
}

export interface ButtonInput {
  entity: HassEntity;
  // The pane's own words: for this state, and for every state.
  stateLabel?: string;
  buttonText?: string;
  service?: ServiceCall;
}

const GENERIC = /^(operate|toggle)$/i;
const STOP_FEATURE = 8; // CoverEntityFeature.STOP

// Things that take a press and have no state to show for it. Home Assistant
// gives them the time of the last press, or 'unknown' before the first.
const PRESSED: Record<string, { label: string; service: string }> = {
  button: { label: 'Press', service: 'press' },
  input_button: { label: 'Press', service: 'press' },
  scene: { label: 'Activate', service: 'turn_on' },
};
export const isPressOnly = (entityId: string): boolean => domainOf(entityId) in PRESSED;

export const domainOf = (entityId: string): string => entityId.slice(0, entityId.indexOf('.'));

// The main action first. A second one only for a cover that stands half open.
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

function byDomain(entity: HassEntity, domain: string): ButtonAction[] {
  const press = PRESSED[domain];
  if (press) return [{ label: press.label, spec: { domain, service: press.service } }];
  if (domain === 'cover') return coverActions(entity);
  if (domain === 'lock') {
    const locked = entity.state === 'locked' || entity.state === 'locking';
    return [{ label: locked ? 'Unlock' : 'Lock', spec: lockCommand(!locked) }];
  }
  if (domain === 'script') {
    const running = entity.state === 'on';
    return [{ label: running ? 'Stop' : 'Run', spec: switchLike(entity, !running), always: running }];
  }
  if (entity.state === 'on' || entity.state === 'off') {
    const on = entity.state === 'off';
    return [{ label: on ? 'Turn on' : 'Turn off', spec: switchCommand(entity.entity_id, on) }];
  }
  const before = entity.state;
  return [{ label: 'Toggle', spec: { domain, service: 'toggle', done: (e) => e.state !== before } }];
}

const switchLike = (entity: HassEntity, on: boolean): CommandSpec => ({
  domain: domainOf(entity.entity_id),
  service: on ? 'turn_on' : 'turn_off',
  // A short script is over before anybody sees it run.
  done: on ? undefined : (e) => e.state === 'off',
});

function coverActions(entity: HassEntity): ButtonAction[] {
  const open: ButtonAction = { label: 'Open', spec: coverCommand('open', entity) };
  const close: ButtonAction = { label: 'Close', spec: coverCommand('close', entity) };
  const features = entity.attributes.supported_features;
  const canStop = typeof features !== 'number' || (features & STOP_FEATURE) !== 0;
  if (entity.state === 'opening' || entity.state === 'closing') {
    if (canStop) return [{ label: 'Stop', spec: coverCommand('stop', entity), always: true }];
    return entity.state === 'opening' ? [close] : [open];
  }
  if (entity.state === 'closed') return [open];
  const position = positionOf(entity);
  return position != null && position > 0 && position < 100 ? [close, open] : [close];
}
