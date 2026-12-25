// Every word the UI says about where the dashboard is saved, in one place.
// Pure, so the wording for each state can be read (and tested) as a table.

import type { ToastRequest } from '../components/toasts';
import type { SyncNotice, SyncProblem, SyncState } from '../state/sync/engine';

export interface SaveStatus {
  kind: 'saved' | 'busy' | 'problem' | 'view-only';
  label: string;
  // Why, for the states that need a reason.
  detail?: string;
}

const REASONS: Record<SyncProblem, string> = {
  offline: 'no connection to Home Assistant',
  missing: 'Realm is not running in Home Assistant',
  'no-answer': 'Home Assistant did not answer, trying again',
  'not-written': 'Home Assistant could not write it, trying again',
  outdated: 'this screen runs an older Realm, reload the page',
  'too-large': 'the dashboard is larger than 2 MB',
  invalid: 'Home Assistant did not accept it',
};

// What the edit toolbar says. Null when the dashboard lives in this browser:
// that is how Realm has always worked, and it has nothing to report.
export function saveStatus(state: SyncState): SaveStatus | null {
  const { phase, unsaved, problem } = state;
  switch (phase) {
    case 'local':
      return null;
    case 'view-only':
      return {
        kind: 'view-only',
        label: 'View only',
        detail: problem === 'outdated' ? REASONS.outdated : 'only administrators can change this dashboard',
      };
    case 'conflict':
      return { kind: 'problem', label: 'Not saved yet', detail: 'also changed on another device' };
    case 'offline':
      return unsaved
        ? { kind: 'problem', label: 'Not saved yet', detail: REASONS[problem ?? 'offline'] }
        : { kind: 'problem', label: 'Offline', detail: 'changes will wait on this device' };
    case 'connecting':
      return unsaved
        ? { kind: 'problem', label: 'Not saved yet', detail: 'connecting to Home Assistant' }
        : { kind: 'busy', label: 'Connecting' };
    case 'dirty':
      // The pause before a save is not worth a word of its own.
      return problem
        ? { kind: 'problem', label: 'Not saved yet', detail: REASONS[problem] }
        : { kind: 'busy', label: 'Saving' };
    case 'saving':
      return { kind: 'busy', label: 'Saving' };
    case 'saved':
      return { kind: 'saved', label: 'Saved' };
  }
}

export type StorageAction = 'move' | 'show-newer' | 'choose' | 'reload';

export interface StorageMessage {
  text: string;
  action: StorageAction;
  button: string;
}

// The slim bar. At most one thing at a time, and only things to act on.
// Losing the connection is not one: the edits wait and go out by themselves.
export function storageMessage(state: SyncState): StorageMessage | null {
  if (state.phase === 'conflict') {
    return {
      text: 'This dashboard was also changed on another device. Your changes are not saved yet.',
      action: 'choose',
      button: 'Choose',
    };
  }
  if (state.newerWaiting) {
    return {
      text: 'This dashboard was changed on another device.',
      action: 'show-newer',
      button: 'Show it',
    };
  }
  if (state.canMove) {
    return {
      text: 'This dashboard is saved in this browser only.',
      action: 'move',
      button: 'Save in Home Assistant',
    };
  }
  if (state.problem === 'outdated') {
    return {
      text: 'This screen runs an older Realm than the one that saved this dashboard.',
      action: 'reload',
      button: 'Reload',
    };
  }
  return null;
}

const CODE_REASONS: Partial<Record<string, string>> = {
  offline: 'There is no connection to Home Assistant.',
  timeout: 'Home Assistant did not answer.',
  missing: 'Realm is not running in Home Assistant.',
  too_many: 'Home Assistant already holds 50 snapshots. Delete one to make room.',
  too_large: 'It is larger than 2 MB.',
  write_failed: 'Home Assistant could not write it.',
  not_found: 'Someone else deleted it already.',
  unauthorized: 'Only administrators can do that.',
  'no-room': 'Neither Home Assistant nor this browser could store it.',
};
const reasonFor = (code: string): string => CODE_REASONS[code] ?? 'Home Assistant did not accept it.';

export function noticeToast(notice: SyncNotice): ToastRequest {
  switch (notice.type) {
    case 'moved':
      return {
        kind: 'success',
        title: 'Saved in Home Assistant',
        detail: 'Every device now shows this dashboard.',
        durationMs: 5000,
      };
    case 'not-moved':
      return {
        kind: 'error',
        title: 'Not saved in Home Assistant',
        detail: `${reasonFor(notice.code)} The dashboard is still in this browser.`,
        durationMs: 10_000,
      };
    case 'set-aside':
      return {
        kind: 'warn',
        title: 'Your last changes were not saved',
        detail: 'Only administrators can change this dashboard. A copy is kept in this browser.',
        durationMs: 10_000,
      };
    case 'snapshot-kept-here':
      return {
        kind: 'warn',
        title: 'Snapshot kept in this browser only',
        detail: reasonFor(notice.code),
        durationMs: 8000,
      };
    case 'snapshot-unchanged':
      return {
        kind: 'error',
        title: 'Snapshots not changed',
        detail: reasonFor(notice.code),
        durationMs: 8000,
      };
    case 'no-copy':
      return {
        kind: 'error',
        title: 'Nothing was changed',
        detail: 'The other version could not be kept. Try again when Home Assistant is back.',
        durationMs: 8000,
      };
  }
}
