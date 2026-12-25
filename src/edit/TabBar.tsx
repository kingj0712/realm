import { useEffect, useRef, useState, type FC, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { mdiPencilOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js';
import { Icon } from '../components/Icon';
import { useActiveTab, useDashboard, useDashboardActions, useIsEditing, useTabs } from '../state';
import { offerUndo } from './canvas/commands';
import { countOf } from './canvas/words';

// The tabs, and in edit mode what can be done to the open one. The tools stand after the
// row and not in it: no tab moves when edit mode starts, and a row that is too long
// scrolls, so nothing under it moves either.
export const TabBar: FC = () => {
  const tabs = useTabs();
  const active = useActiveTab();
  const activeTabId = useDashboard((s) => s.history.present.activeTabId);
  const isEditing = useIsEditing();
  const { switchTab, addTab, renameTab, deleteTab } = useDashboardActions();
  const [renamingIdRaw, setRenamingId] = useState<string | null>(null);
  // Leaving edit mode mid-rename cancels the rename rather than committing
  // a possibly-empty draft. Derived instead of reset-in-effect.
  const renamingId = isEditing ? renamingIdRaw : null;
  const [draftName, setDraftName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // Escape: the field loses the keyboard a moment later, and that must not save it.
  const isCancelled = useRef(false);

  // Autofocus the input when rename starts (state set before this paint).
  useEffect(() => {
    if (renamingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [renamingId]);

  // The open tab is always in view, also after the row got shorter.
  useEffect(() => {
    rowRef.current
      ?.querySelector('.tab-bar__tab--active')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeTabId, isEditing, tabs.length]);

  const startRename = (id: string, current: string) => {
    isCancelled.current = false;
    setRenamingId(id);
    setDraftName(current);
  };
  const commitRename = () => {
    if (!renamingId || isCancelled.current) return;
    const next = draftName.trim();
    if (next) renameTab(renamingId, next);
    setRenamingId(null);
  };

  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Enter') commitRename();
    else {
      isCancelled.current = true;
      setRenamingId(null);
    }
    // The field goes away with the focus in it.
    renameRef.current?.focus();
  };

  const onDelete = () => {
    const { name, items } = active;
    // The last tab cannot be deleted, so this button goes with the one before it.
    if (tabs.length === 2) renameRef.current?.focus();
    deleteTab(active.id);
    offerUndo(`Deleted ${name}${items.length > 0 ? ` and its ${countOf(items.length)}` : ''}`);
  };

  return (
    <div className="tab-bar">
      <div ref={rowRef} className="tab-bar__row">
        {tabs.map((t) => {
          const isActive = t.id === activeTabId;
          return (
            <div key={t.id} className={`tab-bar__tab${isActive ? ' tab-bar__tab--active' : ''}`}>
              {renamingId === t.id ? (
                <input
                  ref={inputRef}
                  type="text"
                  className="tab-bar__rename"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={onKey}
                  aria-label="Name of the tab"
                />
              ) : (
                <button
                  type="button"
                  className="tab-bar__label"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => switchTab(t.id)}
                  onDoubleClick={isEditing ? () => startRename(t.id, t.name) : undefined}
                  title={isEditing ? 'Double-click to rename' : undefined}
                >
                  {t.name}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {isEditing && (
        <div className="tab-bar__tools" role="toolbar" aria-label="Tabs">
          <button
            type="button"
            className="ed-icon-btn"
            onClick={() => addTab()}
            aria-label="Add tab"
            title="Add tab"
          >
            <Icon path={mdiPlus} size={18} />
          </button>
          <button
            ref={renameRef}
            type="button"
            className="ed-icon-btn"
            onClick={() => startRename(active.id, active.name)}
            aria-label="Rename tab"
            title="Rename this tab"
          >
            <Icon path={mdiPencilOutline} size={18} />
          </button>
          {tabs.length > 1 && (
            <button
              type="button"
              className="ed-icon-btn"
              onClick={onDelete}
              aria-label="Delete tab"
              title="Delete this tab"
            >
              <Icon path={mdiTrashCanOutline} size={18} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
