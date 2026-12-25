import { useState, type FC, type ReactNode } from 'react';
import { Avatar } from './Avatar';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { HOME, homeStats, pictureOf, placeTone, placeWord, stayedPut } from './people';
import { DAY_MS, useEntityDisplay, useHassEnv, useStateHistory } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  StateHistory,
  StateStrip,
  StateWord,
  Stats,
  hasStateHistory,
  useHeld,
  useMicroFitsWord,
  usePaneSize,
  usePaneValue,
} from '../pane';
import { NUMERAL_PX, ROW_PX, roomUnderLead } from '../pane/fit';

interface PersonTileProps {
  entityId: string;
  label?: string;
  // Only for the pane while there is nobody to show: the face is the icon.
  icon?: ReactNode;
}

const GAP = 12;
const WEEK = 7;
const STRIP_PX = 36; // the bar, its labels and the gap under them

// One person: the face, where they are, since when, and how much of the day they
// were home. Several people belong in a PresenceListTile.
export const PersonTile: FC<PersonTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, h } = usePaneSize();
  const [open, setOpen] = useState(false);
  const { entity } = display;
  const segments = useStateHistory(entityId, (cls === 'S' ? 1 : WEEK) * DAY_MS);
  const { held, line } = useHeld(entity, segments, env.locale);
  // The avatar is 4px under the height of the hero row.
  const lead = NUMERAL_PX[h] - 4 + GAP;
  const word = entity ? placeWord(entity, entity.state, env) : '';
  // Home and Away, and the zone while they are in one.
  const words = entity ? [word, placeWord(entity, HOME, env), placeWord(entity, 'not_home', env)] : [];
  // Lines of figures under a strip in a regular pane.
  const figures = usePaneValue((box) => Math.max(0, Math.floor((roomUnderLead(box) - STRIP_PX) / ROW_PX)));
  const roomBeside = useMicroFitsWord(words, lead, line);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing || !entity) {
    return <MissingTile label={friendly} icon={icon} state={display.missing!} />;
  }

  const home = entity.state === HOME;
  const known = hasStateHistory(segments);
  // Two days in one place is a blank bar over 24 hours. The week has the coming
  // and going in it.
  const still = stayedPut(segments);
  const days = cls === 'M' && still ? WEEK : 1;
  const stats = homeStats(segments, env.locale, days);
  const history =
    days === WEEK ? (
      <div className="state-history">
        <StateStrip segments={segments} windowMs={WEEK * DAY_MS} tone={placeTone} />
        <Stats items={stats.slice(0, figures)} />
      </div>
    ) : (
      <StateHistory
        segments={segments}
        tone={placeTone}
        word={(state) => placeWord(entity, state, env)}
        stats={stats}
      />
    );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={home ? 'info' : 'idle'}
        meta={held}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Avatar name={friendly} picture={pictureOf(entity)} where={home ? 'home' : 'away'} size="hero" />
            <StateWord text={word} words={words} active={home} lead={lead} />
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        micro={
          known && !still && roomBeside ? (
            <StateStrip segments={segments} windowMs={DAY_MS} tone={placeTone} />
          ) : undefined
        }
        flex={known ? history : undefined}
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {open && <EntityDetailModal entityId={entityId} title={friendly} onClose={() => setOpen(false)} />}
    </>
  );
};
