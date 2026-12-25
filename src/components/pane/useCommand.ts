import { useMemo, useSyncExternalStore } from 'react';
import { useHass } from '../../hass';
import { CommandTracker, type CommandSpec, type CommandView } from './command';

export interface Command extends CommandView {
  send: (spec: CommandSpec) => void;
}

// The command a pane has out on one entity. Give the result to BaseTile's
// `command` and it shows the rest by itself: the request in the accent, PENDING
// after a second, the green mark when the device has done it, the reason when it
// has not. `send` takes one of the ready-made commands in commands.ts, or your
// own CommandSpec.
//   const command = useCommand(entityId);
//   command.send(switchCommand(entityId, !on));
// An empty id is the house itself, for a service that has no target.
export function useCommand(entityId: string): Command {
  const store = useHass();
  const tracker = useMemo(() => new CommandTracker(store, entityId), [store, entityId]);
  const view = useSyncExternalStore(tracker.subscribe, tracker.get);
  return useMemo(() => ({ ...view, send: tracker.send }), [view, tracker]);
}
