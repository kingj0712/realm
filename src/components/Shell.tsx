import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { mdiCheck, mdiMenu, mdiPencilOutline } from '@mdi/js';
import { Icon } from './Icon';
import { toggleSidebar, useSidebarHidden } from '../hass/haSidebar';
import { useDashboard, useDashboardActions, useSyncState } from '../state';

interface ShellProps {
  children: ReactNode;
}

// Edit mode is only for the overview, the one page that is made of a document.
const useIsOverview = (): boolean => {
  const { pathname } = useLocation();
  return pathname === '/' || pathname === '';
};

// The tag beside the name, and with it the tint of the whole bar (shell.css): the two
// signs that what is done now is saved.
const EditingTag: FC = () => {
  const ready = useSyncState((s) => s.ready);
  return ready ? <EditingWord /> : null;
};
const EditingWord: FC = () => {
  const isEditing = useDashboard((s) => s.isEditing);
  const isOverview = useIsOverview();
  return isEditing && isOverview ? <span className="shell__editing">Editing</span> : null;
};

const EditToggle: FC = () => {
  // Not before there is a dashboard. The button below creates the dashboard store, and the
  // store has to wait until it is known where to load from.
  const ready = useSyncState((s) => s.ready);
  return ready ? <EditButton /> : null;
};

// Edit and Done are one button in one place, and as wide with either word. So a second
// press is always the way back, and the keyboard keeps its place.
const EditButton: FC = () => {
  const isEditing = useDashboard((s) => s.isEditing);
  const canEdit = useSyncState((s) => s.canEdit);
  const { setEditing } = useDashboardActions();
  const isOverview = useIsOverview();
  // Not offered to someone who may not change the dashboard. That right can end in the
  // middle of it, and then this is still the way out.
  if (!isOverview || (!canEdit && !isEditing)) return null;
  return (
    <button
      type="button"
      className={`shell__edit-toggle${isEditing ? ' shell__edit-toggle--active' : ''}`}
      onClick={() => setEditing(!isEditing)}
      aria-label={isEditing ? 'Done, stop editing' : 'Edit this dashboard'}
      data-testid={isEditing ? 'edit-done' : 'edit-start'}
    >
      <Icon path={isEditing ? mdiCheck : mdiPencilOutline} size={18} />
      <span className="shell__edit-word">{isEditing ? 'Done' : 'Edit'}</span>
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
        <EditingTag />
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
        {/* Last, so that nothing before it can move it. */}
        <ConnectionStatus />
        <EditToggle />
      </header>
      <main className="shell__main">{children}</main>
    </div>
  );
};
