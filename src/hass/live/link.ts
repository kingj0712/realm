// What the live data needs from Home Assistant: hass.connection for subscriptions,
// hass.callWS and hass.callApi for single questions. main.tsx hands over `hass` (through
// HassStore.setLiveLink), the sources ask with it, and no tile ever sees it.
//
// Notes to self:
// - `hass` is replaced at every state change, the connection in it is not. So hass is
//   looked up for every call, and only the connection is held on to.
// - Realm subscribes with resubscribe: false and does it again itself when the
//   connection is back (shared.ts). The connection could do it, but it repeats the old
//   message word for word (a start_time from this morning) and says nothing when it is
//   refused. After a restart of Home Assistant it IS refused: the websocket is there
//   seconds before the calendars are, and the pane would have stayed as it was.
// - For the same seconds a command that is only not there YET is answered with
//   unknown_command, exactly like one this version does not have. See isLoaded().
import type { HassConnection, HassLike, HassWsMessage } from '../../types';

// Home Assistant's code for a command it does not have.
export const UNKNOWN_COMMAND = 'unknown_command';
// Ours: the integration the command belongs to is not loaded, or not yet.
export const NOT_LOADED = 'not_loaded';

// Home Assistant refuses with a plain { code, message }. hass.callApi has another shape
// and no code.
export function codeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

const refusal = (code: string, about: string) => Object.assign(new Error(`${about}: ${code}`), { code });

// The commands this Home Assistant does not have. By connection, which lives exactly as
// long as the page: Home Assistant makes a new panel element each time somebody comes
// back to Realm, and that is no reason to ask again.
const unknownCommands = new WeakMap<HassConnection, Set<string>>();

export class LiveLink {
  private hass: HassLike | null = null;
  // The connection the two listeners below are on.
  private heard: HassConnection | null = null;
  private readonly listeners = new Set<(up: boolean) => void>();
  private readonly onReady = () => this.tell(true);
  private readonly onLost = () => this.tell(false);

  // Called with every new `hass`, which is with every state change in the house.
  update(hass: HassLike): void {
    const before = this.hass?.connection;
    const first = this.hass === null;
    this.hass = hass;
    if (!first && before === hass.connection) return;
    if (this.listeners.size === 0) return;
    this.listen(true);
    // Whatever ran over the old connection is gone.
    if (!first) this.tell(false);
    if (this.isUp()) this.tell(true);
  }

  isUp(): boolean {
    return this.hass !== null && this.hass.connection?.connected !== false;
  }

  // True when the connection is back, false when it is lost. Only listens while somebody
  // wants to know: the connection outlives the panel, and would keep it in memory.
  watch(listener: (up: boolean) => void): () => void {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.listen(true);
    return () => {
      if (this.listeners.delete(listener) && this.listeners.size === 0) this.listen(false);
    };
  }

  // Resolves with the way to end it. Rejects when Home Assistant refuses.
  async subscribe(message: HassWsMessage, onMessage: (message: unknown) => void): Promise<() => void> {
    const connection = this.hass?.connection;
    if (typeof connection?.subscribeMessage !== 'function') throw refusal(UNKNOWN_COMMAND, message.type);
    // A copy, because the connection writes its own id into the message.
    const end = await this.ask(message.type, () =>
      connection.subscribeMessage(onMessage, { ...message }, { resubscribe: false }),
    );
    return () => {
      // Rejects when the connection is gone, which ends the subscription as well.
      Promise.resolve(end()).catch(() => undefined);
    };
  }

  // One websocket command, one answer.
  async callWS<T = unknown>(message: HassWsMessage): Promise<T> {
    const { hass } = this;
    if (typeof hass?.callWS !== 'function') throw refusal(UNKNOWN_COMMAND, message.type);
    return this.ask(message.type, () => hass.callWS!<T>({ ...message }));
  }

  // GET /api/<path>. Everything goes in the path (liveHistory.ts says why).
  async get<T = unknown>(path: string): Promise<T> {
    const { hass } = this;
    if (typeof hass?.callApi !== 'function') throw new Error('hass.callApi is not available');
    return hass.callApi<T>('GET', path);
  }

  private async ask<T>(type: string, send: () => Promise<T>): Promise<T> {
    const connection = this.hass?.connection;
    const unknown = (connection && unknownCommands.get(connection)) ?? new Set<string>();
    if (unknown.has(type)) throw refusal(UNKNOWN_COMMAND, type);
    try {
      return await send();
    } catch (error) {
      if (codeOf(error) !== UNKNOWN_COMMAND) throw error;
      if (!(await this.isLoaded(type.split('/')[0]))) throw refusal(NOT_LOADED, type);
      if (connection) unknownCommands.set(connection, unknown.add(type));
      throw error;
    }
  }

  // Asked for there and then. hass.config has the list as well, but for a moment after a
  // reconnect that is still the one from before the restart.
  private async isLoaded(integration: string): Promise<boolean> {
    const { hass } = this;
    if (typeof hass?.callWS !== 'function') return true;
    try {
      const config = await hass.callWS<{ components?: unknown }>({ type: 'get_config' });
      return Array.isArray(config?.components) ? config.components.includes(integration) : true;
    } catch {
      return false;
    }
  }

  private listen(on: boolean): void {
    this.heard?.removeEventListener?.('ready', this.onReady);
    this.heard?.removeEventListener?.('disconnected', this.onLost);
    this.heard = (on && this.hass?.connection) || null;
    this.heard?.addEventListener?.('ready', this.onReady);
    this.heard?.addEventListener?.('disconnected', this.onLost);
  }

  private tell(up: boolean): void {
    for (const listener of [...this.listeners]) listener(up);
  }
}
