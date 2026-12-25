import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { rowName } from './rowName';
import { MissingTile } from './MissingTile';
import { RowAxis } from './RowAxis';
import { TileModal } from './TileModal';
import {
  COLUMN_PX,
  OPEN_GRACE_MS,
  STRIP_COLUMN_PX,
  agesFit,
  planList,
  readPlan,
  rollUp,
  stripHolds,
  type ListItem,
  whichOnes,
} from './statusList';
import { DAY_MS, MINUTE_MS, useEntities, useClassifier, useHassEnv, useStateHistories } from '../../hass';
import type { StateSegment } from '../../hass';
import { describeMissing } from '../../format/missing';
import { INSET_X, nameWidth } from '../pane/fit';
import { ownWord, stateText } from '../../format/stateText';
import { formatSince } from '../../format/time';
import {
  Annunciator,
  ContextLine,
  ListSlot,
  Row,
  StateStrip,
  StateWord,
  Stats,
  hasStateHistory,
  heldSince,
  isKnownState,
  isRestState,
  rowWords,
  stateStats,
  tallyStates,
  useAges,
  useLampLead,
  useMinute,
  usePaneSize,
  usePaneValue,
  type StripTone,
} from '../pane';

interface StatusListEntry {
  entityId: string;
  label?: string;
  // Which entity state means "active" / "tripped" / "open". Default: 'on'.
  // Everything a lock says but Locked counts as on, and a cover that is not closed.
  activeWhen?: 'on' | 'off';
  // Override the state text shown on the right. Defaults to the word for the
  // entity's device class (Open, Unlocked, Running).
  stateLabels?: { on?: string; off?: string };
  // How serious an active row is. 'info' (the default) is only brighter. 'warn'
  // and 'alarm' put the mark on the row and light the pane, a door that is open
  // only after five minutes.
  activeStatus?: TileStatus;
}

interface StatusListTileProps {
  label: string;
  icon?: ReactNode;
  // A word of your own in the header. Left out, a list with no room for its
  // roll-up as the hero has it there.
  pill?: string;
  entries: StatusListEntry[];
}

const OPENINGS = new Set(['door', 'window', 'garage_door', 'garage', 'gate', 'opening']);

// By the word for rest and not by a list of words for "on": everything a lock can say
// besides Locked is worth a look, and a list never has them all. Jammed was not on
// it, and a pane with a jammed lock said ALL LOCKED.
const isActive = (state: string, when: 'on' | 'off') => isRestState(state) !== (when === 'on');

interface Line extends ListItem {
  segments: readonly StateSegment[];
  tone: (state: string) => StripTone;
}

