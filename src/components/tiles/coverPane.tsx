import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { useQuestion } from './useQuestion';
import { useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Button,
  COVER_ACTIONS,
  ContextLine,
  DAYS_MIN,
  Hero,
  MOVE,
  SLIDER_MIN,
  Slider,
  StateWord,
  TILT,
  askedNumber,
  asksFirst,
  buttonsWidth,
  coverCan,
  coverCommand,
  coverIdle,
  coverPositionCommand,
  isAsked,
  isPending,
  isRestState,
  isTiltOnly,
  positionOf,
  slatsOpen,
  takesPosition,
  takesTilt,
  tiltCommand,
  tiltOf,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomInRow,
  useStateStory,
  useTouchPx,
  type Ask,
  type CommandSpec,
  type CoverAction,
} from '../pane';
import { COL_GAP, INSET_X, lineWidth } from '../pane/fit';

const open = (position: number) => `${position}% open`;
const VERBS: Record<CoverAction, string> = { open: 'Open', stop: 'Stop', close: 'Close' };

export interface CoverPaneProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Ask before it opens. Left out, it does for a garage, a gate and a door.
  ask?: Ask;
  // What hangs in the window: the slats, the two panels.
  drawing: ReactNode;
  // Which way it moves, for the mark of a position that is asked for.
  travel: 'down' | 'apart';
}

