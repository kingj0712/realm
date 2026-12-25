import type { FC, ReactNode } from 'react';
import { NumberText } from './ContextLine';
import { capsWidth } from './fit';
import { StatusGlyph, type GlyphKind } from './StatusGlyph';

interface RowProps {
  // Whose state this is. Sentence case.
  name: string;
  // The state in a word, natural case: Open, Locked, Running.
  word?: string;
  // The state worth noticing: on, open, unlocked, home, running. A filled dot and
  // a bright word. Rest is a ring and a quiet one.
  active?: boolean;
  // Something is wrong with this one (or its data): the mark replaces the dot.
  glyph?: GlyphKind;
  // In place of the dot: a face, a checkbox. As wide as it is, and in the middle
  // of the whole row, whatever stands under the line. null = nothing there, for a
  // row whose control already shows the state.
  mark?: ReactNode;
  // A second line under the name: "12 min left". For rows of 40px. In a string the
  // numbers brighten when the row is active.
  note?: ReactNode;
  // How long, how much, when: "35 min", "2.4 kW". In front of the word.
  aside?: ReactNode;
  // Px kept for the word (rowWords), so the asides of a list line up.
  wordPx?: number;
  // Between the name and the rest, taking the width there is: a <StateStrip
  // bare>, a <Meter as="bar">. For wide panes.
  middle?: ReactNode;
  // Under the line, for a tall narrow pane that has the height for it.
  below?: ReactNode;
  // At the right end: a <Switch>.
  control?: ReactNode;
  // The whole row is a button. Give it 32px, and 48 on a touch screen
  // (useTouchPx).
  onPress?: () => void;
  // The press ticks a box: read out as one. Draw the box as the `mark`.
  checked?: boolean;
}

// Px that hold the widest of these state words.
export const rowWords = (words: readonly string[]): number => Math.max(0, ...words.map(capsWidth));

// One line of a list: a name and a state (spec 4.8, 7.5). Give it to a
// <ListSlot>, which decides how many there are.
// Notes to self: no hue here in either state. Bright and filled against dim and
// hollow is what separates them, for everybody. Color comes only with `glyph`.
export const Row: FC<RowProps> = ({
  name,
  word,
  active = false,
  glyph,
  mark,
  note,
  aside,
  wordPx,
  middle,
  below,
  control,
  onPress,
  checked,
}) => {
  const classes = ['row'];
  if (active) classes.push('is-active');
  if (glyph === 'offline' || glyph === 'stale') classes.push('is-untrusted');
  if (middle != null) classes.push('has-middle');
  if (mark !== undefined) classes.push('has-mark');
  const body = (
    <>
      <span className="row__line">
        {mark === undefined && (
          <span className="row__mark">
            {glyph ? <StatusGlyph kind={glyph} size={14} /> : <span className="row__dot" />}
          </span>
        )}
        {note == null ? (
          <span className="row__name">{name}</span>
        ) : (
          <span className="row__names">
            <span className="row__name">{name}</span>
            <span className="row__note">
              {typeof note === 'string' ? <NumberText>{note}</NumberText> : note}
            </span>
          </span>
        )}
        {middle != null && <span className="row__middle">{middle}</span>}
        {aside != null && <span className="row__aside">{aside}</span>}
        {word != null && (
          <span className="row__word" style={wordPx ? { minWidth: wordPx } : undefined}>
            {word}
          </span>
        )}
        {control}
      </span>
      {below != null && <span className="row__below">{below}</span>}
    </>
  );
  const line =
    mark === undefined ? (
      body
    ) : (
      <>
        {mark}
        <span className="row__main">{body}</span>
      </>
    );
  if (!onPress) return <div className={classes.join(' ')}>{line}</div>;
  return (
    <button
      type="button"
      role={checked == null ? undefined : 'checkbox'}
      // Read out with a pause between who and when: the pieces have no space of
      // their own between them.
      aria-label={[name, aside, word].filter((s) => typeof s === 'string' && s).join(', ')}
      aria-checked={checked}
      className={`${classes.join(' ')} row--press`}
      onClick={(e) => {
        e.stopPropagation();
        onPress();
      }}
    >
      {line}
    </button>
  );
};