// The rows, read from the store. One hook for the pane and for its window.
function useLines(entries: readonly StatusListEntry[]): Line[] {
  const classify = useClassifier();
  const env = useHassEnv();
  const ids = entries.map((e) => e.entityId);
  const entities = useEntities(ids);
  // A day for every row: the strip, and what tells a real change from a restart.
  const histories = useStateHistories(ids, DAY_MS);
  // The start of this minute: a grace period may run long, not short.
  const now = useMinute() - MINUTE_MS;
  const held = entities.map((entity, i) => {
    const changed = entity ? Date.parse(entity.last_changed) : NaN;
    return Number.isFinite(changed) ? heldSince(entity!.state, changed, histories[i]) : null;
  });
  const ages = useAges(held, env.locale);

  return entries.map(
    ({ entityId, label, activeWhen = 'on', stateLabels, activeStatus = 'info' }, i): Line => {
      const entity = entities[i];
      const segments = histories[i];
      const { missing } = classify(entityId, entity);
      const word = (state: string): string => {
        const own = state === 'on' ? stateLabels?.on : state === 'off' ? stateLabels?.off : undefined;
        const usual = entity
          ? stateText(
              { ...entity, state },
              { formatEntityState: env.formatEntityState, language: env.locale?.language },
            ).text
          : '';
        return ownWord(own || undefined, usual);
      };
      // The names of the two states, for a list that is all of one kind.
      const domain = entityId.split('.')[0];
      const [on, off] =
        domain === 'cover' ? ['open', 'closed'] : domain === 'lock' ? ['unlocked', 'locked'] : ['on', 'off'];
      // Jammed. Nobody has to have set this row to alarm for that.
      const broken = (state: string): boolean =>
        entity != null && domain === 'lock' && stateText({ ...entity, state }).status === 'alarm';
      const words = {
        active: word(entity && broken(entity.state) ? entity.state : activeWhen === 'on' ? on : off),
        rest: word(activeWhen === 'on' ? off : on),
      };
      const tone = (state: string): StripTone =>
        !isKnownState(state)
          ? 'gap'
          : broken(state)
            ? 'alarm'
            : !isActive(state, activeWhen)
              ? 'rest'
              : activeStatus === 'alarm'
                ? 'alarm'
                : 'active';
      const name = rowName(label, entity, entityId);
      const base = { id: `${i}|${entityId}`, name, words, segments, tone };
      if (missing || !entity) {
        return {
          ...base,
          word: missing?.pill ?? 'No device',
          active: false,
          unknown: true,
          glyph: missing?.kind === 'no-data' ? 'stale' : 'offline',
          since: null,
        };
      }
      const jammed = broken(entity.state);
      const active = jammed || isActive(entity.state, activeWhen);
      const since = held[i];
      // Before the five minutes are over it is only a door that is open.
      const opening = domain === 'cover' || OPENINGS.has(String(entity.attributes.device_class ?? ''));
      const settled = !opening || since == null || now - since.since >= OPEN_GRACE_MS;
      return {
        ...base,
        word: word(entity.state),
        active,
        unknown: false,
        glyph: !active
          ? undefined
          : jammed || activeStatus === 'alarm'
            ? 'alarm'
            : activeStatus === 'warn' && settled
              ? 'warn'
              : undefined,
        since: since && !since.atLeast ? since.since : null,
        held: ages[i] || undefined,
      };
    },
  );
}

const Strip: FC<{ line: Line }> = ({ line }) => (
  <StateStrip bare segments={line.segments} windowMs={DAY_MS} tone={line.tone} />
);

