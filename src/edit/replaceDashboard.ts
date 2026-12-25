// Reset, Import and going back to a snapshot: one dashboard in the place of another,
// everywhere at once when it is shared. So all of them ask first, keep what was there, and
// offer Undo in a toast, which a phone needs because it has no Ctrl+Z.
//
// Notes to self: restoring was the only one that kept nothing. The evening of work that was
// on the page was gone with the next reload, which takes the undo steps along.

import { pushToast } from '../components/toasts';
import { dashboardSync, getDashboardStore } from '../state';
import { withUndo } from './canvas/commands';
import { replacement } from './storageCopy';
import { ask } from './ui/ask';

export async function replaceDashboard(what: 'reset' | 'import' | 'restore', run: () => void): Promise<void> {
  const store = getDashboardStore();
  const { shared } = dashboardSync.engine.getState();
  const { tabs } = store.getState().history.present;
  const panes = tabs.reduce((sum, tab) => sum + tab.items.length, 0);
  const { question, snapshot, done } = replacement(what, shared, { tabs: tabs.length, panes });
  if (question && !(await ask(question))) return;
  // Read after the answer: while the question stood there, another device can have
  // changed it.
  const before = store.getState().history.present;
  // Before the snapshot, because it throws on a damaged file and then nothing was
  // replaced. The snapshot still reaches Home Assistant first: an edit waits a
  // second before it is sent.
  run();
  if (store.getState().history.present === before) {
    // An Undo here would take back whatever was done before that.
    pushToast({ kind: 'info', title: 'Nothing to change', detail: 'It is the dashboard you have now.' });
    return;
  }
  store.getState().actions.saveSnapshot(snapshot, before);
  withUndo(done);
}

// A file somebody picked.
export async function importDashboard(file: File): Promise<void> {
  try {
    const raw = await file.text();
    await replaceDashboard('import', () => getDashboardStore().getState().actions.importLayout(raw));
  } catch (e) {
    pushToast({
      kind: 'error',
      title: 'Nothing was imported',
      detail: e instanceof Error ? e.message : 'Realm cannot read this file.',
      durationMs: 8000,
    });
  }
}
