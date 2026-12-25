import { Component, useEffect, useRef, useState, type ErrorInfo, type FC, type ReactNode } from 'react';
import { getDashboardStore, useCanEdit, useDashboard } from '../state';
import { leaveCanvas } from './canvas/canvasStore';
import { downloadDashboard } from './download';
import { SnapshotsModal } from './SnapshotsModal';

interface State {
  error: Error | null;
}

// Around the whole page, for what the boundary of a pane cannot catch.
//
// Notes to self: whatever a document has in it, there has to be a way out of it. Without this
// React takes everything away, a reload draws the same document again, and the snapshot from
// before the import can only be reached from a page that is not there.
export class PageErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[realm] The page could not be drawn:', error, info.componentStack);
    // It may have been the settings of one pane that did it, and those are not to open again.
    getDashboardStore().getState().actions.setEditing(false);
    leaveCanvas();
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <NoPage error={error} onRetry={() => this.setState({ error: null })} />;
  }
}

const NoPage: FC<{ error: Error; onRetry: () => void }> = ({ error, onRetry }) => {
  const canEdit = useCanEdit();
  const doc = useDashboard((s) => s.history.present);
  const [isOpen, setIsOpen] = useState(false);
  // Another one is there now: a snapshot, or somebody has put it right on another device.
  const failed = useRef(doc);
  useEffect(() => {
    if (doc !== failed.current) onRetry();
  }, [doc, onRetry]);
  return (
    <div className="start page-error" role="alert">
      <h1 className="start__title">This dashboard cannot be shown</h1>
      <p className="start__known">
        Something in it stops Realm. Nothing is lost
        {canEdit
          ? ': you can go back to a snapshot, or save the dashboard as a file.'
          : '. You can save it as a file.'}
      </p>
      <div className="page-error__ways">
        {canEdit && (
          <button type="button" className="btn btn--primary" onClick={() => setIsOpen(true)}>
            Open Snapshots
          </button>
        )}
        <button type="button" className="btn" onClick={() => downloadDashboard(doc)}>
          Export
        </button>
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      </div>
      <p className="page-error__why mono">{error.message}</p>
      <SnapshotsModal open={isOpen} onClose={() => setIsOpen(false)} />
    </div>
  );
};
