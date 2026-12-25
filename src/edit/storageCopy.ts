// Every word the UI says about where the dashboard is saved, in one place.
// Pure, so the wording for each state can be read (and tested) as a table.

import type { ToastRequest } from '../components/toasts';
import type { SyncNotice, SyncProblem, SyncState } from '../state/sync/engine';
import type { Question } from './ui/ask';

export interface SaveStatus {
  kind: 'saved' | 'busy' | 'problem' | 'view-only';
  label: string;
  // Why, for the states that need a reason.
  detail?: string;
}

// For the status line in the dock. It is one line of about 245px, and what
// does not fit is cut off at the end, which is the half that helps. So these are
// short. tests/storage.spec.ts measures every one of them.
const REASONS: Record<SyncProblem, string> = {
  offline: 'no connection to Home Assistant',
  missing: 'Realm is off in Home Assistant',
  'no-answer': 'Home Assistant is not answering',
  'not-written': 'could not be written, retrying',
  outdated: 'reload to update Realm',
  'too-large': 'the dashboard is larger than 2 MB',
  invalid: 'Home Assistant did not accept it',
};

// The same for the bar, which has the room.
const LONG_REASONS: Record<SyncProblem, string> = {
  offline: 'there is no connection to Home Assistant',
  missing: 'Realm is not running in Home Assistant',
  'no-answer': 'Home Assistant is not answering',
  'not-written': 'Home Assistant could not write them',
  outdated: 'this screen runs an older Realm',
  'too-large': 'the dashboard is larger than 2 MB',
  invalid: 'Home Assistant did not accept them',
};
// The same document would only be refused again.
const FINAL: ReadonlySet<SyncProblem> = new Set(['too-large', 'invalid']);

// What the dock says. Null when the dashboard lives in this browser:
// that is how Realm has always worked, and it has nothing to report.
export function saveStatus(state: SyncState): SaveStatus | null {
  const { phase, unsaved, problem, keepsEdits } = state;
  const notSaved = (reason?: string): SaveStatus => ({
    kind: 'problem',
    label: 'Not saved yet',
    // They are only in memory. What to do about that matters more than why.
    detail: keepsEdits ? reason : 'keep this page open',
  });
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
      // The bar right under it says why, and has the button.
      return { kind: 'problem', label: 'Not saved yet' };
    case 'offline':
      if (unsaved) return notSaved(REASONS[problem ?? 'offline']);
      return {
        kind: 'problem',
        label: 'Offline',
        detail: keepsEdits ? 'changes will wait on this device' : 'changes cannot wait on this device',
      };
    case 'connecting':
      return unsaved ? notSaved('connecting to Home Assistant') : { kind: 'busy', label: 'Connecting' };
    case 'dirty':
      // The pause before a save is not worth a word of its own.
      return problem ? notSaved(REASONS[problem]) : { kind: 'busy', label: 'Saving' };
    case 'saving':
      return { kind: 'busy', label: 'Saving' };
    case 'saved':
      return { kind: 'saved', label: 'Saved' };
  }
}

export type StorageAction = 'move' | 'show-newer' | 'choose' | 'reload' | 'snapshots' | 'export';

export interface StorageMessage {
  text: string;
  // Left out when there is nothing to do but wait.
  action?: StorageAction;
  button?: string;
  // It stays until somebody has read it, so it needs a way to be put away.
  canDismiss?: boolean;
  // Above the tabs, where it takes room. Only for the offer to move this
  // browser's dashboard, which is there from the first paint: everything else
  // would move the panes under somebody's finger.
  inPage?: boolean;
  // Only worth saying when it lasts.
  late?: boolean;
}

