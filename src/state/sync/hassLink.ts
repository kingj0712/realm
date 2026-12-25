// The engine's way to Home Assistant: hass.connection.subscribeMessage for what
// comes in, hass.callWS for what goes out.

import type { HassConnection, HassLike } from '../../types';
import type { SyncLink } from './engine';

// Everything the link needs, or null. Null on `npm run dev`, and on a Home
// Assistant too old to offer it: Realm then stays in the browser.
export function connectionOf(hass: HassLike | null): HassConnection | null {
  const connection = hass?.connection;
  return typeof connection?.subscribeMessage === 'function' && typeof hass?.callWS === 'function'
    ? connection
    : null;
}

// `hass` is replaced on every state change, the connection is not. So the
// connection is held and hass is looked up for each call.
export function createHassLink(connection: HassConnection, getHass: () => HassLike | null): SyncLink {
  const call = async <T>(type: string, data: Record<string, unknown>): Promise<T> => {
    const hass = getHass();
    if (!hass?.callWS) throw new Error('Home Assistant is not connected');
    return hass.callWS<T>({ type, ...data });
  };

  return {
    connected: () => connection.connected !== false,
    starting: () => {
      const phase = getHass()?.config?.state;
      return phase !== undefined && phase !== 'RUNNING';
    },
    // Only when Home Assistant is done starting and says what it has. Anything
    // less and the answer to realm/subscribe decides.
    notInstalled: () => {
      const config = getHass()?.config;
      return config?.state === 'RUNNING' && !!config.components && !config.components.includes('realm');
    },
    watch: ({ up, down }) => {
      connection.addEventListener?.('ready', up);
      connection.addEventListener?.('disconnected', down);
      return () => {
        connection.removeEventListener?.('ready', up);
        connection.removeEventListener?.('disconnected', down);
      };
    },
    // Notes to self on resubscribe: false. The connection can subscribe again
    // by itself after a dropped link, but it gives up without a word when that
    // is refused. After a Home Assistant restart it is refused: the socket is
    // back well before Realm's commands are registered. The engine sees the
    // refusal and tries again.
    subscribe: async (onMessage) => {
      const close = await connection.subscribeMessage(
        onMessage,
        { type: 'realm/subscribe' },
        { resubscribe: false },
      );
      return () => {
        // Rejects when the link is gone, which ends the subscription as well.
        Promise.resolve(close()).catch(() => undefined);
      };
    },
    save: (dashboard, baseRevision, clientId) =>
      call('realm/dashboard/save', { dashboard, base_revision: baseRevision, client_id: clientId }),
    saveSnapshot: (snapshot) => call('realm/snapshots/save', { snapshot }),
    // Not `id`: every websocket message has one of its own, and the connection
    // would write over ours.
    renameSnapshot: (id, name) => call('realm/snapshots/rename', { snapshot_id: id, name }),
    deleteSnapshot: (id) => call('realm/snapshots/delete', { snapshot_id: id }),
  };
}