// A blind or a pair of curtains: a window that shows how far it is really open,
// the position to drag, and the three buttons. BlindsTile and CurtainTile only
// differ in what hangs in it.
export const CoverPane: FC<CoverPaneProps> = ({ entityId, label, icon, ask, drawing, travel }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls, w } = usePaneSize();
  // By day the open part of the window lets light in.
  const night = useEntity('sun.sun')?.state === 'below_horizon';
  const [draft, setDraft] = useState<number | null>(null);
  const [details, setDetails] = useState(false);
  const { ask: question, question: asking } = useQuestion();
  const touch = useTouchPx();

  const describe = (state: string): string =>
    display.entity
      ? stateText(
          { ...display.entity, state },
          { formatEntityState: env.formatEntityState, language: env.locale?.language },
        ).text
      : '';
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) => ({ text: describe(state), tone: isRestState(state) ? 'rest' : 'active' }),
    activeWord: describe('open'),
    quiet: 'No change',
  });

  const words = [describe('open'), describe('closed')];
  const beside = useRoomBeside({ words }, lead, buttonsWidth(['Close']), story.line);
  // Three buttons in the row of a short wide pane leave this much for the slider, or
  // for the days. On a small laptop it is neither, and the details have the slider.
  const threePx = buttonsWidth(COVER_ACTIONS.map((action) => VERBS[action]));
  const roomToSlide = useRoomInRow(SLIDER_MIN, threePx);
  const roomForDays = useRoomInRow(DAYS_MIN, threePx);
  // Beside the window a count and its label need this much, or they are cut.
  const roomForFigures = usePaneValue((box) => box.w >= 264);
  // And so does the line under the number. The window takes 42% of the pane, up to
  // 136px (controls.css); in the other sizes the line has the width to itself.
  const textPx = usePaneValue((box) =>
    cls === 'M' || cls === 'T'
      ? Math.floor(box.w - 2 * INSET_X - Math.min(136, box.w * 0.42) - COL_GAP)
      : Infinity,
  );

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const { state } = entity;
  const moving = state === 'opening' || state === 'closing';
  // Slats that only turn: how far open they stand is all there is to say, and they never
  // leave the window.
  const turns = isTiltOnly(entity) && tiltOf(entity) != null;
  const reported = turns ? slatsOpen(entity) : positionOf(entity);
  const at = reported ?? (isRestState(state) ? 0 : 100);
  const asked = askedNumber(command, MOVE);
  const wanted = draft ?? asked;
  const shown = wanted ?? at;
  const slides = takesPosition(entity);

  // At both ends the word says it better than the number.
  const word = !moving && wanted == null && (at === 0 || at === 100);
  const lines = word
    ? [story.line, `For ${story.held}`]
    : [
        [describe(state), story.line.charAt(0).toLowerCase() + story.line.slice(1)].filter(Boolean).join(' '),
        story.line,
        `For ${story.held}`,
      ];
  // Nothing is known about how long: then the first one is empty, or the state alone.
  const line = moving
    ? describe(state)
    : story.held
      ? (lines.find((text) => lineWidth(text) <= textPx) ?? lines[lines.length - 1])
      : lines[0];

  const picture = (mini: boolean) => (
    <span
      className={`window${mini ? ' window--mini' : ''}${night ? ' is-night' : ''}`}
      style={
        {
          '--open': turns ? 0 : at / 100,
          '--asked': wanted == null ? undefined : wanted / 100,
          '--tilt': tiltOf(entity) == null ? 0 : slatsOpen(entity) / 100,
        } as CSSProperties
      }
      aria-hidden
    >
      {drawing}
      {wanted != null && !mini && <span className={`window__asked window__asked--${travel}`} />}
    </span>
  );

  const act = (spec: CommandSpec, verb: string, message?: string) => {
    if (!asksFirst(spec, entity, ask)) command.send(spec);
    else question({ verb, name: friendly, message, onYes: () => command.send(spec) });
  };
  const slider = (
    <Slider
      label={`${friendly} position`}
      value={at}
      requested={asked}
      format={open}
      pending={asked != null && isPending(command, MOVE)}
      onDraft={setDraft}
      onCommit={(position) =>
        act(coverPositionCommand(position), 'Open', `Open ${friendly} to ${position}%?`)
      }
    />
  );
  const button = (action: CoverAction) => {
    const spec = coverCommand(action, entity);
    return coverCan(entity, action) ? (
      <Button
        key={action}
        label={VERBS[action]}
        name={`${VERBS[action]} ${friendly}`}
        asked={isAsked(command, spec.topic!, action)}
        pending={isPending(command, spec.topic!, action)}
        disabled={coverIdle(entity, action)}
        onPress={() => (action === 'open' ? act(spec, VERBS.open) : command.send(spec))}
      />
    ) : null;
  };
  const opener = button('open');
  const closer = button('close');
  const stopper = button('stop');
  const three = [opener, stopper, closer].filter(Boolean);
  // Two fit in half a phone: the two there are, or the one that stops it.
  const buttons = w !== 'narrow' ? three : moving && stopper ? [stopper] : [opener, closer].filter(Boolean);

  const short = cls === 'S' || cls === 'W';
  const wide = cls === 'L' || cls === 'XL';
  // In a short pane the slider has the whole second line. A cover that has none gets
  // the one button that changes something, or both where only that line is left. So
  // does a finger: 32px under the word there is no room to take hold of a handle.
  const one = moving && stopper ? stopper : at === 0 ? (opener ?? closer) : (closer ?? opener);
  const drag = slides && touch <= 32;
  const tight = drag || !beside;
  const footer =
    cls === 'S'
      ? [drag ? slider : beside ? one : <>{buttons}</>]
      : cls === 'W'
        ? [<>{three}</>]
        : [<>{buttons}</>, slides ? slider : null];

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={moving ? 'info' : 'idle'}
        meta={story.held}
        command={command}
        onClick={() => setDetails(true)}
        primary={
          <>
            {short && <span className="annunciator annunciator--window">{picture(true)}</span>}
            {word ? (
              <StateWord text={describe(state)} words={words} active={at > 0} lead={short ? lead : 0} />
            ) : (
              <Hero
                value={String(shown)}
                unit="%"
                requested={wanted != null && wanted !== at}
                lead={short ? lead : 0}
              />
            )}
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        // The window is the picture: beside the hero while the pane is narrow, and
        // the whole other half where it is wide.
        graphic={wide ? undefined : picture(false)}
        flex={
          wide ? (
            <div className="window-slot">{picture(false)}</div>
          ) : cls === 'W' ? (
            slides && roomToSlide ? (
              <div className="flex-control">{slider}</div>
            ) : !slides && roomForDays ? (
              story.flex
            ) : undefined
          ) : cls === 'T' && (slides || w !== 'narrow') ? (
            story.flex
          ) : undefined
        }
        flexAtXL="side"
        attrs={cls === 'W' || !roomForFigures ? undefined : story.attrs}
        footerAtS={tight ? 'under' : 'beside'}
        footerRows={2}
        footer={footer.filter(Boolean)}
      />
      {details && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={describe(state)}
          command={command}
          onClose={() => setDetails(false)}
          controls={
            <>
              {slides && <Named name="Position">{slider}</Named>}
              {takesTilt(entity) && (
                <Named name="Slats">
                  <Slider
                    label={`${friendly} slats`}
                    value={tiltOf(entity) ?? 0}
                    requested={askedNumber(command, TILT)}
                    pending={isPending(command, TILT)}
                    format={(tilt) => open(slatsOpen(entity, tilt))}
                    onCommit={(tilt) => command.send(tiltCommand(tilt, entity))}
                  />
                </Named>
              )}
              <div className="control-row">{three}</div>
            </>
          }
        />
      )}
      {asking}
    </>
  );
};
