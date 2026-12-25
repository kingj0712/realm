import type { FC } from 'react';
import { mdiCheck, mdiCloudOffOutline, mdiEyeOutline, mdiSync } from '@mdi/js';
import { Icon } from '../components/Icon';
import { useSyncState } from '../state';
import { saveStatus, type SaveStatus as Status } from './storageCopy';

const ICONS: Record<Status['kind'], string> = {
  saved: mdiCheck,
  busy: mdiSync,
  problem: mdiCloudOffOutline,
  'view-only': mdiEyeOutline,
};

// Whether the edits have arrived, in the edit toolbar. It takes one line of a
// fixed height and never sets the width of anything, so the toolbar does not
// move when the words change.
export const SaveStatus: FC = () => {
  const status = saveStatus(useSyncState((s) => s));
  // The bar under the toolbar reads out the same thing then, and more of it.
  const isSaidElsewhere = useSyncState((s) => s.phase === 'conflict');
  if (!status) return null;
  const { kind, label, detail } = status;
  const text = detail ? `${label}, ${detail}` : label;
  return (
    <div className={`save-status save-status--${kind}`} data-testid="save-status" title={text}>
      <Icon path={ICONS[kind]} size={14} />
      <span className="save-status__text">
        <span className="save-status__label">{label}</span>
        {detail && `, ${detail}`}
      </span>
      {/* Only trouble is read out. Saving and Saved after every nudge of a
          tile would talk over the person doing the nudging. */}
      <span className="sr-only" role="status">
        {kind === 'problem' && !isSaidElsewhere ? text : ''}
      </span>
    </div>
  );
};
