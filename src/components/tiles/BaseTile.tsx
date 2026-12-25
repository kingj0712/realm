import { useState, type FC, type ReactNode, type KeyboardEvent, type MouseEvent } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { useAlarmBlink } from '../pane/alarmBlink';
import type { CommandView } from '../pane/command';
import {
  GROUP_GAP,
  ROW_PX,
  TREND_MIN,
  footPx,
  footRows,
  listsFigures,
  roomUnderLead,
  type LeadPlace,
} from '../pane/fit';
import { LeadContext } from '../pane/leadContext';
import { MoreContext } from '../pane/moreContext';
import { RequestLine } from '../pane/RequestLine';
import { FootContext, OPEN_CELL, OpenContext, useTouchPx } from '../pane/room';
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

  // ---- controls ----
  // From useCommand(): the request is shown in the accent under the hero, the
  // header says PENDING or SENT, the green mark follows, or the reason it failed.
  // Pass it in every pane that can be operated. It also says that this pane has
  // buttons of its own, so the pane itself is not one (see `operable` below).
  command?: CommandView;
  // There are controls in the body: a list of switches or of boxes to tick. Like
  // a pane with a command or a footer, it is then not a button itself.
  operable?: boolean;

  // ---- body, slots ----
  // Passing `primary` switches the pane to slots; `children` is then ignored.
  // Pass a slot only when it has something in it.
  // null = a pane without a hero: a list that needs the height for its rows. With
  // no context line either, its flex shows in a short pane too.
  primary?: ReactNode; // the hero, or a lamp and a word
  context?: ReactNode; // one line or strip under it
  flex?: ReactNode; // the one block that grows. Not shown at S under a hero.
  attrs?: ReactNode; // <Stats>: under the hero at L, last at T and XL
  micro?: ReactNode; // S only: beside the hero. Ask useMicroFits() first.
  // Its width, when it is not a trend: a dial or a ring is half as wide, and the number
  // beside it keeps its size.
  microPx?: number;
  graphic?: ReactNode; // left column: the tank. Not shown at S and W.
  // A round instrument (dial, ring, compass) whose center number IS the hero.
  // From regular height up it takes the place of primary and context, centered
  // in its own slot. S and W still show primary and context, so pass both.
  visual?: ReactNode;
  // Controls (Button, Segmented, Stepper, Slider), pinned to the bottom. One
  // row, or an array of rows with the main one first: it is the one nearest the
  // bottom edge, and the only one left where there is no room for two.
  // A short pane has no bottom to pin to. There the first row stands to the
  // right of the hero; ask useRoomBeside() before you pass it.
  footer?: ReactNode | readonly ReactNode[];
  // 'under': in an S pane the row takes the place of the context line, across
  // the whole width. For a slider, which wants the width more than the pane
  // wants a second line.
  footerAtS?: 'beside' | 'under';
  // How many rows of controls this pane wants, when that is more than the usual
  // one (two in a tall pane). For a pane whose block under the hero IS its
  // controls. It gets as many as fit; the first ones of `footer` stay.
  footerRows?: number;
  // 'side': at XL the flex block stands beside the hero, the figures and the
  // controls, like it does at L, and not between them. For a picture or a chart
  // that wants the height more than the width.
  flexAtXL?: 'under' | 'side';

  // Instead of the slots: a body that is one thing from edge to edge. A picture, a
  // map, running text, or a missing state.
  children?: ReactNode;
}

// Shared and frozen, so handing one down does not re-render the hero.
const PLACES = new Map<string, LeadPlace>();
function placeOf(graphic: boolean, micro: boolean | number, split: boolean, half: boolean): LeadPlace {
  const key = `${graphic}|${micro}|${split}|${half}`;
  let place = PLACES.get(key);
  if (!place) {
    place = Object.freeze({ graphic, micro, split, half });
    PLACES.set(key, place);
  }
  return place;
}

type SlotProps = Pick<
  BaseTileProps,
  | 'primary'
  | 'context'
  | 'flex'
  | 'attrs'
  | 'micro'
  | 'microPx'
  | 'graphic'
  | 'visual'
  | 'footer'
  | 'footerAtS'
  | 'footerRows'
  | 'flexAtXL'
  | 'command'
>;

