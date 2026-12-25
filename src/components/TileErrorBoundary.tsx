import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  tileType: string;
  // The pane's settings. When they change, whatever was wrong may be put right.
  settings?: unknown;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

// A pane that cannot be drawn (a limit without a number, an attribute that is missing) does
// not take the page down with it. It says so in its own place. What can be done about it is
// where it is for every pane: its settings and Delete.
// It also tries again by itself. The cause is as often one bad push from Home
// Assistant (a null in a list of events), and on a wall screen there is nobody to
// press the button when the next one is fine.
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
      // Dashed like every pane that waits for its owner. Not red: that means "act now"
      // about the house, and this is about the dashboard.
      <div className="tile tile--setup tile-error">
        <div className="tile__header">
          <span className="tile__label-group">
            <span className="tile__label">Cannot be shown</span>
          </span>
        </div>
        <div className="tile__body">
          <p className="tile-error__msg">{error.message || 'Unknown error'}</p>
          <button type="button" className="btn" onClick={this.reset}>
            Try again
          </button>
        </div>
      </div>
    );
  }
}
