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
// - One request per TOPIC is out, not one per device. There used to be one per
//   entity: picking a fan mode threw the setpoint away that the thermostat had
//   not reported yet, the pane went back to the old number, and the next press
//   counted on from there. A new command takes the place of the one on its own
//   topic (and of those it says it replaces) and leaves the others alone.
//   Nothing is ever blocked while one is out, Stop has to work.
import type { HassStore } from '../../hass';
import type { ServiceEvent } from '../../hass/HassStore';
import type { HassEntity } from '../../types';
import { pushToast } from '../toasts';
import { isKnownState } from './spells';

export type CommandPhase =
  | 'idle'
  | 'asked' // sent, under a second ago
  | 'pending' // a second later and nothing reported yet
  | 'confirmed' // the device did it, for the length of the green mark
  | 'delivered' // a scene or a script took the call. It never reports anything
  | 'failed'; // refused, or no answer

export type CommandSpec = CommandCall & CommandWords;

// Every request has words. A failure without them says "Living Room: No response" about a
// light, a thermostat and a speaker, and offers to send it again, whatever it was.
type CommandWords =
  // Shown under the hero until the device has done it: "Turning on", "Opening".
  | { says: string; what?: undefined }
  // For one whose control shows what is asked for by itself, a slider or a setpoint.
  // Only a failure says it: "Brightness 71%".
  | { says?: undefined; what: string };

interface CommandCall {
  domain: string;
  service: string;
  data?: Record<string, unknown>;
  // What it is about, when a device can be asked for more than one thing at a
  // time: 'setpoint', 'fan', one task of a list.
  topic?: string;
  // The other topics it settles as well. A light that is turned off will never
  // report the color it was asked for a second ago.
  replaces?: 'all' | readonly string[];
  // The value asked for, for a slider, a stepper or a set of options.
  value?: number | string;
  // Has the device done it? `before` is the entity as it was when this was sent.
  // Leave it out for something that has no state to report (a scene, a script, a
  // button): the pane then says Sent.
  done?: (entity: HassEntity, before?: HassEntity | null) => boolean;
  // In place of `done`, for what is not in the state of the entity: one task of a list,
  // a notification. `watch` says when something may have changed, and `done` is asked
  // again. A hook for live data has the first ready made (LiveSource in hass/live).
  follows?: { watch: (look: () => void) => () => void; done: () => boolean };
  // For a value the device may round, or hold to limits of its own: what it
  // reports about this topic. When the time is up and that has moved, it did
  // answer, and its answer stands.
  reads?: (entity: HassEntity) => unknown;
  timeoutMs?: number;
  // false = no Retry in the toast when it fails.
  retry?: boolean;
}

// One request that is out.
export interface CommandRequest {
  readonly topic: string;
  readonly value?: number | string;
  readonly pending: boolean;
}

export interface CommandView {
  // The latest news, for the frame of the pane.
  readonly phase: CommandPhase;
  // Set while that request is out (asked, pending).
  readonly says?: string;
  // Set while failed: one line, and what it was about.
  readonly reason?: string;
  readonly failed?: string;
  // Everything that is out, for the controls. Read it with the three below: a
  // control has to know its own request from the others.
  readonly requests?: readonly CommandRequest[];
}

const requestOn = (command: CommandView, topic: string) => command.requests?.find((r) => r.topic === topic);

// What was asked for on this topic and is not reported yet, for the `requested` of
// a control.
export function askedNumber(command: CommandView, topic: string): number | undefined {
  const value = requestOn(command, topic)?.value;
  return typeof value === 'number' ? value : undefined;
}
export function askedText(command: CommandView, topic: string): string | undefined {
  const value = requestOn(command, topic)?.value;
  return typeof value === 'string' ? value : undefined;
}
// Is it out at all? With a `value`, only that one. A button says so from the first frame.
export const isAsked = (command: CommandView, topic: string, value?: number | string): boolean => {
  const request = requestOn(command, topic);
  return request != null && (value === undefined || request.value === value);
};
// Has it been out for longer than a second? With a `value`, only that one: which of
// two buttons is waiting.
export function isPending(command: CommandView, topic: string, value?: number | string): boolean {
  const request = requestOn(command, topic);
  return request != null && request.pending && (value === undefined || request.value === value);
}

