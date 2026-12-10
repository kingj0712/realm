import { useEffect, useState, type FC } from 'react';
import {
  useLayout,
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
  type LayoutItem,
} from '../edit';
import { TileErrorBoundary } from '../components/TileErrorBoundary';
import { DashboardGrid } from '../layout/DashboardGrid';

// True when the currently-focused element is a text input. Walks down through
// shadow roots so it works whether Realm is rendered standalone (dev server)
// or inside the panel_custom shadow root (production).
function isTypingTarget(): boolean {
  let el: Element | null = document.activeElement;
  while (el && (el as HTMLElement).shadowRoot?.activeElement) {
    el = (el as HTMLElement).shadowRoot!.activeElement;
  }
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export const Overview: FC = () => {
  const {
    activeTab,
    isEditing,
    setEditing,
    selectedTileId,
    selectTile,
    removeTile,
    duplicateTile,
    commitLayout,
    focusTileId,
  } = useLayout();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [alarmsConfigOpen, setAlarmsConfigOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [remapOpen, setRemapOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);

  const items = activeTab.items;

  // Global keyboard shortcuts. Skipped whenever the user is typing in an input
  // so we don't hijack ordinary text entry. Esc isn't bound here for modals;
  // each modal owns its own Esc handler so dismissal order is local.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget()) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'e') {
        e.preventDefault();
        setEditing(!isEditing);
        return;
      }
      if (k === '/') {
        e.preventDefault();
        if (!isEditing) setEditing(true);
        setPaletteOpen(true);
        return;
      }
      if (k === 'escape' && selectedTileId) {
        selectTile(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isEditing, setEditing, selectedTileId, selectTile]);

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
      <TabBar />
      <AlarmChips entityIds={activeTab.alarmEntities ?? []} />
      <EditModeBanner
        onAddTile={() => setPaletteOpen(true)}
        onConfigureAlarms={() => setAlarmsConfigOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenRemap={() => setRemapOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onBuildFromHA={() => setStarterOpen(true)}
      />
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
        onRemove={removeTile}
        tileName={(type) => TILE_BY_TYPE[type]?.name}
        renderTile={(item) => {
          const meta = TILE_BY_TYPE[item.type];
          return meta ? (
            <TileErrorBoundary
              tileType={item.type}
              isEditing={isEditing}
              onSelect={() => selectTile(item.id)}
              onDelete={() => removeTile(item.id)}
            >
              {meta.render((item as LayoutItem).props)}
            </TileErrorBoundary>
          ) : (
            <div className="grid-tile__missing">Unknown tile type: {item.type}</div>
          );
        }}
      />

      {isEditing && selected && <Inspector item={selected} />}
    </div>
  );
};
