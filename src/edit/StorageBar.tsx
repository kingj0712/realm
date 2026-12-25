import type { FC } from 'react';
import { dashboardSync, useDashboard, useSyncState } from '../state';
import { storageMessage } from './storageCopy';

interface StorageBarProps {
  // 'page': in the flow above the tabs. 'toolbar': hanging from the edit
  // toolbar, over the panes. Both are always in the tree and at most one shows.
  place: 'page' | 'toolbar';
  onChoose: () => void;
}

// The slim bar for the few things about storage that need a decision.
//
// Notes to self on the two places: what another device does can happen in the
// middle of a drag, and a bar that pushed the panes down then would move them
// under the pointer. So while editing it lies over the page. The offer to move
// the dashboard is there from the first paint, so it can sit in the flow, and
// it stays where it is when edit mode starts.
export const StorageBar: FC<StorageBarProps> = ({ place, onChoose }) => {
  const message = storageMessage(useSyncState((s) => s));
  const isEditing = useDashboard((s) => s.isEditing);
  if (!message) return null;
  const inToolbar = isEditing && message.action !== 'move';
  if (inToolbar !== (place === 'toolbar')) return null;

  const { engine } = dashboardSync;
  const run = {
    move: engine.moveToHomeAssistant,
    'show-newer': engine.showNewer,
    choose: onChoose,
    reload: () => window.location.reload(),
  }[message.action];

  return (
    <div className={`storage-bar storage-bar--${place}`} data-testid="storage-bar">
      <span className="storage-bar__text" role="status">
        {message.text}
      </span>
      <button type="button" className="storage-btn" onClick={run}>
        {message.button}
      </button>
    </div>
  );
};
