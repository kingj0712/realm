import { useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type FC } from 'react';
import {
  mdiBellOutline,
  mdiContentPaste,
  mdiDotsHorizontal,
  mdiHistory,
  mdiHomeAssistant,
  mdiPlus,
  mdiRedo,
  mdiRestore,
  mdiSwapHorizontal,
  mdiTrayArrowDown,
  mdiTrayArrowUp,
  mdiUndo,
  mdiViewDashboardOutline,
} from '@mdi/js';
import { Icon } from '../components/Icon';
import {
  getDashboardStore,
  useCanEdit,
  useDashboard,
  useDashboardActions,
  type DashboardState,
} from '../state';
import { setCanvas, useCanvas, useCanvasBusy } from './canvas/canvasStore';
import { clipboard } from './canvas/clipboard';
import { changeBetween, doing } from './canvas/changes';
import { nameOfPane, pastePanes, redoLast, undoLast } from './canvas/commands';
import { downloadDashboard } from './download';
import { importDashboard, replaceDashboard } from './replaceDashboard';
import { SaveStatus } from './SaveStatus';
import { StorageBar } from './StorageBar';
import { MenuItem, MenuLine, Popover } from './ui/Popover';

export interface EditDockProps {
  onAddPane: () => void;
  onOpenTemplates: () => void;
  onBuildFromHome: () => void;
  onReplaceDevices: () => void;
  onOpenAlarms: () => void;
  onOpenSnapshots: () => void;
  onOpenHelp: () => void;
  onChooseVersion: () => void;
}

const exportDashboard = () => downloadDashboard(getDashboardStore().getState().history.present);

type MoreProps = Omit<EditDockProps, 'onAddPane' | 'onOpenHelp' | 'onChooseVersion'> & {
  onImport: () => void;
};

const MoreMenu: FC<MoreProps> = ({
  onOpenTemplates,
  onBuildFromHome,
  onReplaceDevices,
  onOpenAlarms,
  onOpenSnapshots,
  onImport,
}) => {
  const { resetLayout } = useDashboardActions();
  const copied = useSyncExternalStore(clipboard.subscribe, clipboard.get);
  return (
    <>
      {copied && (
        <>
          <MenuItem icon={mdiContentPaste} keys="Ctrl V" onSelect={() => pastePanes()}>
            Paste
          </MenuItem>
          <MenuLine />
        </>
      )}
      <MenuItem icon={mdiHomeAssistant} testId="edit-build-from-ha" onSelect={onBuildFromHome}>
        Build from my home
      </MenuItem>
      <MenuItem icon={mdiViewDashboardOutline} testId="edit-templates" onSelect={onOpenTemplates}>
        From a template
      </MenuItem>
      <MenuItem icon={mdiSwapHorizontal} testId="edit-remap" onSelect={onReplaceDevices}>
        Replace devices
      </MenuItem>
      <MenuItem icon={mdiBellOutline} testId="edit-alarms" onSelect={onOpenAlarms}>
        Alarms of this tab
      </MenuItem>
      <MenuLine />
      <MenuItem icon={mdiHistory} testId="edit-snapshots" onSelect={onOpenSnapshots}>
        Snapshots
      </MenuItem>
      <MenuItem icon={mdiTrayArrowDown} testId="edit-export" onSelect={exportDashboard}>
        Export
      </MenuItem>
      <MenuItem icon={mdiTrayArrowUp} testId="edit-import" onSelect={onImport}>
        Import
      </MenuItem>
      <MenuLine />
      <MenuItem
        icon={mdiRestore}
        testId="edit-reset"
        onSelect={() => void replaceDashboard('reset', resetLayout)}
      >
        Reset dashboard
      </MenuItem>
    </>
  );
};

