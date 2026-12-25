import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  tileType: string;
  isEditing: boolean;
  // The pane's settings. When they change, whatever was wrong may be put right.
  settings?: unknown;
  onSelect?: () => void;
  onDelete?: () => void;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

// Per-tile error boundary. A misconfigured tile (bad entity, malformed
// thresholds, missing attribute) should NOT blank the whole Overview. We
// catch the throw, render a SCADA-styled "render error" placeholder, and
// surface a Select/Delete action when edit mode is on.
// It also tries again by itself. The cause is as often one bad push from Home
// Assistant (a null in a list of events), and on a wall screen there is nobody to
// press RETRY when the next one is fine.
const RETRY_MS = 30_000;

export class TileErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private warned = '';

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Once per error, not twice a minute for as long as the page is open.
    if (this.warned !== error.message) {
      console.warn(`[realm] Tile render failed (${this.props.tileType}):`, error, info.componentStack);
      this.warned = error.message;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(this.reset, RETRY_MS);
  }

  componentDidUpdate(prev: Props): void {
    if (this.state.error && prev.settings !== this.props.settings) this.reset();
  }

  componentWillUnmount(): void {
    clearTimeout(this.timer);
  }

  private reset = () => this.setState({ error: null });

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      // Dashed like every pane that waits for its owner. Not tile--alarm: red
      // means "act now" about the house, and this is about the dashboard.
      <div className={`tile tile--setup tile-error${this.props.isEditing ? ' tile-error--editing' : ''}`}>
        <div className="tile__header">
          <span className="tile__label-group">
            <span className="tile__label">RENDER ERROR</span>
          </span>
          <span className="tile__meta">{this.props.tileType}</span>
        </div>
        <div className="tile__body">
          <div className="tile-error__msg">{error.message || 'Unknown error.'}</div>
          <div className="tile-error__actions">
            <button type="button" className="tile-error__btn" onClick={this.reset}>
              RETRY
            </button>
            {this.props.isEditing && this.props.onSelect && (
              <button type="button" className="tile-error__btn" onClick={this.props.onSelect}>
                EDIT PROPS
              </button>
            )}
            {this.props.isEditing && this.props.onDelete && (
              <button
                type="button"
                className="tile-error__btn tile-error__btn--danger"
                onClick={this.props.onDelete}
              >
                DELETE
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