// Doors, lights, pumps: which ones are open, on, running. The hero is the answer
// ("2 open", "All closed"), the rows are the reasons.
export const StatusListTile: FC<StatusListTileProps> = ({ label, icon, pill, entries }) => {
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const lead = useLampLead();
  const [open, setOpen] = useState(false);
  const lines = useLines(entries);
  const history = lines.some((line) => hasStateHistory(line.segments));
  const { hero, context, rowPx, strip, columns } = readPlan(
    usePaneValue((box) => planList(box, entries.length, history)),
  );

  const hasAges = usePaneValue((box) => agesFit(lines, box, columns)) || strip === 'middle';
  const named = usePaneValue((box) => whichOnes(lines, box.w - 2 * INSET_X));

  const wordPx = rowWords(lines.flatMap((l) => [l.word, l.words.active, l.words.rest]));
  // As much as the longest name asks for, within what leaves the strips a day to draw.
  const longest = Math.max(0, ...lines.map((l) => nameWidth(l.name)));
  const namePx = Math.min(cls === 'XL' ? 200 : 144, Math.max(112, longest));
  // In a strip there is no time beside them. The names in full, unless rows would go for
  // that.
  const fullPx = Math.min(COLUMN_PX, Math.max(STRIP_COLUMN_PX, 24 + longest + 8 + wordPx));
  const isRoomy = usePaneValue((box) => stripHolds(box, lines.length, fullPx));

  if (entries.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', { line: 'Nothing in this list yet', action: 'Add a row' })}
        ghost="rows"
      />
    );
  }

  const summary = rollUp(lines);
  const worst = lines.find((l) => l.glyph === 'alarm') ?? lines.find((l) => l.glyph === 'warn');
  const status: TileStatus =
    worst?.glyph === 'alarm' ? 'alarm' : worst ? 'warn' : summary.active ? 'info' : 'idle';
  const row = (line: Line) => (
    <Row
      key={line.id}
      name={line.name}
      word={line.word}
      active={line.active}
      glyph={line.glyph}
      wordPx={wordPx}
      aside={cls === 'W' || !hasAges ? undefined : line.held}
      middle={strip === 'middle' ? <Strip line={line} /> : undefined}
      below={strip === 'below' ? <Strip line={line} /> : undefined}
    />
  );

  // The latest change among them all, for a line that no row repeats.
  const last = Math.max(...lines.map((l) => l.since ?? 0));
  const lastLine = last > 0 ? `Last change ${formatSince(last, { locale })}` : '';
  // A list of one is a state pane: its row would say the hero again.
  const single = lines.length === 1 ? lines[0] : null;
  const line = single
    ? [single.name, single.held].filter(Boolean).join(' ')
    : cls === 'S'
      ? named || lastLine
      : context
        ? lastLine
        : '';

  // How often, for the whole list. Only in the column of an L pane: everywhere
  // else it would cost a row.
  const together = cls === 'L' ? groupStats(lines, locale) : [];

  return (
    <>
      <BaseTile
        entityId={worst?.id.split('|')[1]}
        label={label}
        status={status}
        icon={hero ? undefined : icon}
        indicator={hero ? 'body' : 'header'}
        word={pill ?? (hero ? undefined : summary.text)}
        onClick={() => setOpen(true)}
        primary={
          hero ? (
            <>
              <Annunciator
                status={status === 'alarm' || status === 'warn' ? status : summary.active ? 'active' : 'rest'}
                icon={icon}
              />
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
        context={hero && line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={
          single ? (
            hasStateHistory(single.segments) ? (
              <StateStrip segments={single.segments} windowMs={DAY_MS} tone={single.tone} />
            ) : undefined
          ) : (
            <ListSlot
              rows={lines}
              render={row}
              rowPx={rowPx || 20}
              first={(l) => l.active || l.unknown}
              columnPx={
                cls === 'W' ? (isRoomy ? fullPx : STRIP_COLUMN_PX) : columns > 1 ? COLUMN_PX : undefined
              }
              namePx={strip === 'middle' ? namePx : undefined}
              foot={strip === 'none' ? undefined : <RowAxis middle={strip === 'middle'} wordPx={wordPx} />}
            />
          )
        }
        attrs={together.length > 0 ? <Stats items={together} /> : undefined}
      />
      {open && <StatusListWindow title={label} entries={entries} onClose={() => setOpen(false)} />}
    </>
  );
};

const isEvent = (tone: StripTone) => tone === 'active' || tone === 'alarm';

// "Open, 24 h: 11 times", over all rows. Only when they are all of one kind and
// every one of them knows its day.
function groupStats(lines: readonly Line[], locale: ReturnType<typeof useHassEnv>['locale']) {
  const word = lines[0].words.active;
  if (lines.some((l) => l.words.active !== word)) return [];
  const each = lines.map((l) => stateStats(l.segments, (s) => isEvent(l.tone(s)), word, locale));
  const events = lines.map((l) => tallyStates(l.segments, (s) => isEvent(l.tone(s))).events);
  const known = lines.every((l, i) => hasStateHistory(l.segments) && (each[i].length > 0 || events[i] === 0));
  const total = events.reduce((a, b) => a + b, 0);
  if (!known || total === 0) return [];
  return [{ label: `${word}, 24 h`, value: String(total), unit: total === 1 ? 'time' : 'times' }];
}

// Every row with its day, however many there are.
const StatusListWindow: FC<{ title: string; entries: StatusListEntry[]; onClose: () => void }> = ({
  title,
  entries,
  onClose,
}) => {
  const lines = useLines(entries);
  const wordPx = rowWords(lines.map((l) => l.word));
  return (
    <TileModal title={title} subtitle={rollUp(lines).text} onClose={onClose}>
      <div className="list-window">
        {lines.map((l) => (
          <Row
            key={l.id}
            name={l.name}
            word={l.word}
            active={l.active}
            glyph={l.glyph}
            wordPx={wordPx}
            aside={l.held}
            below={hasStateHistory(l.segments) ? <Strip line={l} /> : undefined}
          />
        ))}
        <RowAxis />
      </div>
    </TileModal>
  );
};
