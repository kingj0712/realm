// A command on its way to a device: asked for, waited for, confirmed or failed
// (visual-language.md 8.6). Plain code with timers; useCommand.ts is the hook.
//
// Notes to self:
// - What was asked for and what the device reports are two things. Nothing in
//   here touches the reported state: a pane keeps showing what the device says
//   and shows the request beside it, until the two agree.
// - The answer to a call comes as the store's service event, matched by the
//   identity of the target object, so two panes on one light never read each
//   other's answers. The same mark tells the ToastHost to stay quiet: the pane
//   is the feedback.
// - A new command replaces the one that is out. Nothing is ever blocked while
//   one is pending, Stop has to work.
import type { HassStore } from '../../hass';
import type { ServiceEvent } from '../../hass/HassStore';
import type { HassEntity } from '../../types';
import { pushToast } from '../toasts';

export type CommandPhase =
  | 'idle'
  | 'asked' // sent, under a second ago
  | 'pending' // a second later and nothing reported yet
  | 'confirmed' // the device did it, for the length of the green mark
  | 'delivered' // a scene or a script took the call. It never reports anything
  | 'failed'; // refused, or no answer

export interface CommandSpec {
  domain: string;
  service: string;
  data?: Record<string, unknown>;
  // The request in words, shown under the hero until the device has done it:
  // "Turning on", "Opening".
  says?: string;
  // The value asked for, for a slider, a stepper or a set of options.
  value?: number | string;
  // Has the device done it? Leave it out for something that has no state to
  // report (a scene, a script, a button): the pane then says Sent.
  done?: (entity: HassEntity) => boolean;
  timeoutMs?: number;
}

export interface CommandView {
  readonly phase: CommandPhase;
  // Set while the request is out (asked, pending).
  readonly says?: string;
  readonly value?: number | string;
  // Set while failed: one line.
  readonly reason?: string;
}

export const PENDING_AFTER_MS = 1000;
export const CONFIRMED_MS = 600;
export const DELIVERED_MS = 2000;
export const FAILED_MS = 10_000;

// How long a device gets to report. A garage door takes its time.
const TIMEOUT_MS = 10_000;
const SLOW: Record<string, number> = { cover: 60_000, valve: 60_000, lock: 45_000, vacuum: 45_000 };

export const IDLE: CommandView = Object.freeze({ phase: 'idle' });

const sentByPane = new WeakSet<object>();

// Is there a pane that reports on this call itself? Then it gets no toast.
export const answeredByPane = (event: ServiceEvent) => event.target != null && sentByPane.has(event.target);

export class CommandTracker {
  private view: CommandView = IDLE;
  private spec: CommandSpec | null = null;
  private target: object | null = null;
  private updatedAtSend = '';
  private readonly listeners = new Set<() => void>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private offEntity: (() => void) | null = null;

  constructor(
    private readonly store: HassStore,
    private readonly entityId: string,
  ) {}

  get = (): CommandView => this.view;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      // The pane is gone. A call that is still out keeps its own listener, so
      // a refusal is not lost (see send).
      if (this.listeners.size === 0) this.settle();
    };
  };

  send = (spec: CommandSpec): void => {
    this.settle();
    const target = { entity_id: this.entityId };
    sentByPane.add(target);
    this.spec = spec;
    this.target = target;
    this.updatedAtSend = this.store.getEntity(this.entityId)?.last_updated ?? '';

    const offEvents = this.store.subscribeServiceEvents((event) => {
      if (event.target !== target) return;
      offEvents();
      this.answered(event, target, spec);
    });
    if (spec.done) this.offEntity = this.store.subscribe(this.entityId, () => this.look());
    this.later(PENDING_AFTER_MS, () => this.show({ phase: 'pending', says: spec.says, value: spec.value }));
    this.later(spec.timeoutMs ?? SLOW[spec.domain] ?? TIMEOUT_MS, () => this.timedOut());
    // Before the call: the demo store has the light on by the time it returns.
    this.show({ phase: 'asked', says: spec.says, value: spec.value });
    void this.store.callService(spec.domain, spec.service, spec.data, target);
  };

  private answered(event: ServiceEvent, target: object, spec: CommandSpec): void {
    const current = this.target === target;
    if (event.type !== 'success') {
      const reason =
        event.type === 'no-handler' ? 'Could not be sent' : event.message || 'Refused by Home Assistant';
      if (current) this.fail(reason);
      // The pane went away meanwhile, or asked for something else since.
      else if (this.target == null) this.tell(reason, spec);
      return;
    }
    if (!current) return;
    if (spec.done) this.look();
    else this.finish({ phase: 'delivered' }, DELIVERED_MS);
  }

  // Does the device say so by now?
  private look(): void {
    const entity = this.store.getEntity(this.entityId);
    if (entity && this.spec?.done?.(entity)) this.finish({ phase: 'confirmed' }, CONFIRMED_MS);
  }

  private timedOut(): void {
    const entity = this.store.getEntity(this.entityId);
    // A number may come back rounded or held to the device's own limits. It did
    // answer, so take what it says and do not call it a failure.
    if (typeof this.spec?.value === 'number' && entity && entity.last_updated !== this.updatedAtSend) {
      this.settle();
      return;
    }
    this.fail('No response');
  }

  private fail(reason: string): void {
    const spec = this.spec;
    this.finish({ phase: 'failed', reason }, FAILED_MS);
    if (spec) this.tell(reason, spec);
  }

  private tell(reason: string, spec: CommandSpec): void {
    const name = this.store.getEntity(this.entityId)?.attributes.friendly_name;
    pushToast({
      kind: 'error',
      title: typeof name === 'string' ? name : this.entityId,
      detail: spec.says ? `${spec.says}: ${reason}` : reason,
      action: { label: 'Retry', run: () => this.send(spec) },
      durationMs: 60_000,
    });
  }

  // Show the outcome for a moment, then nothing.
  private finish(view: CommandView, ms: number): void {
    this.clear();
    this.show(view);
    this.later(ms, () => this.show(IDLE));
  }

  private settle(): void {
    this.clear();
    this.show(IDLE);
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.offEntity?.();
    this.offEntity = null;
    this.spec = null;
    this.target = null;
  }

  private later(ms: number, run: () => void): void {
    this.timers.push(setTimeout(run, ms));
  }

  private show(view: CommandView): void {
    if (view === this.view) return;
    this.view = view;
    for (const listener of [...this.listeners]) listener();
  }
}
