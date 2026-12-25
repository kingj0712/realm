import { useCallback, useMemo, useState, type FC } from 'react';
import {
  AlarmChips,
  AlarmsConfig,
  BuildHome,
  Canvas,
  EditDock,
  Inspector,
  Palette,
  RemapEntitiesModal,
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
import { useActiveTab, useDashboard, useDashboardActions, useIsEditing } from '../state';
import { StorageBar } from '../edit/StorageBar';
import { useCanvas, useCanvasBusy } from '../edit/canvas/canvasStore';
import { ConflictDialog, useConflictDialog } from '../edit/ConflictDialog';
import { AskHost } from '../edit/ui/AskHost';
import { TileErrorBoundary } from '../components/TileErrorBoundary';
import type { GridTile } from '../layout/DashboardGrid';

// The windows of edit mode. One at a time.
type Window = 'palette' | 'alarms' | 'templates' | 'remap' | 'snapshots' | 'home' | 'help';

export const Overview: FC = () => {
  const activeTab = useActiveTab();
  const isEditing = useIsEditing();
  const selectedTileId = useDashboard((s) => s.selectedTileId);
  const { selectTile } = useDashboardActions();
  const [open, setOpen] = useState<Window | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const conflict = useConflictDialog();
  const storageBar = { onChoose: conflict.open, onOpenSnapshots: () => setOpen('snapshots') };
  const wantsPanel = useCanvas((s) => s.panel);
  const isBusy = useCanvasBusy();

  useEditorShortcuts(useMemo(() => ({ palette: () => setOpen('palette'), help: () => setOpen('help') }), []));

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

  const selected = selectedTileId ? activeTab.items.find((i) => i.id === selectedTileId) : undefined;
  const hasPanel = isEditing && wantsPanel && selected !== undefined;

  return (
    <div className={`overview${isEditing ? ' overview--editing' : ''}`}>
      <StorageBar place="page" {...storageBar} />
      <TabBar />
      <AlarmChips entityIds={activeTab.alarmEntities ?? []} />
      <SampleOffer />
      <StartPage onBuild={() => setOpen('home')} onTemplates={() => setOpen('templates')} />
      <Canvas renderTile={renderTile} hasPanel={hasPanel} />
      <StorageBar place="screen" {...storageBar} />
      <EditDock
        onAddPane={() => setOpen('palette')}
        onOpenAlarms={() => setOpen('alarms')}
        onOpenTemplates={() => setOpen('templates')}
        onReplaceDevices={() => setOpen('remap')}
        onOpenSnapshots={() => setOpen('snapshots')}
        onBuildFromHome={() => setOpen('home')}
        onOpenHelp={() => setOpen('help')}
        onChooseVersion={conflict.open}
      />
      {/* Out of the way while something is held, but still there: it has unsent text. */}
      {hasPanel && (
        <div className={`panel-place${isBusy ? ' is-away' : ''}`}>
          <Inspector item={selected} />
        </div>
      )}

      {conflict.isOpen && <ConflictDialog onLater={conflict.later} />}
      <Palette open={open === 'palette'} onClose={close} />
      <AlarmsConfig open={open === 'alarms'} onClose={close} />
      {open === 'templates' && <Templates onClose={close} />}
      <RemapEntitiesModal open={open === 'remap'} onClose={close} />
      <SnapshotsModal open={open === 'snapshots'} onClose={close} />
      {open === 'home' && <BuildHome onClose={close} />}
      {open === 'help' && <ShortcutSheet onClose={close} />}
      <AskHost />
    </div>
  );
};
