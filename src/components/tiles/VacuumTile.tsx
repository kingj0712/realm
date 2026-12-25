import { useState, type FC, type ReactNode } from 'react';
import { mdiRobotVacuum } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { RobotVacuum } from './RobotVacuum';
import { SUCTION, fanSpeedsOf, suctionCommand, vacuumActions, type VacuumAction } from './vacuum';
import { siblingId, useEntity, useEntityDisplay, useHass, useHassEnv } from '../../hass';
import { parseNumber } from '../../format/value';
import { sentenceCase, stateText } from '../../format/stateText';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  Annunciator,
  Button,
  ContextLine,
  DAYS_MIN,
  Meter,
  Segmented,
  StateWord,
  Stats,
  TagRow,
  askedText,
  attrText,
  buttonsWidth,
  isAsked,
  isPending,
  isRestState,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomFor,
  useRoomInRow,
  useStateStory,
  type Stat,
} from '../pane';

interface VacuumTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // The sensor with its battery. Left out, the one of the same device is taken.
  batteryEntityId?: string;
}

const STATES = ['docked', 'cleaning', 'returning', 'paused', 'idle', 'error'];
// It goes home by itself long before this. Under it something kept it from doing so.
const LOW = 20;

// A robot vacuum: what it is doing is the hero, the robot is the picture, and the
// buttons are what can be done about it now.
export const VacuumTile: FC<VacuumTileProps> = ({ entityId, label, icon, batteryEntityId }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const store = useHass();
  const power = useEntity(batteryEntityId || siblingId(store, env, entityId, 'battery'));
  const command = useCommand(entityId);
  const { cls, w, h } = usePaneSize();
  // The robot is 96px, and beside it a figure and its label need as much again.
  const roomForGraphic = usePaneValue((box) => box.w >= 230);
  const roomForBoth = useRoomFor(40, 1);
  const roomForSuction = usePaneValue((box) => box.w >= 264 || box.w < 230);
  const lead = useLampLead();
  const [open, setOpen] = useState(false);
  const entity = display.missing ? null : display.entity;

  const describe = (state: string): string =>
    entity
      ? stateText(
          { ...entity, state },
          { formatEntityState: env.formatEntityState, language: env.locale?.language },
        ).text
      : '';
  const words = STATES.map(describe);
  const story = useStateStory({
    entity,
    describe: (state) => ({
      text: describe(state),
      tone: state === 'error' ? 'warn' : isRestState(state) || state === 'paused' ? 'rest' : 'active',
    }),
    activeWord: describe('cleaning'),
    quiet: 'Has not cleaned',
  });
  // Home Assistant took battery_level out of the vacuum entity and made it a sensor. An
  // integration of somebody's own can still send it.
  const charge = parseNumber(power?.state) ?? parseNumber(entity?.attributes.battery_level);
  const battery = charge == null ? null : Math.round(charge);
  const actions = entity ? vacuumActions(entity) : [];
  // Some integrations say what is wrong.
  const trouble = entity?.state === 'error' ? attrText(entity, 'error') : undefined;
  const since = trouble ?? story.line;
  const short = h === 'short';
  const line = short && battery != null && !trouble ? `Battery ${battery}%, ${lower(since)}` : since;
  const beside = useRoomBeside({ words }, lead, buttonsWidth([actions[0]?.label ?? '']), line);

  // Beside two buttons there is no room for three days on a small laptop.
  const roomForDays = useRoomInRow(DAYS_MIN, buttonsWidth(actions.map((action) => action.label)));

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity) return <MissingTile label={friendly} icon={icon} state={display.missing!} />;

  const { state } = entity;
  const active = !isRestState(state) && state !== 'paused';
  const wrong = state === 'error';
  const low = battery != null && battery < LOW;
  const send = ({ spec }: VacuumAction) => command.send(spec);
  const button = (action: VacuumAction) => (
    <Button
      key={action.label}
      label={action.label}
      name={`${action.label}, ${friendly}`}
      asked={isAsked(command, action.spec.topic!, action.spec.value)}
      pending={isPending(command, action.spec.topic!, action.spec.value)}
      onPress={() => send(action)}
    />
  );

  const speeds = fanSpeedsOf(entity);
  const speed = attrText(entity, 'fan_speed') ?? '';
  const suction = (named = false) =>
    speeds.length > 1 && (
      <Segmented
        label="Suction"
        options={speeds.map((s) => ({ value: s, label: sentenceCase(s) }))}
        value={speed}
        requested={askedText(command, SUCTION)}
        pending={isPending(command, SUCTION)}
        showName={named}
        onSelect={(s) => command.send(suctionCommand(s))}
      />
    );

  const graphic = !short && roomForGraphic;
  // In a tall phone pane the word is too big to share its line with the square.
  const square = !graphic && !(w === 'narrow' && h === 'tall');
  const batteryStat: Stat[] =
    battery == null ? [] : [{ label: 'Battery', value: String(battery), unit: '%' }];
  const speedStat: Stat[] = speed ? [{ label: 'Suction', value: sentenceCase(speed) }] : [];
  // The drawing has the battery in its ring; the number is said once, here.
  const figures = graphic ? (
    <Stats items={[...batteryStat, ...((cls === 'M' && roomForSuction) || cls === 'L' ? speedStat : [])]} />
  ) : (
    <>
      {battery != null && (
        <Meter
          label="Battery"
          value={battery}
          text={String(battery)}
          unit="%"
          thresholds={{ warn: { lt: LOW } }}
        />
      )}
      {cls === 'M' && roomForBoth && speedStat.map((s) => <TagRow key={s.label} {...s} />)}
    </>
  );

  const buttons = actions.length > 0 && <>{actions.map(button)}</>;
  const rows =
    cls === 'XL'
      ? [
          (buttons || speeds.length > 1) && (
            <div className="control-deck">
              {suction()}
              <div className="control-row">{buttons}</div>
            </div>
          ),
        ]
      : cls === 'S'
        ? [beside && actions.length > 0 && button(actions[0])]
        : cls === 'T'
          ? [buttons, suction()]
          : [buttons];
  const footer = rows.filter(Boolean);

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={square ? undefined : icon}
        status={wrong ? 'warn' : active ? 'info' : 'idle'}
        since={entity.last_changed}
        indicator={square ? 'body' : 'header'}
        meta={story.held}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            {square && (
              <Annunciator
                status={wrong ? 'warn' : active ? 'active' : 'rest'}
                icon={icon ?? <Icon path={mdiRobotVacuum} />}
              />
            )}
            <StateWord text={describe(state)} words={words} active={active} lead={square ? lead : 0} />
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        graphic={
          graphic ? (
            <RobotVacuum
              battery={battery}
              low={low}
              cleaning={state === 'cleaning'}
              docked={state === 'docked'}
            />
          ) : undefined
        }
        flex={cls === 'M' || (cls === 'T' && !graphic) || !roomForDays ? undefined : story.flex}
        attrs={cls === 'W' ? undefined : figures}
        footer={footer.length > 0 ? footer : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={describe(state)}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            <>
              {buttons && <div className="control-row">{buttons}</div>}
              {suction(true)}
            </>
          }
        />
      )}
    </>
  );
};

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
