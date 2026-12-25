import { useEffect, useState, type FC } from 'react';
import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiClose,
  mdiCloseOctagonOutline,
  mdiInformationOutline,
} from '@mdi/js';
import { useHass } from '../hass';
import { Icon } from './Icon';
import { ModalPortal } from './ModalPortal';
import { answeredByPane } from './pane/command';
import type { ServiceEvent } from '../hass/HassStore';
import { uid } from '../hass/uid';
import { subscribeToasts, type ToastAction, type ToastKind, type ToastRequest } from './toasts';

interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
  action?: ToastAction;
  expiresAt: number;
  // What it was made from, so whoever pushed it can take it down again.
  request: ToastRequest;
}

const DURATION_MS: Record<ToastKind, number> = {
  success: 2200,
  info: 3000,
  warn: 4500,
  error: 5500,
};

const MAX_VISIBLE = 4;

// Told apart by shape. Red and amber say that something is the matter with the house, and
// a message about a command or a file is not that.
const SIGNS: Record<ToastKind, string> = {
  success: mdiCheck,
  info: mdiInformationOutline,
  warn: mdiAlertCircleOutline,
  error: mdiCloseOctagonOutline,
};

// Render a friendly, short title for a ServiceEvent. Tile callers don't have
// to construct their own messages; the central host turns each event into UI.
function summarize(
  event: ServiceEvent,
  friendlyName: string | null,
): { kind: ToastKind; title: string; detail?: string } {
  const subject = friendlyName ?? event.entityIds[0] ?? '';
  const action = `${event.domain}.${event.service}`;
  if (event.type === 'success') {
    const title = subject ? `${action} → ${subject}` : action;
    return { kind: 'success', title };
  }
  if (event.type === 'no-handler') {
    return {
      kind: 'warn',
      title: subject ? `No handler for ${action}` : `No handler for ${action}`,
      detail: subject ? subject : undefined,
    };
  }
  return {
    kind: 'error',
    title: subject ? `${action} failed` : `${action} failed`,
    detail: event.message ?? (subject || undefined),
  };
}

export const ToastHost: FC = () => {
  const store = useHass();
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    const show = (request: ToastRequest) => {
      const toast: Toast = {
        id: uid(),
        kind: request.kind,
        title: request.title,
        detail: request.detail,
        action: request.action,
        expiresAt: Date.now() + (request.durationMs ?? DURATION_MS[request.kind]),
        request,
      };
      setToasts((prev) => {
        const next = [...prev, toast];
        return next.length > MAX_VISIBLE ? next.slice(next.length - MAX_VISIBLE) : next;
      });
    };
    const offService = store.subscribeServiceEvents((event) => {
      // The pane shows how its own command is doing, and raises a toast with a
      // Retry itself when it failed.
      if (answeredByPane(event)) return;
      const friendly =
        event.entityIds.length === 1
          ? ((store.getEntity(event.entityIds[0])?.attributes?.friendly_name as string | undefined) ?? null)
          : null;
      show(summarize(event, friendly));
    });
    const offApp = subscribeToasts(show, (request) =>
      setToasts((prev) => prev.filter((t) => t.request !== request)),
    );
    return () => {
      offService();
      offApp();
    };
  }, [store]);

  // Auto-dismiss: one interval that ticks while any toast is alive, then
  // shuts off. Lighter than each toast owning a setTimeout.
  const hasToasts = toasts.length > 0;
  useEffect(() => {
    if (!hasToasts) return undefined;
    const handle = window.setInterval(() => {
      const now = Date.now();
      setToasts((prev) => {
        const next = prev.filter((t) => t.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 250);
    return () => window.clearInterval(handle);
  }, [hasToasts]);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  if (toasts.length === 0) return null;

  return (
    <ModalPortal>
      <div className="toast-host" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`}>
            <span className="toast__sign">
              <Icon path={SIGNS[t.kind]} size={20} />
            </span>
            <div className="toast__body">
              <div className="toast__title">{t.title}</div>
              {t.detail && <div className="toast__detail">{t.detail}</div>}
            </div>
            {t.action && (
              <button
                type="button"
                className="btn toast__action"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="ed-icon-btn" onClick={() => dismiss(t.id)} aria-label="dismiss">
              <Icon path={mdiClose} size={18} />
            </button>
          </div>
        ))}
      </div>
    </ModalPortal>
  );
};
