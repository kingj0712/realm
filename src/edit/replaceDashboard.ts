// Reset and Import: one dashboard in the place of another, everywhere at once
// when it is shared. So both ask first, keep what was there, and offer Undo in
// a toast, which a phone needs because it has no Ctrl+Z.

import { pushToast } from '../components/toasts';
import { dashboardSync, getDashboardStore } from '../state';
import { replacement } from './storageCopy';

export function replaceDashboard(what: 'reset' | 'import', run: () => void): void {
  const { shared } = dashboardSync.engine.getState();
  const { question, snapshot, done } = replacement(what, shared);
  if (question && !window.confirm(question)) return;
  const store = getDashboardStore();
  const before = store.getState().history.present;
  // Before the snapshot, because it throws on a damaged file and then nothing was
  // replaced. The snapshot still reaches Home Assistant first: an edit waits a
  // second before it is sent.
  run();
  if (snapshot) store.getState().actions.saveSnapshot(snapshot, before);
  const after = store.getState().history.present;
  pushToast({
    ...done,
    action: {
      label: 'Undo',
      run: () => {
        const now = store.getState();
        // Looking at another tab is not a change. Anything else is, and then
        // this would undo that instead.
        if (now.history.present.tabs === after.tabs) now.actions.undo();
      },
    },
  });
}
