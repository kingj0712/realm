import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { mdiMenu, mdiPencil, mdiPencilOff } from '@mdi/js';
import { Icon } from './Icon';
import { toggleSidebar, useSidebarHidden } from '../hass/haSidebar';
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

// Without the integration nothing here knows about the connection, and it says
// online, as it always has.
const ConnectionStatus: FC = () => {
  const offline = useSyncState((s) => s.problem === 'offline');
  return (
    <span className={`shell__status${offline ? ' shell__status--offline' : ''}`}>
      <span className={`shell__dot${offline ? ' shell__dot--offline' : ''}`} aria-hidden />
      {offline ? 'offline' : 'online'}
    </span>
  );
};

const MenuButton: FC = () => {
  const offered = useSidebarHidden();
  if (!offered) return null;
  return (
    <button
      type="button"
      className="shell__menu"
      onClick={(e) => toggleSidebar(e.currentTarget)}
      aria-label="Home Assistant menu"
      title="Home Assistant menu"
    >
      <Icon path={mdiMenu} size={20} />
    </button>
  );
};

// Follows Home Assistant when it changes the address itself, which is what a
// press on Realm in its sidebar does. The router only hears of the browser's
// back and forward, so the Components page would stay under the address of the
// overview.
//
// Home Assistant says this for every page it opens. When it goes somewhere else
// Realm is still here for a moment, and must keep its hands off that address.
function useFollowAddress(): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const home = useRef(window.location.pathname);
  useEffect(() => {
    const follow = () => {
      const asked = window.location.hash.slice(1) || '/';
      if (window.location.pathname === home.current && asked !== pathname) navigate(asked, { replace: true });
    };
    window.addEventListener('location-changed', follow);
    return () => window.removeEventListener('location-changed', follow);
  }, [navigate, pathname]);
}

export const Shell: FC<ShellProps> = ({ children }) => {
  useFollowAddress();
  return (
    <div className="shell">
      <header className="shell__header">
        <MenuButton />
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
};
