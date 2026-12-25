import { useEffect, useMemo, useState, type FC } from 'react';
import { mdiClose } from '@mdi/js';
import { Icon } from '../components/Icon';
import { dashboardSync, useDashboard, useSyncState } from '../state';
import { downloadDashboard } from './download';
import { storageMessage } from './storageCopy';

interface StorageBarProps {
  // 'page': in the flow above the tabs. 'toolbar': hanging from the edit
  // toolbar. 'screen': at the bottom of the screen, when there is no toolbar.
  // All three are always in the tree and at most one shows.
  place: 'page' | 'toolbar' | 'screen';
  onChoose: () => void;
  onOpenSnapshots: () => void;
}

// A save that is only slow should not make the bar come and go.
const LATE_MS = 3000;

// True once `on` has been true for a while without a break.
function useLasting(on: boolean, ms: number): boolean {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    const timer = window.setTimeout(() => setLasted(true), ms);
    return () => {
      window.clearTimeout(timer);
      setLasted(false);
    };
  }, [on, ms]);
  return on && lasted;
}

// The slim bar for what has to be said about storage outside the toolbar's one
// line, mostly things that need a decision.
//
// Notes to self on the places: what another device does can happen in the middle
// of a drag, or just when someone reaches for the garage door, and a bar that
// pushed the panes down then would move them under the finger. So it lies over
// the page. Only the offer to move the dashboard is there from the first paint,
// so it can sit in the flow, and it stays where it is when edit mode starts.
export const StorageBar: FC<StorageBarProps> = ({ place, onChoose, onOpenSnapshots }) => {
  const { engine, browserCopies } = dashboardSync;
  const state = useSyncState((s) => s);
  const isEditing = useDashboard((s) => s.isEditing);
  const { swapped } = state;
  // Looked up and not taken for granted: the message says that it is kept.
  const copy = useMemo(
    () => (swapped ? browserCopies([]).find(({ id }) => id === swapped) : undefined),
    [swapped, browserCopies],
  );
  const message = storageMessage(copy ? state : { ...state, swapped: null }, isEditing);
  const isLate = useLasting(message?.late === true, LATE_MS);
  if (!message || (message.late && !isLate)) return null;
  if (place !== (message.inPage ? 'page' : isEditing ? 'toolbar' : 'screen')) return null;

  const run =
    message.action &&
    {
      move: engine.moveToHomeAssistant,
      'show-newer': engine.showNewer,
      choose: onChoose,
      reload: () => window.location.reload(),
      snapshots: onOpenSnapshots,
      export: () => copy && downloadDashboard(copy.name, copy.state),
    }[message.action];

  const bar = (
    <div className={`storage-bar storage-bar--${place}`} data-testid="storage-bar">
      <span className="storage-bar__text" role="status">
        {message.text}
      </span>
      {run && (
        <button type="button" className="storage-btn" onClick={run}>
          {message.button}
        </button>
      )}
      {message.canDismiss && (
        <button
          type="button"
          className="storage-btn storage-btn--quiet storage-btn--icon"
          onClick={engine.dismissSwapped}
          aria-label="Dismiss"
        >
          <Icon path={mdiClose} size={20} />
        </button>
      )}
    </div>
  );
  return place === 'screen' ? <div className="storage-dock">{bar}</div> : bar;
};
