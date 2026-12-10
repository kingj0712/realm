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
const listeners = new Set<Listener>();

export function pushToast(toast: ToastRequest): void {
  listeners.forEach((listener) => listener(toast));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
