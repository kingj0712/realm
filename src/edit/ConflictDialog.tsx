import { useId, useRef, useState, type FC } from 'react';
import { ModalPortal } from '../components/ModalPortal';
import { useDialog } from '../components/useDialog';
import { dashboardSync, useDashboard, useSyncState, type DashboardState } from '../state';
import { differences, shortList } from './compareDashboards';

// What picking a version means: what was done to it since the two parted, or,
// when that is not known any more, what it has that the other one has not.
function describe(version: DashboardState | null, other: DashboardState | null): string[] {
  const base = dashboardSync.engine.base();
  if (!version) return [];
  if (base) return shortList(differences(base, version, 'since'));
  return other ? shortList(differences(other, version, 'against')) : [];
}

const Differences: FC<{ lines: string[] }> = ({ lines }) =>
  lines.map((line) => (
    <span key={line} className="conflict-choice__difference">
      {line}
    </span>
  ));

// When the question is asked. By itself as soon as nobody is editing: after
// Done, or right after a reload with old unsent edits. While someone is
// editing it waits behind the bar's button, because a dialog that opens
// between two keystrokes takes the second one.
export function useConflictDialog(): { isOpen: boolean; open: () => void; later: () => void } {
  const inConflict = useSyncState((s) => s.phase === 'conflict' || s.resolving);
  const theirRevision = useSyncState((s) => s.theirRevision);
  const isEditing = useDashboard((s) => s.isEditing);
  // The answer belongs to one version of theirs. The next one asks again.
  const [answer, setAnswer] = useState<{ to: number | null; open: boolean } | null>(null);
  const wanted = answer && answer.to === theirRevision ? answer.open : !isEditing;
  return {
    isOpen: inConflict && wanted,
    open: () => setAnswer({ to: theirRevision, open: true }),
    // While editing, "later" means after Done, so there is nothing to remember.
    later: () => setAnswer(isEditing ? null : { to: theirRevision, open: false }),
  };
}

export const ConflictDialog: FC<{ onLater: () => void }> = ({ onLater }) => {
  const { engine } = dashboardSync;
  const resolving = useSyncState((s) => s.resolving);
  // Again when yet another version comes in while this is open.
  useSyncState((s) => s.theirRevision);
  const titleId = useId();
  const textId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // It opens by itself after Done, and then what had the focus is gone. The bar's
  // button is the way back to this question, and once it is answered there is
  // only the edit button.
  const onKeyDown = useDialog(ref, onLater, ['.storage-bar button', '.shell__edit-toggle']);
  const mine = engine.document();
  const theirs = engine.waiting();

  return (
    <ModalPortal>
      <div className="tile-modal-backdrop">
        <div
          ref={ref}
          className="tile-modal conflict-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={textId}
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          <h2 id={titleId} className="conflict-dialog__title">
            Two versions of this dashboard
          </h2>
          <p id={textId} className="conflict-dialog__text">
            It was changed on another device while this one had changes that were not saved. Pick the version
            every device should show.
          </p>
          <div className="conflict-dialog__choices">
            <button
              type="button"
              className="conflict-choice"
              disabled={resolving}
              onClick={() => void engine.resolveConflict('theirs')}
            >
              <span className="conflict-choice__title">Use the other version</span>
              <Differences lines={describe(theirs, mine)} />
              <span className="conflict-choice__text">Yours is kept in Snapshots.</span>
            </button>
            <button
              type="button"
              className="conflict-choice"
              disabled={resolving}
              onClick={() => void engine.resolveConflict('mine')}
            >
              <span className="conflict-choice__title">Keep mine</span>
              <Differences lines={describe(mine, theirs)} />
              <span className="conflict-choice__text">The other one is kept in Snapshots.</span>
            </button>
          </div>
          <button type="button" className="storage-btn storage-btn--quiet" onClick={onLater}>
            Decide later
          </button>
        </div>
      </div>
    </ModalPortal>
  );
};
