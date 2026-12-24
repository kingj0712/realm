import type { FC, ReactNode } from 'react';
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
  aside,
  wordPx,
  middle,
  below,
  control,
  onPress,
}) => {
  const classes = ['row'];
  if (active) classes.push('is-active');
  if (glyph === 'offline' || glyph === 'stale') classes.push('is-untrusted');
  if (middle != null) classes.push('has-middle');
  const line = (
    <>
      <span className="row__line">
        <span className="row__mark">
          {glyph ? <StatusGlyph kind={glyph} size={14} /> : <span className="row__dot" />}
        </span>
        <span className="row__name">{name}</span>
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
  if (!onPress) return <div className={classes.join(' ')}>{line}</div>;
  return (
    <button
      type="button"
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
