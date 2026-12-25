import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { TileModal } from '../components/tiles/TileModal';
import { EntityPicker } from './EntityPicker';
import { useActiveTab, useDashboardActions } from '../state';
import { useHass } from '../hass';
import { tallyEntityUsage, replaceEntityIds } from './entityRemap';

interface RemapEntitiesModalProps {
  open: boolean;
  onClose: () => void;
}

// Edit-mode helper: scans every tile on the active tab, finds entity-id-looking
// strings the dashboard depends on, filters to the ones HassStore considers
// DEMO, and lets the user swap in a LIVE entity per row in one batch apply.
export const RemapEntitiesModal: FC<RemapEntitiesModalProps> = ({ open, onClose }) => {
  const activeTab = useActiveTab();
  const { setTileProps } = useDashboardActions();
  const store = useHass();
  const [mappings, setMappings] = useState<Record<string, string>>({});

  // Tally usage on the active tab, then filter to demo-only entities. We don't
  // pre-filter inside tallyEntityUsage so future variants (e.g. "show all")
  // can use the same helper without re-walking the tree.
  const demoUsages = useMemo(() => {
    if (!open) return [];
    return tallyEntityUsage(activeTab.items).filter((u) => store.getEntitySource(u.entityId) === 'demo');
  }, [open, activeTab.items, store]);

  if (!open) return null;

  const setMapping = (from: string, to: string) => {
    setMappings((prev) => {
      const next = { ...prev };
      if (!to || to === from) delete next[from];
      else next[from] = to;
      return next;
    });
  };

  const mappingCount = Object.keys(mappings).length;

  const apply = () => {
    if (mappingCount === 0) return;
    // Collect every changed tile and apply them together, so the whole
    // remap is one undo step.
    const propsById: Record<string, Record<string, unknown>> = {};
    for (const item of activeTab.items) {
      const nextProps = replaceEntityIds(item.props, mappings) as Record<string, unknown>;
      // Skip tiles the mapping doesn't touch.
      if (JSON.stringify(nextProps) === JSON.stringify(item.props)) continue;
      propsById[item.id] = nextProps;
    }
    setTileProps(propsById);
    setMappings({});
    onClose();
  };

  const cancel = () => {
    setMappings({});
    onClose();
  };

  return (
    <TileModal title="Replace devices" subtitle={activeTab.name} onClose={cancel} size="lg">
      <p className="ed-note">
        {demoUsages.length === 0
          ? 'Every device on this tab is one of this house.'
          : 'These devices on this tab are samples, or belong to another house. Choose one of yours for each. The panes keep their look and their place.'}
      </p>
      {demoUsages.length > 0 && (
        <ul className="ed-rows swap-rows">
          {demoUsages.map((u) => {
            const entity = store.getEntity(u.entityId);
            const friendly = entity?.attributes?.friendly_name as string | undefined;
            return (
              <li key={u.entityId} className="ed-row swap-row">
                <div className="ed-row__text">
                  <div className="ed-row__title">{friendly ?? u.entityId}</div>
                  {friendly && <div className="ed-row__meta mono">{u.entityId}</div>}
                  <div className="ed-row__meta">{u.count === 1 ? 'In 1 place' : `In ${u.count} places`}</div>
                </div>
                <div className="swap-row__to">
                  <EntityPicker
                    value={mappings[u.entityId] ?? ''}
                    onChange={(id) => setMapping(u.entityId, id)}
                    domains={[u.entityId.split('.')[0]]}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="ed-actions">
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={mappingCount === 0} onClick={apply}>
          {mappingCount === 0 ? 'Replace' : `Replace ${mappingCount}`}
        </button>
      </div>
    </TileModal>
  );
};