// Near misses. The footer, its gaps and the 8px above it (pane.css) take the
// click and do nothing with it, or a finger that lands between two buttons
// opens the details on top of them.
const swallow = (e: MouseEvent) => e.stopPropagation();

// The slotted body. Which slots a size shows is decided here, so no tile has to
// remember that a short pane has no chart; where they go is CSS grid areas in
// pane.css, off the data-pane attributes.
const Slots: FC<SlotProps> = ({
  primary,
  context,
  flex,
  attrs,
  micro,
  microPx,
  graphic,
  visual,
  footer,
  footerAtS = 'beside',
  footerRows,
  flexAtXL = 'under',
  command,
}) => {
  const { cls } = usePaneSize();
  const touch = useTouchPx();
  const wanted = (Array.isArray(footer) ? footer : [footer]).filter((row) => row != null && row !== false);
  const rows = wanted.slice(
    0,
    usePaneValue((box) => footRows(box, footerRows, touch)),
  );
  const foot = usePaneValue((box) => footPx(box, rows.length, touch));
  const figures = usePaneValue((box) => listsFigures(box, foot));
  // A regular pane dragged very low has a hero, a line, and nothing under it.
  const roomy = usePaneValue((box) => roomUnderLead(box, foot) >= TREND_MIN);
  const oneRow = usePaneValue((box) => roomUnderLead(box, foot) >= ROW_PX);
  // On a touch screen that same pane has its controls instead of the line.
  const cramped = usePaneValue((box) => foot > 0 && roomUnderLead(box, foot) < -GROUP_GAP);
  // With the picture beside them at XL the figures share a column with the controls.
  // Three rows for a finger leave them nothing, and the last row was pushed off the pane.
  const roomBetween = usePaneValue((box) => roomUnderLead(box, foot) >= 3 * ROW_PX);
  // Beside the widest graphic, the dial of a timer.
  const pictured = graphic != null || visual != null;
  const across = usePaneValue((box) =>
    cls === 'L' ? Math.floor((box.w - 24 - (pictured ? 184 : 0) + 16) / (OPEN_CELL + 16)) : 0,
  );
  const short = cls === 'S' || cls === 'W';
  const under = cls === 'S' && footerAtS === 'under' && rows.length > 0;
  // What was asked for, or why it did not work, for as long as that is news.
  const news = command && (command.says ?? command.reason) != null ? <RequestLine command={command} /> : null;
  const line = under || cramped ? null : (news ?? context);
  // A list with nothing above it has the whole body, however low the pane is.
  const bare = primary === null && line == null;
  const block = flex != null && (bare || (cls !== 'S' && (cls !== 'M' || roomy)));
  const half = cls === 'XL' && flexAtXL === 'side' && block;
  const show = {
    lead: primary != null || line != null,
    graphic: !short && graphic != null,
    visual: !short && visual != null,
    // Controls beside the hero, or a chart, not both.
    micro: cls === 'S' && micro != null && (rows.length === 0 || under),
    flex: block,
    // At M there is one block under the hero. With no chart to be that block,
    // the figures are.
    attrs: attrs != null && (cls === 'M' ? !block && oneRow : figures && (!half || roomBetween)),
  };
  const classes = ['tile__body', 'tile__body--slots'];
  if (show.graphic) classes.push('has-graphic');
  if (show.visual) classes.push('has-visual');
  if (show.micro) classes.push('has-micro');
  if (show.flex) classes.push('has-flex');
  if (show.attrs) classes.push('has-attrs');
  if (!show.lead && !show.visual) classes.push('no-lead');
  if (rows.length > 0) classes.push('has-foot');
  if (rows.length > 0 && short && !under) classes.push('has-side');
  if (under) classes.push('has-under');
  if (half) classes.push('flex-beside');
  return (
    <FootContext.Provider value={foot}>
      <div className={classes.join(' ')}>
        {show.graphic && <div className="tile__graphic">{graphic}</div>}
        {show.visual ? (
          <div className="tile__visual">{visual}</div>
        ) : (
          show.lead && (
            <div className="tile__lead">
              <LeadContext.Provider
                value={placeOf(show.graphic, show.micro && (microPx ?? true), show.flex, half)}
              >
                {primary != null && <div className="tile__primary">{primary}</div>}
                {line != null && <div className="tile__context">{line}</div>}
              </LeadContext.Provider>
            </div>
          )
        )}
        {show.micro && <div className="tile__micro">{micro}</div>}
        {show.flex && <div className="tile__flex">{flex}</div>}
        {show.attrs && (
          <OpenContext.Provider value={show.flex ? 0 : across}>
            <div className="tile__attrs">{attrs}</div>
          </OpenContext.Provider>
        )}
        {rows.length > 0 && (
          <div className="tile__footer" onClick={swallow}>
            {/* The main row last, at the bottom edge. */}
            {rows
              .map((row, i) => (
                <div key={i} className="tile__foot-row">
                  {row}
                </div>
              ))
              .reverse()}
          </div>
        )}
      </div>
    </FootContext.Provider>
  );
};

