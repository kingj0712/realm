import type { FC, ReactNode, KeyboardEvent } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { useAlarmBlink } from '../pane/alarmBlink';
import { TREND_MIN, listsFigures, roomUnderLead, type LeadPlace } from '../pane/fit';
import { LeadContext } from '../pane/leadContext';
import { StatusGlyph, type GlyphKind } from '../pane/StatusGlyph';

// What a pane knows about its process. Notes to self (spec 6.2):
// - ok, info and idle all LOOK the same: a normal pane is neutral, and which
//   of the three it is only shows in how bright its state word is. Use ok for
//   "checked against a rule and fine", info for "on, running, heating,
//   recording", idle for everything else.
// - warn is "look soon" (Priority 2), alarm is "act now" (Priority 1: water,
//   smoke, CO, freezer, intruder). Something nobody has to act on is neither,
//   however exciting it is.
// - stale is about the data, not the process: the reading is old or missing.
export type TileStatus = 'ok' | 'warn' | 'alarm' | 'info' | 'stale' | 'idle';

interface BaseTileProps {
  label: string;
  status?: TileStatus;
  // Optional icon rendered to the left of the label.
  icon?: ReactNode;
  onClick?: () => void;

  // ---- header, right side ----
  // The state in one word, natural case: Closed, Idle, Heating. Leave it out
  // when the hero already says it.
  word?: string;
  // The old name of `word`. Unmigrated tiles also put counts and ages in it.
  pill?: string;
  // Counts, measures and ages: "5 recent", "129 of 275 gal". Hidden under
  // 200px wide.
  meta?: ReactNode;
  // Setup and operator states only: DEMO, SETUP, SAMPLE. The one boxed thing.
  tag?: string;
  // Worth knowing, nothing to do about it soon (trash tomorrow, filter due).
  advisory?: boolean;
  // Why the data is not to be trusted. Draws the mark and the dashed edge.
  quality?: 'stale' | 'offline' | 'setup';
  // 'body' = the pane carries its own indicator (an Annunciator), so the
  // header must not draw a second one.
  indicator?: 'header' | 'body';
  // Whose alarm this is, so its 60 second blink belongs to the alarm and not to
  // this mount. The label stands in when it is left out.
  entityId?: string;
  // entity.last_changed, and ONLY for an on/off entity. A number changes while it
  // is in alarm, and every reading would count as a new one (alarmBlink.ts).
  since?: string;

  // ---- body, slots ----
  // Passing `primary` switches the pane to slots; `children` is then ignored.
  // Pass a slot only when it has something in it.
  primary?: ReactNode; // the hero, or a lamp and a word
  context?: ReactNode; // one line or strip under it
  flex?: ReactNode; // the one block that grows. Not shown at S.
  attrs?: ReactNode; // <Stats>: under the hero at L, last at T and XL
  micro?: ReactNode; // S only: beside the hero. Ask useMicroFits() first.
  graphic?: ReactNode; // left column: the tank. Not shown at S and W.
  // A round instrument (dial, ring, compass) whose center number IS the hero.
  // From regular height up it takes the place of primary and context, centered
  // in its own slot. S and W still show primary and context, so pass both.
  visual?: ReactNode;
  footer?: ReactNode; // controls, pinned to the bottom

  // Everything an unmigrated tile draws.
  children?: ReactNode;
}

// Shared and frozen, so handing one down does not re-render the hero.
const PLACES = new Map<string, LeadPlace>();
function placeOf(graphic: boolean, micro: boolean, split: boolean): LeadPlace {
  const key = `${graphic}|${micro}|${split}`;
  let place = PLACES.get(key);
  if (!place) {
    place = Object.freeze({ graphic, micro, split });
    PLACES.set(key, place);
  }
  return place;
}

type SlotProps = Pick<
  BaseTileProps,
  'primary' | 'context' | 'flex' | 'attrs' | 'micro' | 'graphic' | 'visual' | 'footer'
>;

