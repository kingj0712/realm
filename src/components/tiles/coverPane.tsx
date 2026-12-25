import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Button,
  ContextLine,
  Hero,
  Slider,
  StateWord,
  buttonsWidth,
  coverCommand,
  coverPositionCommand,
  isRestState,
  positionOf,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useStateStory,
  type CommandSpec,
} from '../pane';

// CoverEntityFeature. A cover that does not say what it can do is taken for one
// that can do all of it.
const SET_POSITION = 4;
const STOP = 8;
const SET_TILT = 128;
const can = (entity: HassEntity, feature: number): boolean => {
  const features = entity.attributes.supported_features;
  return typeof features !== 'number' || (features & feature) !== 0;
};

const open = (position: number) => `${position}% open`;

const tiltCommand = (tilt: number): CommandSpec => ({
  domain: 'cover',
  service: 'set_cover_tilt_position',
  data: { tilt_position: tilt },
  value: `tilt:${tilt}`,
  done: (e) => Math.abs(Number(e.attributes.current_tilt_position) - tilt) <= 2,
});

export interface CoverPaneProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // What hangs in the window: the slats, the two panels.
  drawing: ReactNode;
  // Which way it moves, for the mark of a position that is asked for.
  travel: 'down' | 'apart';
}

// A blind or a pair of curtains: a window that shows how far it is really open,
// the position to drag, and the three buttons. BlindsTile and CurtainTile only
// differ in what hangs in it.
export const CoverPane: FC<CoverPaneProps> = ({ entityId, label, icon, drawing, travel }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls, w } = usePaneSize();
  // By day the open part of the window lets light in.
  const night = useEntity('sun.sun')?.state === 'below_horizon';
  const [draft, setDraft] = useState<number | null>(null);
  const [details, setDetails] = useState(false);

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
  // Beside the window a count and its label need this much, or they are cut.
  const roomForFigures = usePaneValue((box) => box.w >= 264);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const { state } = entity;
  const moving = state === 'opening' || state === 'closing';
  const reported = positionOf(entity);
  const at = reported ?? (isRestState(state) ? 0 : 100);
  const asked = typeof command.value === 'number' ? command.value : undefined;
  const wanted = draft ?? asked;
  const shown = wanted ?? at;
  const slides = reported != null && can(entity, SET_POSITION);
  const pending = command.phase === 'pending';

  // At both ends the word says it better than the number.
  const word = !moving && wanted == null && (at === 0 || at === 100);
  const line = moving
    ? describe(state)
    : word
      ? story.line
      : [describe(state), story.line.charAt(0).toLowerCase() + story.line.slice(1)].filter(Boolean).join(' ');

  const picture = (mini: boolean) => (
    <span
      className={`window${mini ? ' window--mini' : ''}${night ? ' is-night' : ''}`}
      style={
        {
          '--open': at / 100,
          '--asked': wanted == null ? undefined : wanted / 100,
          '--tilt': Number(entity.attributes.current_tilt_position ?? 0) / 100 || 0,
        } as CSSProperties
      }
      aria-hidden
    >
      {drawing}
      {wanted != null && !mini && <span className={`window__asked window__asked--${travel}`} />}
    </span>
  );

  const slider = (
    <Slider
      label={`${friendly} position`}
      value={at}
      requested={asked}
      format={open}
      pending={pending && asked != null}
      onDraft={setDraft}
      onCommit={(position) => command.send(coverPositionCommand(position))}
    />
  );
  const press = (action: 'open' | 'close' | 'stop') =>
    command.send({ ...coverCommand(action, entity), value: action });
  const button = (action: 'open' | 'stop' | 'close', verb: string, idle: boolean) => (
    <Button
      key={action}
      label={verb}
      name={`${verb} ${friendly}`}
      pending={pending && command.value === action}
      disabled={idle}
      onPress={() => press(action)}
    />
  );
  const opener = button('open', 'Open', !moving && at === 100);
  const closer = button('close', 'Close', !moving && at === 0);
  const stopper = can(entity, STOP) && button('stop', 'Stop', !moving);
  const three = [opener, stopper, closer].filter(Boolean);
  // Two fit in half a phone: the two there are, or the one that stops it.
  const buttons = w !== 'narrow' ? three : moving && stopper ? [stopper] : [opener, closer];

  const short = cls === 'S' || cls === 'W';
  const wide = cls === 'L' || cls === 'XL';
  // In a short pane the slider has the whole second line. A cover that has none gets
  // the one button that changes something, or both where only that line is left.
  const one = moving && stopper ? stopper : at === 0 ? opener : closer;
  const tight = slides || !beside;
  const footer =
    cls === 'S'
      ? [slides ? slider : beside ? one : <>{buttons}</>]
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
            slides ? (
              <div className="flex-control">{slider}</div>
            ) : (
              story.flex
            )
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
          onClose={() => setDetails(false)}
          controls={
            <>
              {slides && <Named name="Position">{slider}</Named>}
              {can(entity, SET_TILT) && typeof entity.attributes.current_tilt_position === 'number' && (
                <Named name="Slats">
                  <Slider
                    label={`${friendly} slats`}
                    value={entity.attributes.current_tilt_position}
                    format={open}
                    onCommit={(tilt) => command.send(tiltCommand(tilt))}
                  />
                </Named>
              )}
              <div className="control-row">{three}</div>
            </>
          }
        />
      )}
    </>
  );
};
