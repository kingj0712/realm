import { useRef, useState, useSyncExternalStore, type ChangeEvent, type FC } from 'react';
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
import { getDashboardStore, serialize, useCanEdit, useDashboard, useDashboardActions } from '../state';
import { setCanvas, useCanvas, useCanvasBusy } from './canvas/canvasStore';
import { clipboard } from './canvas/clipboard';
import { nameOfPane, pastePanes } from './canvas/commands';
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

function exportDashboard(): void {
  const blob = new Blob([serialize(getDashboardStore().getState().history.present)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `realm-layout-${stamp}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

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
  const count = useDashboard((s) => s.selectedIds.length);
  const text = swapping
    ? `Press the pane that trades places with ${nameOfPane(swapping)}`
    : `Press every pane that belongs to it. ${count} selected`;
  return (
    <>
      <span className="edit-dock__asks" role="status">
        {text}
      </span>
      <button type="button" className="dock-btn" onClick={() => setCanvas({ swapping: null, adding: false })}>
        {swapping ? 'Cancel' : 'Finish'}
      </button>
    </>
  );
};

// The commands of edit mode, at the bottom of the screen and over the canvas, so nothing
// moves when they come. While a pane is held the dock makes way: it lies where the page
// has to scroll.
export const EditDock: FC<EditDockProps> = (props) => {
  const { onAddPane, onOpenHelp, onOpenSnapshots, onChooseVersion } = props;
  const isEditing = useDashboard((s) => s.isEditing);
  const canUndo = useDashboard((s) => s.history.past.length > 0);
  const canRedo = useDashboard((s) => s.history.future.length > 0);
  const { undo, redo } = useDashboardActions();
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
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo"
              title="Undo"
              data-testid="edit-undo"
            >
              <Icon path={mdiUndo} size={20} />
            </button>
            <button
              type="button"
              className="dock-btn dock-btn--icon"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Redo"
              title="Redo"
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
