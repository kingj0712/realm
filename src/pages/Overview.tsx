import { useCallback, useMemo, useState, type FC } from 'react';
import {
  AlarmChips,
  AlarmsConfig,
  BuildHome,
  Canvas,
  EditDock,
  Panel,
  ReplaceDevices,
  SampleOffer,
  ShortcutSheet,
  SnapshotsModal,
  StartPage,
  TILE_BY_TYPE,
  TabBar,
  Templates,
  removeTileWithUndo,
  useEditorShortcuts,
  type LayoutItem,
} from '../edit';
import { useActiveTab, useDashboardActions, useIsEditing } from '../state';
import { StorageBar } from '../edit/StorageBar';
import { setCanvas } from '../edit/canvas/canvasStore';
import { ConflictDialog, useConflictDialog } from '../edit/ConflictDialog';
import { AskHost } from '../edit/ui/AskHost';
import { TileErrorBoundary } from '../components/TileErrorBoundary';
import type { GridTile } from '../layout/DashboardGrid';

// The windows of edit mode. One at a time.
type Window = 'alarms' | 'templates' | 'replace' | 'snapshots' | 'home' | 'help';

export const Overview: FC = () => {
  const activeTab = useActiveTab();
  const isEditing = useIsEditing();
  const { selectTile } = useDashboardActions();
  const [open, setOpen] = useState<Window | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const conflict = useConflictDialog();
  const storageBar = { onChoose: conflict.open, onOpenSnapshots: () => setOpen('snapshots') };

  useEditorShortcuts(useMemo(() => ({ help: () => setOpen('help') }), []));

  // Stable between renders: the grid memoizes each pane on this function, so
  // an inline one would re-render every tile on every frame of a resize.
  const renderTile = useCallback(
    (item: GridTile) => {
      const meta = TILE_BY_TYPE[item.type];
      if (!meta) return <div className="grid-tile__missing">Unknown pane type: {item.type}</div>;
      return (
        <TileErrorBoundary
          tileType={item.type}
          isEditing={isEditing}
          settings={(item as LayoutItem).props}
          onSelect={() => selectTile(item.id)}
          onDelete={() => removeTileWithUndo(item.id)}
        >
          {meta.render((item as LayoutItem).props)}
        </TileErrorBoundary>
      );
    },
    [isEditing, selectTile],
  );

  return (
    <div className={`overview${isEditing ? ' overview--editing' : ''}`}>
      <StorageBar place="page" {...storageBar} />
      <TabBar />
      <AlarmChips entityIds={activeTab.alarmEntities ?? []} />
      <SampleOffer />
      <StartPage onBuild={() => setOpen('home')} onTemplates={() => setOpen('templates')} />
      <Canvas renderTile={renderTile} />
      <StorageBar place="screen" {...storageBar} />
      <EditDock
        onAddPane={() => setCanvas({ add: { from: 'house' }, panel: false })}
        onOpenAlarms={() => setOpen('alarms')}
        onOpenTemplates={() => setOpen('templates')}
        onReplaceDevices={() => setOpen('replace')}
        onOpenSnapshots={() => setOpen('snapshots')}
        onBuildFromHome={() => setOpen('home')}
        onOpenHelp={() => setOpen('help')}
        onChooseVersion={conflict.open}
      />
      <Panel />

      {conflict.isOpen && <ConflictDialog onLater={conflict.later} />}
      <AlarmsConfig open={open === 'alarms'} onClose={close} />
      {open === 'templates' && <Templates onClose={close} />}
      {open === 'replace' && <ReplaceDevices onClose={close} />}
      <SnapshotsModal open={open === 'snapshots'} onClose={close} />
      {open === 'home' && <BuildHome onClose={close} />}
      {open === 'help' && <ShortcutSheet onClose={close} />}
      <AskHost />
    </div>
  );
};
