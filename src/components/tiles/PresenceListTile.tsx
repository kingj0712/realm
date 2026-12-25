import { useState, type FC, type ReactNode } from 'react';
import { Avatar, type AvatarSize } from './Avatar';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { RowAxis } from './RowAxis';
import { TileModal } from './TileModal';
import { CARD_PX, lastMove, placeTone, planPeople, readPeoplePlan, usePeople, type Person } from './people';
import { rollUp } from './statusList';
import { DAY_MS, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { capital } from '../../format/text';
import {
  Annunciator,
  ContextLine,
  ListSlot,
  Row,
  StateStrip,
  StateWord,
  hasStateHistory,
  rowWords,
  useLampLead,
  usePaneSize,
  usePaneValue,
} from '../pane';
import { INSET_X } from '../pane/fit';

interface PresenceListTileProps {
  label?: string;
  icon?: ReactNode;
  personIds: string[];
}

const FACE_PX = 44;
const FACE_GAP = 8;
const WORD_MAX = 88;

const Face: FC<{ person: Person; size: AvatarSize }> = ({ person, size }) => (
  <Avatar
    name={person.name}
    picture={person.picture}
    where={person.unknown ? 'unknown' : person.home ? 'home' : 'away'}
    size={size}
  />
);

const Strip: FC<{ person: Person }> = ({ person }) => (
  <StateStrip bare segments={person.segments} windowMs={DAY_MS} tone={placeTone} />
);

// Who is home. A short pane is faces, a wide one cards, and from regular height
// up everybody has a row under the summary.
export const PresenceListTile: FC<PresenceListTileProps> = ({ label = 'Presence', icon, personIds }) => {
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const lead = useLampLead();
  const [open, setOpen] = useState(false);
  const people = usePeople(personIds);
  const history = people.some((p) => hasStateHistory(p.segments));
  const { look, hero, context, rowPx, strip } = readPeoplePlan(
    usePaneValue((box) => planPeople(box, personIds.length, history)),
  );
  const faces = usePaneValue((box) => Math.floor((box.w - 2 * INSET_X + FACE_GAP) / (FACE_PX + FACE_GAP)));

  if (personIds.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', {
          line: 'Nobody in this list yet',
          action: 'Add a person',
        })}
        ghost="rows"
      />
    );
  }

  const summary = rollUp(people);
  // Zones are named by their owner: a long one ends in dots before the person does.
  const wordPx = Math.min(WORD_MAX, rowWords(people.flatMap((p) => [p.word, p.words.active, p.words.rest])));
  // In columns there is width for who and where, and no more.
  const columns = cls === 'W' || (cls === 'L' && strip === 'none');
  const face: AvatarSize = rowPx >= 40 ? 'large' : 'row';

  // Half a phone has no room for a day and a time. The same rule as useHeld.
  const noteOf = (p: Person) => (w === 'narrow' && p.held ? `For ${p.held}` : capital(p.when) || undefined);

  const row = (p: Person) => (
    <Row
      key={p.id}
      name={p.name}
      word={p.word}
      active={p.home}
      glyph={p.glyph}
      mark={<Face person={p} size={face} />}
      // On a phone there are no ages to line up, and the name needs the width.
      wordPx={w === 'narrow' ? undefined : wordPx}
      note={rowPx >= 40 && strip === 'none' ? noteOf(p) : undefined}
      aside={(rowPx >= 40 && strip === 'none') || cls === 'W' ? undefined : p.held}
      middle={strip === 'middle' ? <Strip person={p} /> : undefined}
      below={strip === 'below' ? <Strip person={p} /> : undefined}
    />
  );
  const card = (p: Person) => (
    <Row
      key={p.id}
      name={p.name}
      active={p.home}
      glyph={p.glyph}
      mark={<Face person={p} size={cls === 'S' ? 'face' : 'card'} />}
      note={
        <>
          {p.home ? <b>{p.word}</b> : p.word} {cls === 'S' || w === 'narrow' ? p.held : p.when}
        </>
      }
    />
  );

  const block =
    look === 'faces' ? (
      <Faces people={people} room={faces} />
    ) : look === 'cards' ? (
      <ListSlot rows={people} render={card} rowPx={rowPx} columnPx={CARD_PX} />
    ) : (
      <ListSlot
        rows={people}
        render={row}
        rowPx={rowPx}
        first={(p) => p.home}
        columnPx={columns ? 180 : undefined}
        foot={
          strip === 'none' ? undefined : (
            <RowAxis middle={strip === 'middle'} wordPx={wordPx} markPx={face === 'large' ? 40 : 32} />
          )
        }
      />
    );

  return (
    <>
      <BaseTile
        label={label}
        status={summary.active ? 'info' : 'idle'}
        icon={hero ? undefined : icon}
        word={hero ? undefined : summary.text}
        onClick={() => setOpen(true)}
        primary={
          hero ? (
            <>
              <Annunciator status={summary.active ? 'active' : 'rest'} icon={icon} />
              <StateWord
                text={summary.text}
                words={summary.words}
                short={summary.short}
                active={summary.active}
                lead={lead}
              />
            </>
          ) : null
        }
        context={
          hero && context ? (
            <ContextLine or={lastMove(people, locale, { short: true })}>
              {lastMove(people, locale)}
            </ContextLine>
          ) : undefined
        }
        flex={<div className="people">{block}</div>}
      />
      {open && <PeopleWindow title={label} personIds={personIds} onClose={() => setOpen(false)} />}
    </>
  );
};

// A short pane: everybody's face over their name.
const Faces: FC<{ people: readonly Person[]; room: number }> = ({ people, room }) => {
  const shown = people.length <= room ? people : people.slice(0, Math.max(1, room - 1));
  const more = people.length - shown.length;
  return (
    <div className="faces">
      {shown.map((p) => (
        <span key={p.id} className={`faces__one${p.home ? ' is-home' : ''}`} title={`${p.name}, ${p.word}`}>
          <Face person={p} size="face" />
          <span className="faces__name">{p.name}</span>
          <span className="sr-only">{p.word}</span>
        </span>
      ))}
      {more > 0 && <span className="faces__more">+{more}</span>}
    </div>
  );
};

// Everybody with their day, however many there are.
const PeopleWindow: FC<{ title: string; personIds: string[]; onClose: () => void }> = ({
  title,
  personIds,
  onClose,
}) => {
  const people = usePeople(personIds);
  const wordPx = rowWords(people.map((p) => p.word));
  return (
    <TileModal title={title} subtitle={rollUp(people).text} onClose={onClose}>
      <div className="list-window">
        {people.map((p) => (
          <Row
            key={p.id}
            name={p.name}
            word={p.word}
            active={p.home}
            glyph={p.glyph}
            mark={<Face person={p} size="large" />}
            wordPx={wordPx}
            aside={capital(p.when)}
            below={hasStateHistory(p.segments) ? <Strip person={p} /> : undefined}
          />
        ))}
        <RowAxis markPx={40} />
      </div>
    </TileModal>
  );
};
