import type { FC, ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { mdiPencil, mdiPencilOff } from '@mdi/js';
import { Icon } from './Icon';
import { useDashboard, useDashboardActions, useSyncState } from '../state';

interface ShellProps {
  children: ReactNode;
}

const EditToggle: FC = () => {
  // Not offered to someone who may not change the dashboard, and not before
  // there is one. The button below creates the dashboard store, and the store
  // has to wait until it is known where to load from.
  const offered = useSyncState((s) => s.ready && s.canEdit);
  return offered ? <EditButton /> : null;
};

const EditButton: FC = () => {
  const isEditing = useDashboard((s) => s.isEditing);
  const { setEditing } = useDashboardActions();
  const location = useLocation();
  // Only show the edit toggle on the overview route (the only config-driven page right now).
  if (location.pathname !== '/' && location.pathname !== '') return null;
  return (
    <button
      type="button"
      className={`shell__edit-toggle${isEditing ? ' shell__edit-toggle--active' : ''}`}
      onClick={() => setEditing(!isEditing)}
      aria-label={isEditing ? 'exit edit mode' : 'enter edit mode'}
      title={isEditing ? 'Exit edit mode' : 'Edit layout'}
    >
      <Icon path={isEditing ? mdiPencilOff : mdiPencil} size={14} />
    </button>
  );
};

// Only a shared dashboard knows about the connection. Everything else says
// online, as it always has.
const ConnectionStatus: FC = () => {
  const offline = useSyncState((s) => s.shared && s.problem === 'offline');
  return (
    <span className="shell__status">
      <span className={`shell__dot${offline ? ' shell__dot--offline' : ''}`} aria-hidden />
      {offline ? 'offline' : 'online'}
    </span>
  );
};

export const Shell: FC<ShellProps> = ({ children }) => (
  <div className="shell">
    <header className="shell__header">
      <span className="shell__mark">REALM</span>
      <nav className="shell__nav">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `shell__nav-link${isActive ? ' shell__nav-link--active' : ''}`}
        >
          Overview
        </NavLink>
        <NavLink
          to="/components"
          className={({ isActive }) => `shell__nav-link${isActive ? ' shell__nav-link--active' : ''}`}
        >
          Components
        </NavLink>
      </nav>
      <EditToggle />
      <ConnectionStatus />
    </header>
    <main className="shell__main">{children}</main>
  </div>
);
