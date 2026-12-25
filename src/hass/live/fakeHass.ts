// A Home Assistant for the unit tests of live data: a connection that is answered by
// hand, and entities to go with it. Used by tests only.
//
// Notes to self: it does what home-assistant-js-websocket 9.9 does where that matters
// here. It writes an id into the message, a subscription made with resubscribe: false
// ends with the connection, and ending one of those later does nothing.
import { vi } from 'vitest';
import type { HassConnection, HassEntity, HassLike, HassWsMessage } from '../../types';

export interface Asked {
  readonly message: HassWsMessage;
  readonly options: { resubscribe?: boolean } | undefined;
  accept(): void;
  refuse(code: string): void;
  // An event of this subscription.
  send(message: unknown): void;
  // How often it was ended.
  ended: number;
}

type Reply = 'accept' | 'hold' | { refuse: string };

export class FakeConnection implements HassConnection {
  connected = true;
  // Every subscription that was ever asked for, the oldest first.
  readonly asked: Asked[] = [];
  // What a new one is met with. 'hold': the test answers it itself.
  reply: (message: HassWsMessage) => Reply = () => 'accept';
  private ids = 0;
  private readonly listeners = { ready: new Set<() => void>(), disconnected: new Set<() => void>() };

  subscribeMessage: HassConnection['subscribeMessage'] = (callback, message, options) =>
    new Promise((resolve, reject) => {
      const said = { ...message };
      message.id = ++this.ids;
      const asked: Asked = {
        message: said,
        options,
        accept: () =>
          resolve(async () => {
            asked.ended += 1;
          }),
        refuse: (code) => reject({ code, message: code }),
        send: callback,
        ended: 0,
      };
      this.asked.push(asked);
      const reply = this.reply(said);
      if (reply === 'accept') asked.accept();
      else if (reply !== 'hold') asked.refuse(reply.refuse);
    });

  addEventListener = (event: 'ready' | 'disconnected', listener: () => void): void => {
    this.listeners[event].add(listener);
  };
  removeEventListener = (event: 'ready' | 'disconnected', listener: () => void): void => {
    this.listeners[event].delete(listener);
  };
  listening = (): number => this.listeners.ready.size + this.listeners.disconnected.size;

  lose(): void {
    this.connected = false;
    [...this.listeners.disconnected].forEach((listener) => listener());
  }
  restore(): void {
    this.connected = true;
    [...this.listeners.ready].forEach((listener) => listener());
  }

  get last(): Asked {
    return this.asked[this.asked.length - 1];
  }
}

export function fakeEntity(
  entityId: string,
  state: string,
  attributes: HassEntity['attributes'] = {},
): HassEntity {
  const stamp = new Date().toISOString();
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

// What Home Assistant hands to the panel. `loaded` are its integrations.
export function fakeHass(
  connection: HassConnection,
  entities: HassEntity[],
  loaded: string[] = ['calendar', 'todo', 'weather'],
): HassLike {
  return {
    states: Object.fromEntries(entities.map((entity) => [entity.entity_id, entity])),
    connection,
    callWS: vi.fn(async (message: HassWsMessage) =>
      message.type === 'get_config' ? { components: loaded } : undefined,
    ) as HassLike['callWS'],
    callApi: vi.fn(async () => undefined) as HassLike['callApi'],
  };
}
