import { useState, type FC } from 'react';
import { useActiveTab, useDashboardActions } from '../state';
import { useEntity } from '../hass';
import { EntityPicker } from './EntityPicker';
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

// The window to choose the active tab's alarm entity list. Picker is
// inline so users see what entities exist instead of typing IDs blind.
export const AlarmsConfig: FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const activeTab = useActiveTab();
  const { setActiveTabAlarmEntities } = useDashboardActions();
  const [adding, setAdding] = useState(false);
  const [draftId, setDraftId] = useState('');
  const entities = activeTab.alarmEntities ?? [];

  if (!open) return null;

  const cancelAdd = () => {
    setAdding(false);
    setDraftId('');
  };
  const commitAdd = () => {
    const id = draftId.trim();
    if (id && !entities.includes(id)) {
      setActiveTabAlarmEntities([...entities, id]);
    }
    cancelAdd();
  };
  const onRemove = (id: string) => setActiveTabAlarmEntities(entities.filter((x) => x !== id));

  return (
    <TileModal title="Alarms of this tab" subtitle={activeTab.name} onClose={onClose}>
      <p className="ed-note">
        A device in this list gets a chip at the top of the page while it is on, or reports a problem or an
        alarm.
      </p>
      {entities.length === 0 && !adding ? (
        <p className="ed-empty">No devices yet.</p>
      ) : (
        <ul className="ed-rows">
          {entities.map((id) => (
            <AlarmRow key={id} entityId={id} onRemove={() => onRemove(id)} />
          ))}
        </ul>
      )}
      {adding && (
        <EntityPicker
          value={draftId}
          onChange={setDraftId}
          domains={['binary_sensor', 'sensor', 'alarm_control_panel']}
        />
      )}
      <div className="ed-actions alarms-actions">
        {adding ? (
          <>
            <button type="button" className="btn" onClick={cancelAdd}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={commitAdd} disabled={!draftId}>
              Add
            </button>
          </>
        ) : (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            Add a device
          </button>
        )}
      </div>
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
