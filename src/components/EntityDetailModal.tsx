import type { FC, ReactNode } from 'react';
import { mdiChevronRight } from '@mdi/js';
import { TileModal } from './tiles/TileModal';
import { EntityHistory } from './tiles/EntityHistory';
import { SensorPlots, type SensorPlot } from './SensorPlots';
import { StateDetail } from './StateDetail';
import { Icon } from './Icon';
import { attributeRows } from './attributes';
import { RequestLine, type CommandView, type Stat } from './pane';
import { parseNumber } from '../format/value';
import { useEntity, useHassEnv } from '../hass';
import { Pane } from '../layout/PaneContext';

interface EntityDetailModalProps {
  entityId: string;
  title: string;
  pill?: string;
  onClose: () => void;
  // The controls of the pane it was opened from, beside the history. On a phone a
  // short pane has room for its lamp and nothing else, so this is where the rest
  // of them are.
  controls?: ReactNode;
  // The pane's command. The pane says how it is going, but the pane is behind this
  // window, so here it is said under the title, where the entity id stands otherwise.
  command?: CommandView;
  // The sensors the pane draws from beside its own entity, each with its plot.
  plots?: { sensors: readonly SensorPlot[]; hours?: number };
  // How far back the pane itself looks, and what it has worked out from that ("~22 days
  // left"). The window opens on the same stretch: a tank with a month of oil on the pane
  // had a flat line of one day behind it.
  windowMs?: number;
  figures?: readonly Stat[];
  // In place of the last day: a pane with a figure per day has those here too.
  history?: ReactNode;
  // Optional override: when provided, replaces the default chart+attributes body.
  // Weather/Camera tiles use this to show their own extended views.
  children?: ReactNode;
}

// Generic detail modal opened when a viewer tile (tank, gauge, donut, etc.)
// is clicked outside edit mode. Default body is the past of a number (EntityHistory)
// or the week of an on/off state (StateDetail), and all attributes behind one line;
// tiles that need a richer view pass children.
export const EntityDetailModal: FC<EntityDetailModalProps> = ({
  entityId,
  title,
  pill,
  onClose,
  controls,
  command,
  plots,
  windowMs,
  figures,
  history,
  children,
}) => {
  const entity = useEntity(entityId);
  const { locale } = useHassEnv();
  const news = command && (command.says ?? command.reason) != null;

  return (
    <TileModal
      title={title}
      subtitle={news ? <RequestLine command={command} full /> : entityId}
      pill={pill}
      onClose={onClose}
      size="lg"
    >
      <div className="entity-detail">
        {/* A refusal has the toast, which speaks for itself. */}
        {command && (
          <span className="sr-only" role="status">
            {command.says}
          </span>
        )}
        <div className="entity-detail__main">
          {controls && <div className="entity-detail__controls">{controls}</div>}
          <div className="entity-detail__history">
            {children ?? (
              <>
                {history ??
                  (entity && parseNumber(entity.state) == null ? (
                    <StateDetail entity={entity} />
                  ) : (
                    <Pane className="entity-detail__chart" nominalHeight={240}>
                      <EntityHistory entityId={entityId} windowMs={windowMs} figures={figures} />
                    </Pane>
                  ))}
                {plots && <SensorPlots {...plots} />}
              </>
            )}
          </div>
        </div>
        {!children && entity && (
          <details className="entity-detail__attrs">
            <summary className="entity-detail__attrs-head">
              <Icon path={mdiChevronRight} size={16} />
              Attributes
            </summary>
            <div className="entity-detail__attrs-body">
              {attributeRows(entity, locale).map(([name, value]) => (
                <div key={name} className="entity-detail__attr">
                  <span className="entity-detail__attr-key">{name}</span>
                  <span className="entity-detail__attr-val">{value}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </TileModal>
  );
};
