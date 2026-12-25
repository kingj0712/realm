import type { FC, ReactNode } from 'react';
import { TileModal } from './tiles/TileModal';
import { EntityHistory } from './tiles/EntityHistory';
import { SensorPlots, type SensorPlot } from './SensorPlots';
import { StateDetail } from './StateDetail';
import { parseNumber } from '../format/value';
import { useEntity } from '../hass';
import { Pane } from '../layout/PaneContext';

interface EntityDetailModalProps {
  entityId: string;
  title: string;
  pill?: string;
  onClose: () => void;
  // The controls of the pane it was opened from, above the chart. On a phone a
  // short pane has room for its lamp and nothing else, so this is where the rest
  // of them are.
  controls?: ReactNode;
  // The sensors the pane draws from beside its own entity, each with its plot.
  plots?: { sensors: readonly SensorPlot[]; hours?: number };
  // Optional override: when provided, replaces the default chart+attributes body.
  // Weather/Camera tiles use this to show their own extended views.
  children?: ReactNode;
}

// Generic detail modal opened when a viewer tile (tank, gauge, donut, etc.)
// is clicked outside edit mode. Default body is the last day of a number
// (EntityHistory) or the week of an on/off state (StateDetail), plus a scrollable
// attributes list; tiles that need a richer view pass children.
export const EntityDetailModal: FC<EntityDetailModalProps> = ({
  entityId,
  title,
  pill,
  onClose,
  controls,
  plots,
  children,
}) => {
  const entity = useEntity(entityId);

  return (
    <TileModal title={title} subtitle={entityId} pill={pill} onClose={onClose} size="lg">
      <div className="entity-detail">
        {controls && <div className="entity-detail__controls">{controls}</div>}
        {children ?? (
          <>
            {entity && parseNumber(entity.state) == null ? (
              <StateDetail entity={entity} />
            ) : (
              <Pane className="entity-detail__chart" nominalHeight={240}>
                <EntityHistory entityId={entityId} />
              </Pane>
            )}
            {plots && <SensorPlots {...plots} />}
            {entity && (
              <div className="entity-detail__attrs">
                <div className="entity-detail__attrs-head">ATTRIBUTES</div>
                <div className="entity-detail__attrs-body">
                  <div className="entity-detail__attr">
                    <span className="entity-detail__attr-key">state</span>
                    <span className="entity-detail__attr-val">{entity.state}</span>
                  </div>
                  {Object.entries(entity.attributes).map(([k, v]) => (
                    <div key={k} className="entity-detail__attr">
                      <span className="entity-detail__attr-key">{k}</span>
                      <span className="entity-detail__attr-val">
                        {typeof v === 'object' && v !== null ? JSON.stringify(v) : v == null ? '' : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </TileModal>
  );
};