const PENDING_AFTER_MS = 1000;
const CONFIRMED_MS = 600;
const DELIVERED_MS = 2000;
const FAILED_MS = 10_000;
// How long the toast about a failure stays, and for as long the device is watched:
// a slow one that does it after all takes the toast down again.
const TOAST_MS = 60_000;

// How long a device gets to report. A garage door takes its time.
const TIMEOUT_MS = 10_000;
const SLOW: Record<string, number> = { cover: 60_000, valve: 60_000, lock: 45_000, vacuum: 45_000 };

const IDLE: CommandView = Object.freeze({ phase: 'idle' });
const MAIN = '';

const sentByPane = new WeakSet<object>();

// Is there a pane that reports on this call itself? Then it gets no toast.
export const answeredByPane = (event: ServiceEvent) => event.target != null && sentByPane.has(event.target);

// A request from the press until there is nothing left to say about it.
interface Flight {
  readonly spec: CommandSpec;
  readonly topic: string;
  readonly before: HassEntity | null;
  phase: CommandPhase;
  reason?: string;
  // Counts up with everything that is news. The pane shows the latest.
  news: number;
  // It has had its outcome, or something else was asked for since. An answer that
  // comes later (radio stacks give up after we do) is not told a second time.
  over: boolean;
  timers: ReturnType<typeof setTimeout>[];
  offReport: (() => void) | null;
  offToast: (() => void) | null;
}

export class CommandTracker {
  private view: CommandView = IDLE;
  private readonly flights = new Map<string, Flight>();
  private readonly listeners = new Set<() => void>();
  private count = 0;

