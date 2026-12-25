import { useCallback, useState, type FC } from 'react';
import {
  Inspector,
  Palette,
  EditModeBanner,
  TabBar,
  AlarmChips,
  AlarmsConfig,
  SampleBrowser,
  RemapEntitiesModal,
  SnapshotsModal,
  StarterFromLiveModal,
  TILE_BY_TYPE,
  removeTileWithUndo,
  useEditorShortcuts,
  type LayoutItem,
} from '../edit';
import { useActiveTab, useDashboard, useDashboardActions, useIsEditing } from '../state';
import { StorageBar } from '../edit/StorageBar';
import { ConflictDialog, useConflictDialog } from '../edit/ConflictDialog';
import { TileErrorBoundary } from '../components/TileErrorBoundary';
import { DashboardGrid, type GridTile } from '../layout/DashboardGrid';

export const Overview: FC = () => {
  const activeTab = useActiveTab();
  const isEditing = useIsEditing();
  const selectedTileId = useDashboard((s) => s.selectedTileId);
  const focusTileId = useDashboard((s) => s.focusTileId);
  const { selectTile, duplicateTile, commitLayout } = useDashboardActions();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [alarmsConfigOpen, setAlarmsConfigOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [remapOpen, setRemapOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);
  const conflict = useConflictDialog();
  const storageBar = { onChoose: conflict.open, onOpenSnapshots: () => setSnapshotsOpen(true) };

  useEditorShortcuts({ onOpenPalette: useCallback(() => setPaletteOpen(true), []) });

  const items = activeTab.items;

  // Stable between renders: the grid memoizes each pane on this function, so
  // an inline one would re-render every tile on every frame of a resize.
  const renderTile = useCallback(
    (item: GridTile) => {
      const meta = TILE_BY_TYPE[item.type];
      if (!meta) return <div className="grid-tile__missing">Unknown tile type: {item.type}</div>;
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

  const selected = selectedTileId ? (items.find((i) => i.id === selectedTileId) ?? null) : null;

  return (
    <div
      className={[
        'overview',
        isEditing && 'overview--editing',
        isEditing && selected && 'overview--inspecting',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <StorageBar place="page" {...storageBar} />
      <TabBar />
      <AlarmChips entityIds={activeTab.alarmEntities ?? []} />
      <EditModeBanner
        onAddTile={() => setPaletteOpen(true)}
        onConfigureAlarms={() => setAlarmsConfigOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenRemap={() => setRemapOpen(true)}
        onOpenSnapshots={storageBar.onOpenSnapshots}
        onBuildFromHA={() => setStarterOpen(true)}
        onChooseVersion={conflict.open}
      />
      {conflict.isOpen && <ConflictDialog onLater={conflict.later} />}
      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AlarmsConfig open={alarmsConfigOpen} onClose={() => setAlarmsConfigOpen(false)} />
      <SampleBrowser open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
      <RemapEntitiesModal open={remapOpen} onClose={() => setRemapOpen(false)} />
      <SnapshotsModal open={snapshotsOpen} onClose={() => setSnapshotsOpen(false)} />
      <StarterFromLiveModal open={starterOpen} onClose={() => setStarterOpen(false)} />

      <DashboardGrid
        items={items}
        isEditing={isEditing}
        selectedId={selectedTileId}
        focusId={focusTileId}
        onSelect={selectTile}
        onCommit={commitLayout}
        onDuplicate={duplicateTile}
        onRemove={removeTileWithUndo}
        tileName={(type) => TILE_BY_TYPE[type]?.name}
        renderTile={renderTile}
      />

      <StorageBar place="screen" {...storageBar} />

      {isEditing && selected && <Inspector item={selected} />}
    </div>
  );
};