// The tag of a command that is out, or that a scene has just taken.
const TAGS: Partial<Record<CommandView['phase'], string>> = { pending: 'Pending', delivered: 'Sent' };

// The mark at the right end of the header. One at most, the worst one.
function glyphFor(p: BaseTileProps, status: TileStatus): GlyphKind | null {
  if (p.indicator === 'body') return null;
  if (status === 'alarm' || status === 'warn') return status;
  if (p.quality === 'offline' || p.quality === 'stale') return p.quality;
  if (status === 'stale') return 'stale';
  return p.advisory ? 'advisory' : null;
}

export const BaseTile: FC<BaseTileProps> = (props) => {
  const {
    label,
    status = 'idle',
    icon,
    onClick,
    word,
    meta,
    tag,
    quality,
    entityId,
    since,
    command,
    footer,
    primary,
    children,
  } = props;
  // Rows of a list in the body that have no line of their own to be counted in.
  const [more, setMore] = useState(0);
  const blinking = useAlarmBlink(`${entityId ?? label}|${since ?? ''}`, status === 'alarm');

  const classes = ['tile', `tile--${status}`];
  if (onClick) classes.push('tile--clickable');
  if (quality) classes.push(`tile--${quality}`);
  // Nothing in Realm can acknowledge an alarm yet, so every active one is
  // unacknowledged. The alarm step takes this class off when it is.
  if (status === 'alarm') classes.push('is-unacked');
  if (blinking) classes.push('is-blinking');
  if (command?.phase === 'confirmed') classes.push('is-confirmed');

  // A pane with buttons of its own cannot be a button as well: a screen reader
  // then reads one long name and never finds the ones inside. It is a group, and
  // what opens the details by keyboard is its label. A click or a tap anywhere
  // on the pane still does.
  const operable = props.operable || command != null || footer != null;
  const pressable = onClick != null && !operable;

  const handleKey = pressable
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
  const request = command && TAGS[command.phase];
  // One indicator: a request that is out is worth more than the state word.
  const state = request ? undefined : word;
  return (
    <div
      className={classes.join(' ')}
      onClick={onClick}
      onKeyDown={handleKey}
      role={pressable ? 'button' : operable ? 'group' : undefined}
      tabIndex={pressable ? 0 : undefined}
      aria-label={operable ? label : undefined}
    >
      <div className="tile__header">
        <span className="tile__label-group">
          {icon && <span className="tile__icon">{icon}</span>}
          {operable && onClick ? (
            <button
              type="button"
              className="tile__label tile__open"
              aria-label={`${label}, details`}
              onClick={(e) => {
                e.stopPropagation();
                onClick();
              }}
            >
              {label}
            </button>
          ) : (
            <span className="tile__label">{label}</span>
          )}
        </span>
        {(meta != null || more > 0 || state || tag || request || glyph) && (
          <span className="tile__aside">
            {meta != null && <span className="tile__meta">{meta}</span>}
            {more > 0 && <span className="tile__more">+{more} more</span>}
            {state && <span className="tile__word">{state}</span>}
            {tag && <span className="tile__tag">{tag}</span>}
            {request && <span className="tile__tag tile__tag--operator">{request}</span>}
            {glyph && <StatusGlyph kind={glyph} blinking={blinking} />}
          </span>
        )}
      </div>
      {/* What the accent line says to an eye. A refusal has the toast, which speaks. */}
      {command && (
        <span className="sr-only" role="status">
          {[command.says, request].filter(Boolean).join(', ')}
        </span>
      )}
      <MoreContext.Provider value={setMore}>
        {primary !== undefined ? <Slots {...props} /> : <div className="tile__body">{children}</div>}
      </MoreContext.Provider>
    </div>
  );
};