// The slim bar. At most one thing at a time, the most pressing one first.
export function storageMessage(state: SyncState, isEditing: boolean): StorageMessage | null {
  const { problem } = state;
  if (state.phase === 'conflict') {
    return {
      text: 'This dashboard was also changed on another device. Your changes are not saved yet.',
      action: 'choose',
      button: 'Choose',
    };
  }
  if (state.sharedWaiting) {
    return {
      text: 'Another dashboard is now saved in Home Assistant for every device. Yours stays in this browser.',
      action: 'show-newer',
      button: 'Show the shared one',
    };
  }
  if (state.newerWaiting) {
    return {
      text: 'This dashboard was changed on another device.',
      action: 'show-newer',
      button: 'Show it',
    };
  }
  if (state.moving) {
    let text = 'Saving in Home Assistant';
    if (problem === 'offline') {
      text = 'This dashboard will be saved in Home Assistant when the connection is back.';
    } else if (problem) {
      text = 'This dashboard will be saved as soon as Home Assistant answers.';
    }
    return { text, inPage: !state.shared };
  }
  if (state.canMove) {
    return {
      text: 'This dashboard is saved in this browser only. Save it in Home Assistant to show it on every device.',
      action: 'move',
      button: 'Save in Home Assistant',
      // Shared already: Home Assistant has lost it, which can happen any time.
      inPage: !state.shared,
    };
  }
  if (problem === 'outdated') {
    return {
      text: 'This screen runs an older Realm than the one that saved this dashboard.',
      action: 'reload',
      button: 'Reload',
    };
  }
  // In edit mode the dock says it. After Done nothing else would, and the new
  // version is on screen as if it were everybody's.
  if (!isEditing && state.unsaved && problem) {
    const reason = LONG_REASONS[problem];
    const text = FINAL.has(problem)
      ? `Your last changes are not saved: ${reason}. Realm tries again after the next change.`
      : `Your last changes are not saved yet: ${reason}.`;
    return { text: state.keepsEdits ? text : `${text} Keep this page open, or they are lost.`, late: true };
  }
  if (state.swapped) {
    return {
      text: 'Realm now shows the dashboard shared by every device. Yours is kept in this browser.',
      ...(state.canEdit
        ? { action: 'snapshots', button: 'Open Snapshots' }
        : { action: 'export', button: 'Export yours' }),
      canDismiss: true,
    };
  }
  return null;
}

// ---- putting another dashboard in the place of this one ----
// Said the same way wherever it can be done: Reset, Import and Snapshots.
const EVERY_DEVICE = 'This replaces the dashboard on every device.';

export function restoreQuestion(shared: boolean): string {
  return shared ? `Restore? ${EVERY_DEVICE}` : 'Restore? The dashboard you have now is replaced.';
}

export interface Replacement {
  // Null: not asked. An import into this browser alone never was, picking the
  // file is enough of an answer. A snapshot asks in its own row (restoreQuestion).
  question: Question | null;
  // The snapshot that is saved first.
  snapshot: string;
  done: ToastRequest;
}

// `now`: what is there to lose, in the words of a person who is about to.
export function replacement(
  what: 'reset' | 'import' | 'restore',
  shared: boolean,
  now: { tabs: number; panes: number },
): Replacement {
  const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const snapshot = `Before ${what}`;
  const title = {
    reset: 'Dashboard reset',
    import: 'Dashboard imported',
    restore: 'Snapshot restored',
  }[what];
  const here = `${some(now.tabs, 'tab')} with ${some(now.panes, 'pane')}`;
  const kept = 'A snapshot of the current one is saved first.';
  const question: Question =
    what === 'reset'
      ? {
          title: 'Reset the dashboard?',
          text: `It goes back to the tabs Realm comes with. What is here now goes: ${here}. ${shared ? `${EVERY_DEVICE} ` : ''}${kept}`,
          yes: 'Reset dashboard',
          no: 'Keep mine',
        }
      : {
          title: 'Import this file?',
          text: `What is here now goes: ${here}. ${EVERY_DEVICE} ${kept}`,
          yes: 'Import',
          no: 'Keep mine',
        };
  return {
    question: what === 'restore' || (what === 'import' && !shared) ? null : question,
    snapshot,
    done: {
      kind: 'info',
      title,
      detail: `The one before is in Snapshots: "${snapshot}".`,
      // Longer than after a deleted pane. There is more to look at before anyone
      // knows whether they wanted this.
      durationMs: 12_000,
    },
  };
}

// A page that is not the way somebody left it says why, and how to get the other one back.
export const repairedToast = (moved: number, snapshot: string): ToastRequest => ({
  kind: 'info',
  title: `${moved === 1 ? '1 pane was' : `${moved} panes were`} moved`,
  detail: `Panes lay over each other, or off the page. The dashboard as it was is in Snapshots: "${snapshot}".`,
  durationMs: 15_000,
});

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