// What the canvas waits for, in the place of the commands: they would do something else
// than what was asked for.
const Waiting: FC = () => {
  const swapping = useCanvas((s) => s.swapping);
  const selected = useDashboard((s) => s.selectedIds);
  const text = swapping
    ? `Press the pane that trades places with ${nameOfPane(swapping)}`
    : `Press the panes to select. ${selected.length} selected`;
  // This button goes, and the keyboard goes on from the pane it was about.
  const end = () => {
    const id = swapping ?? selected.at(-1);
    setCanvas({ swapping: null, adding: false, ...(id && { goTo: { id } }) });
  };
  return (
    <>
      <span className="edit-dock__asks" role="status">
        {text}
      </span>
      <button type="button" className="dock-btn" onClick={end}>
        {swapping ? 'Cancel' : 'Finish'}
      </button>
    </>
  );
};

// "Undo: delete Pump", so that nobody has to press it to find out.
function wordsFor(what: 'Undo' | 'Redo', before: DashboardState, after: DashboardState): string {
  const change = changeBetween(before, after);
  return change ? `${what}: ${doing(change)}` : what;
}

// The commands of edit mode, at the bottom of the screen and over the canvas, so nothing
// moves when they come. While a pane is held the dock makes way: it lies where the page
// has to scroll.
export const EditDock: FC<EditDockProps> = (props) => {
  const { onAddPane, onOpenHelp, onOpenSnapshots, onChooseVersion } = props;
  const isEditing = useDashboard((s) => s.isEditing);
  const { past, present, future } = useDashboard((s) => s.history);
  const undoes = useMemo(() => past.length > 0 && wordsFor('Undo', past.at(-1)!, present), [past, present]);
  const redoes = useMemo(() => future.length > 0 && wordsFor('Redo', present, future[0]), [present, future]);
  const canEdit = useCanEdit();
  const isBusy = useCanvasBusy();
  const isWaiting = useCanvas((s) => s.swapping !== null || s.adding);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const file = useRef<HTMLInputElement>(null);
  if (!isEditing) return null;

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (picked) void importDashboard(picked);
  };

  return (
    <div className={`edit-dock-place${isBusy ? ' is-away' : ''}`}>
      <div className="edit-dock" data-testid="edit-dock" role="toolbar" aria-label="Editing">
        <StorageBar place="dock" onChoose={onChooseVersion} onOpenSnapshots={onOpenSnapshots} />
        {/* The right to edit can end while it is open. Then it only says so, and Done in
            the top bar is the way out. */}
        {canEdit && isWaiting && <Waiting />}
        {canEdit && !isWaiting && (
          <div className="edit-dock__commands">
            <button
              type="button"
              className="dock-btn dock-btn--icon"
              onClick={undoLast}
              disabled={!undoes}
              aria-label={undoes || 'Undo'}
              title={undoes || 'Undo'}
              data-testid="edit-undo"
            >
              <Icon path={mdiUndo} size={20} />
            </button>
            <button
              type="button"
              className="dock-btn dock-btn--icon"
              onClick={redoLast}
              disabled={!redoes}
              aria-label={redoes || 'Redo'}
              title={redoes || 'Redo'}
              data-testid="edit-redo"
            >
              <Icon path={mdiRedo} size={20} />
            </button>
            <button
              type="button"
              className="dock-btn dock-btn--primary"
              onClick={onAddPane}
              data-testid="edit-add-tile"
            >
              <Icon path={mdiPlus} size={18} />
              Add pane
            </button>
            <button
              type="button"
              className="dock-btn"
              aria-haspopup="dialog"
              aria-expanded={anchor !== null}
              onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
              data-testid="edit-more"
            >
              <Icon path={mdiDotsHorizontal} size={18} />
              More
            </button>
            <button
              type="button"
              className="dock-btn dock-btn--icon dock-btn--help"
              onClick={onOpenHelp}
              aria-label="Shortcuts"
              title="Shortcuts"
              data-testid="edit-help"
            >
              ?
            </button>
          </div>
        )}
        <SaveStatus />
      </div>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="edit-import-file"
        onChange={onPick}
      />
      {anchor && (
        <Popover label="More" anchor={anchor} onClose={() => setAnchor(null)}>
          <MoreMenu {...props} onImport={() => file.current?.click()} />
        </Popover>
      )}
    </div>
  );
};
