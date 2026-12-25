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
  useEditorShortcuts,
  type LayoutItem,
} from '../edit';
import { useActiveTab, useIsEditing } from '../state';
import { StorageBar } from '../edit/StorageBar';
import { setCanvas } from '../edit/canvas/canvasStore';
import { ConflictDialog, useConflictDialog } from '../edit/ConflictDialog';
import { AskHost } from '../edit/ui/AskHost';
import { DrawnPane } from '../edit/DrawnPane';
import { PageErrorBoundary } from '../edit/PageErrorBoundary';
import { TileErrorBoundary } from '../components/TileErrorBoundary';
import type { GridTile } from '../layout/DashboardGrid';

// The windows of edit mode. One at a time.
type Window = 'alarms' | 'templates' | 'replace' | 'snapshots' | 'home' | 'help';

// Outside the component: the grid memoizes each pane on this function, so a new one would
// draw every pane again on every frame of a resize.
const renderPane = (item: GridTile) => {
  const { type, props } = item as LayoutItem;
  if (!TILE_BY_TYPE[type])
    return <div className="grid-tile__missing">Realm no longer has this kind of pane: {type}</div>;
  return (
    <TileErrorBoundary tileType={type} settings={props}>
      <DrawnPane type={type} props={props} />
    </TileErrorBoundary>
  );
};

export const Overview: FC = () => (
  <PageErrorBoundary>
    <Dashboard />
  </PageErrorBoundary>
);

const Dashboard: FC = () => {
  const activeTab = useActiveTab();
  const isEditing = useIsEditing();
  const [open, setOpen] = useState<Window | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const conflict = useConflictDialog();
  const storageBar = { onChoose: conflict.open, onOpenSnapshots: () => setOpen('snapshots') };

  useEditorShortcuts(useMemo(() => ({ help: () => setOpen('help') }), []));

  return (
    <div className={`overview${isEditing ? ' overview--editing' : ''}`}>
      <StorageBar place="page" {...storageBar} />
      <TabBar />
      <AlarmChips entityIds={activeTab.alarmEntities ?? []} />
      <SampleOffer />
      <StartPage onBuild={() => setOpen('home')} onTemplates={() => setOpen('templates')} />
      <Canvas renderTile={renderPane} />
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
