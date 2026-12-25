// App-level toast channel for things that are not HA service calls (tile
// deleted, layout imported, ...). ToastHost listens here as well as to
// HassStore service events, so there is one place toasts are drawn.

export type ToastKind = 'success' | 'error' | 'warn' | 'info';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastRequest {
  kind: ToastKind;
  title: string;
  detail?: string;
  action?: ToastAction;
  // Override the per-kind default. Toasts with an action should stay up
  // long enough to reach the button.
  durationMs?: number;
}

type Listener = (toast: ToastRequest) => void;
interface Host {
  show: Listener;
  withdraw?: Listener;
}
const hosts = new Set<Host>();

// The answer takes the toast down again, for something that has put itself right:
// a device that did what it was told after all. Safe to call when it is long gone.
export function pushToast(toast: ToastRequest): () => void {
  hosts.forEach((host) => host.show(toast));
  return () => hosts.forEach((host) => host.withdraw?.(toast));
}

export function subscribeToasts(show: Listener, withdraw?: Listener): () => void {
  const host: Host = { show, withdraw };
  hosts.add(host);
  return () => {
    hosts.delete(host);
  };
}
