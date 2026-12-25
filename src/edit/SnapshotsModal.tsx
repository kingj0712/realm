import { useMemo, useState, type FC } from 'react';
import { TileModal } from '../components/tiles/TileModal';
import {
  dashboardSync,
  serialize,
  useDashboard,
  useDashboardActions,
  useSyncState,
  useTabs,
  type BrowserCopy,
  type LayoutSnapshot,
} from '../state';

interface SnapshotsModalProps {
  open: boolean;
  onClose: () => void;
}

function download(name: string, state: LayoutSnapshot['state']): void {
  const blob = new Blob([serialize(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'snapshot';
  const link = document.createElement('a');
  link.href = url;
  link.download = `realm-snapshot-${slug}.json`;
  link.click();
  URL.revokeObjectURL(url);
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

// Named snapshots manager. Sits alongside the file EXPORT/IMPORT buttons in
// EditModeBanner: snapshots are for quick "save before I try this" rollbacks.
// They are kept where the dashboard is kept, in Home Assistant or, without the
// integration, in this browser.
export const SnapshotsModal: FC<SnapshotsModalProps> = ({ open, onClose }) => {
  const snapshots = useDashboard((s) => s.snapshots);
  const tabs = useTabs();
  const shared = useSyncState((s) => s.shared);
  const { saveSnapshot, restoreSnapshot, renameSnapshot, deleteSnapshot } = useDashboardActions();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!open) return null;

  const onSave = () => {
    const trimmed = newName.trim();
    saveSnapshot(trimmed || `Snapshot ${new Date().toLocaleString()}`);
    setNewName('');
  };

  const beginRename = (snap: LayoutSnapshot) => {
    setEditingId(snap.id);
    setEditName(snap.name);
  };
  const commitRename = () => {
    if (editingId) renameSnapshot(editingId, editName.trim() || 'Untitled snapshot');
    setEditingId(null);
    setEditName('');
  };

  return (
    <TileModal
      title="Layout Snapshots"
      subtitle={`${tabs.length} tab${tabs.length === 1 ? '' : 's'} in current layout`}
      onClose={onClose}
      size="lg"
    >
      <div className={`snap-modal${shared ? ' snap-modal--shared' : ''}`}>
        <div className="snap-modal__hint">
          {shared
            ? 'Snapshots are saved in Home Assistant, next to your dashboard. You can restore them on any device.'
            : 'Snapshots save your current dashboard locally. Quick rollback for "let me try something new". Your file EXPORT button is still the way to share across devices.'}
        </div>

        <div className="snap-modal__save">
          <input
            type="text"
            className="snap-modal__input"
            placeholder="Snapshot name (optional)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSave();
            }}
          />
          <button type="button" className="snap-modal__btn snap-modal__btn--primary" onClick={onSave}>
            SAVE CURRENT LAYOUT
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="snap-modal__empty">No snapshots yet. Save one to start a rollback history.</div>
        ) : (
          <div className="snap-modal__list">
            {snapshots.map((snap) => {
              const isEditing = editingId === snap.id;
              const isConfirmRestore = confirmRestoreId === snap.id;
              const isConfirmDelete = confirmDeleteId === snap.id;
              return (
                <div key={snap.id} className="snap-row">
                  <div className="snap-row__head">
                    {isEditing ? (
                      <input
                        type="text"
                        className="snap-modal__input"
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') {
                            setEditingId(null);
                            setEditName('');
                          }
                        }}
                      />
                    ) : (
                      <div className="snap-row__title">{snap.name}</div>
                    )}
                    <div className="snap-row__meta">
                      <span className="snap-row__date">{formatDate(snap.createdAt)}</span>
                      <span className="snap-row__count">{countTabs(snap.state)}</span>
                    </div>
                  </div>
                  <div className="snap-row__actions">
                    {isConfirmRestore ? (
                      <>
                        <span className="snap-row__confirm-text">
                          Restore? Current layout will be replaced.
                        </span>
                        <button
                          type="button"
                          className="snap-modal__btn snap-modal__btn--primary"
                          onClick={() => {
                            setConfirmRestoreId(null);
                            try {
                              restoreSnapshot(snap.id);
                              onClose();
                            } catch (e) {
                              window.alert(
                                e instanceof Error ? e.message : 'Could not restore this snapshot.',
                              );
                            }
                          }}
                        >
                          YES, RESTORE
                        </button>
                        <button
                          type="button"
                          className="snap-modal__btn"
                          onClick={() => setConfirmRestoreId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : isConfirmDelete ? (
                      <>
                        <span className="snap-row__confirm-text">Delete forever?</span>
                        <button
                          type="button"
                          className="snap-modal__btn snap-modal__btn--danger"
                          onClick={() => {
                            deleteSnapshot(snap.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          YES, DELETE
                        </button>
                        <button
                          type="button"
                          className="snap-modal__btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="snap-modal__btn snap-modal__btn--primary"
                          onClick={() => setConfirmRestoreId(snap.id)}
                        >
                          Restore
                        </button>
                        <button type="button" className="snap-modal__btn" onClick={() => beginRename(snap)}>
                          Rename
                        </button>
                        <button
                          type="button"
                          className="snap-modal__btn"
                          onClick={() => download(snap.name, snap.state)}
                        >
                          Export
                        </button>
                        <button
                          type="button"
                          className="snap-modal__btn snap-modal__btn--danger-ghost"
                          onClick={() => setConfirmDeleteId(snap.id)}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {shared && <OnlyInThisBrowser shared={snapshots} onRestored={onClose} />}
      </div>
    </TileModal>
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
  const copies = useMemo(() => dashboardSync.browserCopies(shared), [shared]);
  if (copies.length === 0) return null;
  return (
    <section aria-labelledby="snap-browser-copies">
      <h3 id="snap-browser-copies" className="snap-modal__group">
        Only in this browser
      </h3>
      <div className="snap-modal__list snap-modal__list--copies">
        {copies.map((copy) => (
          <BrowserCopyRow key={copy.id} copy={copy} onRestored={onRestored} />
        ))}
      </div>
    </section>
  );
};

const BrowserCopyRow: FC<{ copy: BrowserCopy; onRestored: () => void }> = ({ copy, onRestored }) => {
  const { restoreVersion } = useDashboardActions();
  const [confirming, setConfirming] = useState(false);

  const restore = () => {
    try {
      restoreVersion(copy.state);
      onRestored();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Could not restore this version.');
    }
  };

  return (
    <div className="snap-row" data-testid="browser-copy">
      <div className="snap-row__head">
        <div className="snap-row__title">{copy.name}</div>
        <div className="snap-row__meta">
          {copy.createdAt && <span className="snap-row__date">{formatDate(copy.createdAt)}</span>}
          <span className="snap-row__count">{countTabs(copy.state)}</span>
        </div>
      </div>
      <div className="snap-row__actions">
        {confirming ? (
          <>
            <span className="snap-row__confirm-text">
              Restore? It replaces the current dashboard on every device.
            </span>
            <button type="button" className="snap-modal__btn snap-modal__btn--primary" onClick={restore}>
              Yes, restore
            </button>
            <button type="button" className="snap-modal__btn" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="snap-modal__btn snap-modal__btn--primary"
              onClick={() => setConfirming(true)}
              aria-label={`Restore ${copy.name}`}
            >
              Restore
            </button>
            <button
              type="button"
              className="snap-modal__btn"
              onClick={() => download(copy.name, copy.state)}
              aria-label={`Export ${copy.name}`}
            >
              Export
            </button>
          </>
        )}
      </div>
    </div>
  );
};