  // An empty id for a command that is about the house and not about one device, such as
  // dismissing a notification. It goes out without a target.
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
      // a refusal is not lost (see answered).
      if (this.listeners.size === 0) {
        for (const flight of [...this.flights.values()]) this.forget(flight);
        this.show();
      }
    };
  };

  send = (spec: CommandSpec): void => {
    const topic = spec.topic ?? MAIN;
    for (const flight of [...this.flights.values()]) {
      const { replaces } = spec;
      if (flight.topic !== topic && replaces !== 'all' && !replaces?.includes(flight.topic)) continue;
      flight.over = true;
      // A Retry for something that has been asked for again, or no longer matters.
      flight.offToast?.();
      this.forget(flight);
    }

    const target = this.entityId ? { entity_id: this.entityId } : {};
    sentByPane.add(target);
    const flight: Flight = {
      spec,
      topic,
      before: this.store.getEntity(this.entityId),
      phase: 'asked',
      news: this.next(),
      over: false,
      timers: [],
      offReport: null,
      offToast: null,
    };
    this.flights.set(topic, flight);

    const offEvents = this.store.subscribeServiceEvents((event) => {
      if (event.target !== target) return;
      offEvents();
      this.answered(event, flight);
    });
    const look = () => this.look(flight);
    if (spec.follows) flight.offReport = spec.follows.watch(look);
    else if (spec.done) flight.offReport = this.store.subscribe(this.entityId, look);
    this.later(flight, PENDING_AFTER_MS, () => {
      flight.phase = 'pending';
      this.show();
    });
    this.later(flight, spec.timeoutMs ?? SLOW[spec.domain] ?? TIMEOUT_MS, () => this.timedOut(flight));
    // Before the call: the demo store has the light on by the time it returns.
    this.show();
    void this.store.callService(spec.domain, spec.service, spec.data, target);
  };

  private answered(event: ServiceEvent, flight: Flight): void {
    if (event.type !== 'success') {
      if (flight.over) return;
      const reason =
        event.type === 'no-handler' ? 'Could not be sent' : event.message || 'Refused by Home Assistant';
      this.fail(flight, reason);
      return;
    }
    // The pane went away, or the device reported while the call was still going.
    if (!this.isOut(flight) || flight.phase === 'confirmed') return;
    if (flight.spec.done || flight.spec.follows) this.look(flight);
    // Also after "No response": a script that took the call late did take it.
    else this.succeed(flight, 'delivered', DELIVERED_MS);
  }

  // Does the device say so by now?
  private look(flight: Flight): void {
    const { done, follows } = flight.spec;
    const entity = this.store.getEntity(this.entityId);
    // Dropping off the network is not turning on, and a list that is gone has no task
    // ticked off.
    if (this.entityId && (!entity || !isKnownState(entity.state))) return;
    if (follows ? !follows.done() : !entity || !done?.(entity, flight.before)) return;
    this.succeed(flight, 'confirmed', CONFIRMED_MS);
  }

  private timedOut(flight: Flight): void {
    const { spec, before } = flight;
    const entity = this.store.getEntity(this.entityId);
    if (
      spec.reads &&
      entity &&
      before &&
      isKnownState(entity.state) &&
      spec.reads(entity) !== spec.reads(before)
    ) {
      flight.over = true;
      this.forget(flight);
      this.show();
      return;
    }
    this.fail(flight, 'No response');
  }

  private fail(flight: Flight, reason: string): void {
    const { spec } = flight;
    flight.over = true;
    if (this.isOut(flight)) {
      this.clearTimers(flight);
      flight.phase = 'failed';
      flight.reason = reason;
      flight.news = this.next();
      this.later(flight, FAILED_MS, () => {
        flight.phase = 'idle';
        this.show();
      });
      // Not deaf yet: a lamp that comes on after eleven seconds is on.
      this.later(flight, TOAST_MS, () => this.forget(flight));
      this.show();
    }
    const name = this.store.getEntity(this.entityId)?.attributes.friendly_name;
    flight.offToast = pushToast({
      kind: 'error',
      title: typeof name === 'string' ? name : this.entityId || 'Home Assistant',
      detail: `${spec.says ?? spec.what}: ${reason}`,
      action: spec.retry === false ? undefined : { label: 'Retry', run: () => this.send(spec) },
      durationMs: TOAST_MS,
    });
  }

  // Show the good outcome for a moment, then nothing. It can come after the bad one:
  // then the toast that said so goes.
  private succeed(flight: Flight, phase: 'confirmed' | 'delivered', ms: number): void {
    const wasNews = flight.phase !== 'idle';
    flight.over = true;
    flight.offToast?.();
    this.forget(flight);
    // Long after the reason had left the pane, the toast was all there was.
    if (!wasNews) return;
    this.flights.set(flight.topic, flight);
    flight.phase = phase;
    flight.reason = undefined;
    flight.news = this.next();
    this.later(flight, ms, () => {
      this.forget(flight);
      this.show();
    });
    this.show();
  }

  private next(): number {
    this.count += 1;
    return this.count;
  }

  private isOut(flight: Flight): boolean {
    return this.flights.get(flight.topic) === flight;
  }

  private forget(flight: Flight): void {
    this.clearTimers(flight);
    flight.offReport?.();
    flight.offReport = null;
    if (this.isOut(flight)) this.flights.delete(flight.topic);
  }

  private clearTimers(flight: Flight): void {
    flight.timers.forEach(clearTimeout);
    flight.timers = [];
  }

  private later(flight: Flight, ms: number, run: () => void): void {
    flight.timers.push(setTimeout(run, ms));
  }

  private show(): void {
    const shown = [...this.flights.values()].filter((f) => f.phase !== 'idle');
    if (shown.length === 0) {
      if (this.view === IDLE) return;
      this.view = IDLE;
    } else {
      const latest = shown.reduce((a, b) => (b.news > a.news ? b : a));
      const out = shown.filter((f) => f.phase === 'asked' || f.phase === 'pending');
      this.view = {
        phase: latest.phase,
        ...(out.includes(latest) && latest.spec.says != null && { says: latest.spec.says }),
        ...(latest.reason != null && {
          reason: latest.reason,
          failed: latest.spec.says ?? latest.spec.what,
        }),
        ...(out.length > 0 && {
          requests: out.map(({ topic, spec, phase }) => ({
            topic,
            value: spec.value,
            pending: phase === 'pending',
          })),
        }),
      };
    }
    for (const listener of [...this.listeners]) listener();
  }
}
