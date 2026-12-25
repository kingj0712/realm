// What asks first (spec 7.6). A light that comes on by mistake is switched off again.
// A door that is unlocked, a garage that opens and an engine that starts are not
// taken back by a second press.
//
// Notes to self: the question hangs on what a command DOES, not on the pane it was
// sent from. It used to be a setting of the Button pane, off by default, so the same
// unlock asked in one pane and was one stray tap in the next. Everything that can
// send one of these runs it past asksFirst().
import type { HassEntity } from '../../types';
import type { CommandSpec } from './command';
import { positionOf } from './commands';

// 'always' and 'never' are the owner's word. Left out, it depends on the command.
export type Ask = 'always' | 'never';

// Something a person or a car goes through. A blind may open when it likes.
const WAYS_IN = new Set(['garage', 'gate', 'door']);

// A button entity says nothing about itself but its name.
const RISKY_PRESS = /\b(start|open|unlock|disarm)\b/i;
const nameOf = ({ entity_id: id, attributes }: HassEntity) =>
  `${id.slice(id.indexOf('.') + 1).replace(/_/g, ' ')} ${String(attributes.friendly_name ?? '')}`;

export function asksFirst(spec: CommandSpec, entity: HassEntity | null, ask?: Ask): boolean {
  if (ask != null) return ask === 'always';
  const { domain, service, data } = spec;
  switch (domain) {
    case 'lock':
      return service !== 'lock';
    case 'cover': {
      if (!WAYS_IN.has(String(entity?.attributes.device_class))) return false;
      if (service === 'open_cover' || service === 'toggle') return true;
      // Dragged further open than it stands.
      return service === 'set_cover_position' && Number(data?.position) > (positionOf(entity!) ?? 0);
    }
    case 'alarm_control_panel':
      return service === 'alarm_disarm';
    case 'button':
    case 'input_button':
      return entity != null && RISKY_PRESS.test(nameOf(entity));
    default:
      return false;
  }
}