// The slotted body. Which slots a size shows is decided here, so no tile has to
// remember that a short pane has no chart; where they go is CSS grid areas in
// pane.css, off the data-pane attributes.
const Slots: FC<SlotProps> = ({ primary, context, flex, attrs, micro, graphic, visual, footer }) => {
  const { cls } = usePaneSize();
  const figures = usePaneValue(listsFigures);
  // A regular pane dragged very low has a hero, a line, and nothing under it.
  const roomy = usePaneValue((box) => roomUnderLead(box) >= TREND_MIN);
  const short = cls === 'S' || cls === 'W';
  const block = flex != null && cls !== 'S' && (cls !== 'M' || roomy);
  const show = {
    graphic: !short && graphic != null,
    visual: !short && visual != null,
    micro: cls === 'S' && micro != null,
    flex: block,
    // At M there is one block under the hero. With no chart to be that block,
    // the figures are.
    attrs: attrs != null && (cls === 'M' ? !block : figures),
  };
  const classes = ['tile__body', 'tile__body--slots'];
  if (show.graphic) classes.push('has-graphic');
  if (show.visual) classes.push('has-visual');
  if (show.micro) classes.push('has-micro');
  if (show.flex) classes.push('has-flex');
  if (show.attrs) classes.push('has-attrs');
  return (
    <div className={classes.join(' ')}>
      {show.graphic && <div className="tile__graphic">{graphic}</div>}
      {show.visual ? (
        <div className="tile__visual">{visual}</div>
      ) : (
        <div className="tile__lead">
          <LeadContext.Provider value={placeOf(show.graphic, show.micro, show.flex)}>
            <div className="tile__primary">{primary}</div>
            {context != null && <div className="tile__context">{context}</div>}
          </LeadContext.Provider>
        </div>
      )}
      {show.micro && <div className="tile__micro">{micro}</div>}
      {show.flex && <div className="tile__flex">{flex}</div>}
      {show.attrs && <div className="tile__attrs">{attrs}</div>}
      {footer != null && <div className="tile__footer">{footer}</div>}
    </div>
  );
};

// The mark at the right end of the header. One at most, the worst one.
function glyphFor(p: BaseTileProps, status: TileStatus): GlyphKind | null {
  if (p.indicator === 'body') return null;
  if (status === 'alarm' || status === 'warn') return status;
  if (p.quality === 'offline' || p.quality === 'stale') return p.quality;
  // Tiles that have not moved to MissingTile say it with a pill.
  if (status === 'stale' && p.quality == null) return p.pill === 'unavail' ? 'offline' : 'stale';
  return p.advisory ? 'advisory' : null;
}

export const BaseTile: FC<BaseTileProps> = (props) => {
  const {
    label,
    status = 'idle',
    icon,
    onClick,
    word,
    pill,
    meta,
    tag,
    quality,
    entityId,
    since,
    primary,
    children,
  } = props;
  const blinking = useAlarmBlink(`${entityId ?? label}|${since ?? ''}`, status === 'alarm');

  const classes = ['tile', `tile--${status}`];
  if (onClick) classes.push('tile--clickable');
  if (quality) classes.push(`tile--${quality}`);
  // Nothing in Realm can acknowledge an alarm yet, so every active one is
  // unacknowledged. The alarm step takes this class off when it is.
  if (status === 'alarm') classes.push('is-unacked');
  if (blinking) classes.push('is-blinking');

  const handleKey = onClick
    ? (e: KeyboardEvent<HTMLDivElement>) => {
        // Only keys pressed on the tile itself open it. keydown bubbles, so
        // without this guard Enter or Space on a button inside the tile (a
        // thermostat stepper, a vehicle lock) was swallowed here and opened
        // the modal instead of pressing that button.
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }
    : undefined;

  const glyph = glyphFor(props, status);
  const state = word ?? pill;
  return (
    <div
      className={classes.join(' ')}
      onClick={onClick}
      onKeyDown={handleKey}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="tile__header">
        <span className="tile__label-group">
          {icon && <span className="tile__icon">{icon}</span>}
          <span className="tile__label">{label}</span>
        </span>
        {(meta != null || state || tag || glyph) && (
          <span className="tile__aside">
            {meta != null && <span className="tile__meta">{meta}</span>}
            {state && <span className="tile__pill">{state}</span>}
            {tag && <span className="tile__tag">{tag}</span>}
            {glyph && <StatusGlyph kind={glyph} blinking={blinking} />}
          </span>
        )}
      </div>
      {primary !== undefined ? <Slots {...props} /> : <div className="tile__body">{children}</div>}
    </div>
  );
};
