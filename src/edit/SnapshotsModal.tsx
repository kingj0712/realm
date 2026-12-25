import { useMemo, useState, type FC } from 'react';
import { TileModal } from '../components/tiles/TileModal';
import { pushToast } from '../components/toasts';
import {
  dashboardSync,
  useDashboard,
  useDashboardActions,
  useSyncState,
  type LayoutSnapshot,
} from '../state';
import { downloadDashboard } from './download';
import { restoreQuestion } from './storageCopy';

interface SnapshotsModalProps {
  open: boolean;
  onClose: () => void;
}

const formatDate = (iso: string) => {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
};

const countTabs = (state: LayoutSnapshot['state']) => {
  const n = state.tabs?.length ?? 0;
  return `${n} tab${n === 1 ? '' : 's'}`;
};

// Going back: saved versions of the whole dashboard. They are kept where the dashboard is
// kept, in Home Assistant or, without the integration, in this browser.
export const SnapshotsModal: FC<SnapshotsModalProps> = ({ open, onClose }) => {
  const snapshots = useDashboard((s) => s.snapshots);
  const shared = useSyncState((s) => s.shared);
  const { saveSnapshot, restoreSnapshot, renameSnapshot, deleteSnapshot } = useDashboardActions();
  const [newName, setNewName] = useState('');

  if (!open) return null;

  const onSave = () => {
    saveSnapshot(newName.trim() || 'Snapshot');
    setNewName('');
  };

  return (
    <TileModal title="Snapshots" onClose={onClose} size="lg">
      <p className="ed-note">
        {shared
          ? 'Saved versions of the whole dashboard. They are kept in Home Assistant, and you can go back to one on any device.'
          : 'Saved versions of the whole dashboard, kept in this browser. For another device, export the dashboard and import it there.'}{' '}
        Realm saves one by itself before you change anything, and keeps the last five of those.
      </p>
      <div className="snap-save">
        <input
          type="text"
          className="ed-input"
          placeholder="Name of the snapshot"
          aria-label="Name of the new snapshot"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSave();
          }}
        />
        <button type="button" className="btn" onClick={onSave}>
          Save a snapshot
        </button>
      </div>
      {snapshots.length === 0 ? (
        <p className="ed-empty">No snapshots yet.</p>
      ) : (
        <ul className="ed-rows">
          {snapshots.map((snap) => (
            <SnapshotRow
              key={snap.id}
              version={snap}
              shared={shared}
              onRestore={() => restoreSnapshot(snap.id)}
              onClose={onClose}
              onRename={(name) => renameSnapshot(snap.id, name)}
              onDelete={() => deleteSnapshot(snap.id)}
            />
          ))}
        </ul>
      )}
      {shared && <OnlyInThisBrowser shared={snapshots} onRestored={onClose} />}
    </TileModal>
  );
};

interface SnapshotRowProps {
  version: Pick<LayoutSnapshot, 'name' | 'state'> & { createdAt: string | null };
  shared: boolean;
  onRestore: () => void;
  onClose: () => void;
  // Left out for a copy that is only in this browser: it is not in the list that can be
  // changed.
  onRename?: (name: string) => void;
  onDelete?: () => void;
  testId?: string;
}

const SnapshotRow: FC<SnapshotRowProps> = ({
  version,
  shared,
  onRestore,
  onClose,
  onRename,
  onDelete,
  testId,
}) => {
  const { name, state, createdAt } = version;
  const [asks, setAsks] = useState<'restore' | 'delete' | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const isRenaming = draft !== null;

  const commit = () => {
    if (isRenaming) onRename?.(draft.trim() || name);
    setDraft(null);
  };
  const restore = () => {
    setAsks(null);
    try {
      onRestore();
      onClose();
    } catch (e) {
      pushToast({
        kind: 'error',
        title: 'Nothing was restored',
        detail: e instanceof Error ? e.message : 'Realm cannot read this snapshot.',
        durationMs: 8000,
      });
    }
  };
  const button = (label: string, run: () => void, primary = false, named = true) => (
    <button
      type="button"
      className={`btn${primary ? ' btn--primary' : ''}`}
      onClick={run}
      aria-label={named ? `${label} ${name}` : undefined}
    >
      {label}
    </button>
  );

  return (
    <li className="ed-row snap-row" data-testid={testId}>
      <div className="ed-row__text">
        {isRenaming ? (
          <input
            type="text"
            className="ed-input"
            autoFocus
            value={draft}
            aria-label="New name"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') {
                // Only the name: without this the window would close as well.
                e.nativeEvent.stopPropagation();
                setDraft(null);
              }
            }}
          />
        ) : (
          <div className="ed-row__title snap-row__title">{name}</div>
        )}
        <div className="ed-row__meta">
          {createdAt && `${formatDate(createdAt)}, `}
          {countTabs(state)}
        </div>
      </div>
      <div className="snap-row__actions">
        {asks === null && (
          <>
            {button('Restore', () => setAsks('restore'))}
            {onRename && button('Rename', () => setDraft(name))}
            {button('Export', () => downloadDashboard(name, state))}
            {onDelete && button('Delete', () => setAsks('delete'))}
          </>
        )}
        {asks === 'restore' && (
          <>
            <span className="snap-row__confirm-text">{restoreQuestion(shared)}</span>
            {button('Yes, restore', restore, true, false)}
            {button('Cancel', () => setAsks(null), false, false)}
          </>
        )}
        {asks === 'delete' && (
          <>
            <span className="snap-row__confirm-text">Delete for good?</span>
            {button('Yes, delete', () => onDelete?.(), true, false)}
            {button('Cancel', () => setAsks(null), false, false)}
          </>
        )}
      </div>
    </li>
  );
};

// What this browser still has from before the dashboard moved to Home
// Assistant, and copies that could not be sent there. Nothing here is deleted
// by the move or later, so these rows can only be restored or exported.
// `shared` is Home Assistant's list, to leave out what made it there after all.
const OnlyInThisBrowser: FC<{ shared: LayoutSnapshot[]; onRestored: () => void }> = ({
  shared,
  onRestored,
}) => {
  const { restoreVersion } = useDashboardActions();
  const copies = useMemo(() => dashboardSync.browserCopies(shared), [shared]);
  if (copies.length === 0) return null;
  return (
    <section className="snap-copies" aria-labelledby="snap-browser-copies">
      <h3 id="snap-browser-copies" className="ed-group">
        Only in this browser
      </h3>
      <ul className="ed-rows">
        {copies.map((copy) => (
          <SnapshotRow
            key={copy.id}
            version={copy}
            shared
            testId="browser-copy"
            onClose={onRestored}
            onRestore={() => {
              restoreVersion(copy.state);
              // Whoever restores something from this list has found it, so the message
              // that says where it is can go.
              dashboardSync.engine.dismissSwapped();
            }}
          />
        ))}
      </ul>
    </section>
  );
};
