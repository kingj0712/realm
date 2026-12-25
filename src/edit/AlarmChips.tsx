import { useState, type FC } from 'react';
import { useActiveTab, useDashboardActions } from '../state';
import { useEntity } from '../hass';
import type { Thing } from '../house';
import { ThingPicker } from './panel/ThingPicker';
import { mdiClose } from '@mdi/js';
import { Icon } from '../components/Icon';
import { TileModal } from '../components/tiles/TileModal';

interface AlarmChipsProps {
  // entity IDs to monitor; chip appears only when entity is in an alarm-y state.
  entityIds: string[];
}

interface AlarmChipProps {
  entityId: string;
}

// A single chip — subscribes to one entity, renders only when "active".
// "Active" = state === 'on' for binary sensors, or === 'problem' / 'alarm' for sensors.
const AlarmChip: FC<AlarmChipProps> = ({ entityId }) => {
  const entity = useEntity(entityId);
  if (!entity) return null;
  const s = entity.state;
  const isActive = s === 'on' || s === 'problem' || s === 'alarm' || s === 'triggered';
  if (!isActive) return null;
  const name = (entity.attributes.friendly_name as string | undefined) ?? entityId;
  return (
    <div className="alarm-chip" role="alert">
      <span className="alarm-chip__dot" />
      <span className="alarm-chip__label">{name}</span>
    </div>
  );
};

export const AlarmChips: FC<AlarmChipsProps> = ({ entityIds }) => {
  if (!entityIds || entityIds.length === 0) return null;
  return (
    <div className="alarm-chips">
      {entityIds.map((id) => (
        <AlarmChip key={id} entityId={id} />
      ))}
    </div>
  );
};

// What a chip can be about: something that is on, or reports a problem.
const canWarn = ({ domain, deviceClass, numeric }: Thing): boolean =>
  /^(binary_sensor|sensor|alarm_control_panel)$/.test(domain) && !numeric && deviceClass !== 'timestamp';

// The window to choose the devices the open tab has an eye on.
export const AlarmsConfig: FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const activeTab = useActiveTab();
  const { setActiveTabAlarmEntities } = useDashboardActions();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const entities = activeTab.alarmEntities ?? [];

  if (!open) return null;

  const onRemove = (id: string) => setActiveTabAlarmEntities(entities.filter((x) => x !== id));
  return (
    <TileModal title="Alarms of this tab" subtitle={activeTab.name} onClose={onClose}>
      <p className="ed-note">
        A device in this list gets a chip at the top of the page while it is on, or reports a problem or an
        alarm.
      </p>
      {entities.length === 0 ? (
        <p className="ed-empty">No devices yet.</p>
      ) : (
        <ul className="ed-rows">
          {entities.map((id) => (
            <AlarmRow key={id} entityId={id} onRemove={() => onRemove(id)} />
          ))}
        </ul>
      )}
      <div className="ed-actions alarms-actions">
        <button
          type="button"
          className="btn"
          aria-haspopup="dialog"
          onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        >
          Add devices
        </button>
      </div>
      {anchor && (
        <ThingPicker
          label="Add devices"
          anchor={anchor}
          chosen={new Set(entities)}
          fits={canWarn}
          stay
          // Pressed again it goes out again.
          onPick={(id) =>
            entities.includes(id) ? onRemove(id) : setActiveTabAlarmEntities([...entities, id])
          }
          onClose={() => setAnchor(null)}
        />
      )}
    </TileModal>
  );
};

const AlarmRow: FC<{ entityId: string; onRemove: () => void }> = ({ entityId, onRemove }) => {
  const entity = useEntity(entityId);
  const name = (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  return (
    <li className="ed-row">
      <div className="ed-row__text">
        <div className="ed-row__title">{name}</div>
        {name !== entityId && <div className="ed-row__meta mono">{entityId}</div>}
      </div>
      <button type="button" className="ed-icon-btn" onClick={onRemove} aria-label={`Remove ${name}`}>
        <Icon path={mdiClose} size={18} />
      </button>
    </li>
  );
};
