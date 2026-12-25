import { useState, type FC, type ReactNode } from 'react';
import { mdiCheckboxBlankOutline, mdiCheckboxMarked } from '@mdi/js';
import { Icon } from '../Icon';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import { TASK_PX, TASK_PX_XL, dueText, isDone, isLate, planTodo, readTodoPlan } from './todo';
import {
  MINUTE_MS,
  hasStatus,
  useEntityDisplay,
  useHassEnv,
  useTodoItems,
  useTodoSource,
  type LiveSource,
  type TodoItem,
} from '../../hass';
import { describeMissing, notAvailable } from '../../format/missing';
import { parseNumber } from '../../format/value';
import {
  ContextLine,
  Hero,
  ListSlot,
  Row,
  StateWord,
  askedText,
  supports,
  useCommand,
  useMinute,
  usePaneSize,
  usePaneValue,
  useTouchPx,
  type Command,
  fitLine,
} from '../pane';
import { INSET_X } from '../pane/fit';

interface TodoListTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Also give the finished ones a row, under the open ones, where there is room.
  showCompleted?: boolean;
}

const NO_TASKS: TodoItem[] = [];
// TodoListEntityFeature.UPDATE_TODO_ITEM
const CAN_UPDATE = 4;

const keyOf = (item: TodoItem, i: number) => item.uid ?? `${i} ${item.summary}`;

function tick(command: Command, list: LiveSource<TodoItem[]>, item: TodoItem) {
  const { uid } = item;
  if (uid == null) return;
  const status = isDone(item) ? 'needs_action' : 'completed';
  command.send({
    domain: 'todo',
    service: 'update_item',
    data: { item: uid, status },
    what: `${isDone(item) ? 'Not done after all' : 'Ticking off'}, ${item.summary}`,
    // Every task is a request of its own: two ticked one after the other stay
    // ticked, and each is reported when it goes wrong.
    topic: uid,
    value: status,
    follows: {
      watch: list.watch,
      done: () => {
        const { data } = list.read();
        return data != null && hasStatus(data, item, status);
      },
    },
  });
}

interface TaskProps {
  item: TodoItem;
  command: Command;
  now: number;
  // Left out for a list that takes no ticks: its rows have no box.
  onTick?: (item: TodoItem) => void;
  // A row under 40px: one line of text.
  low?: boolean;
}

const Task: FC<TaskProps> = ({ item, command, now, onTick, low = false }) => {
  const { locale } = useHassEnv();
  const done = isDone(item);
  // On its way: the box shows what was asked for, in the color of a request.
  const wanted = item.uid != null && askedText(command, item.uid) === (done ? 'needs_action' : 'completed');
  const late = isLate(item, now, locale);
  const box = <Icon path={done !== wanted ? mdiCheckboxMarked : mdiCheckboxBlankOutline} size={20} />;
  // One without a uid keeps the place of the box, so the names stay on one line.
  const tickable = onTick != null && item.uid != null;
  return (
    <div
      className={`task${low ? ' task--low' : ''}${done ? ' is-done' : ''}${late ? ' is-late' : ''}${wanted ? ' is-asked' : ''}`}
    >
      <Row
        name={item.summary}
        mark={onTick ? <span className={`task__box${tickable ? '' : ' is-empty'}`}>{box}</span> : null}
        aside={dueText(item, now, locale) || undefined}
        checked={tickable ? done : undefined}
        onPress={tickable ? () => onTick(item) : undefined}
      />
    </div>
  );
};

// A to-do list: how many are left, and the ones to tick off.
export const TodoListTile: FC<TodoListTileProps> = ({ entityId, label, icon, showCompleted = true }) => {
  const display = useEntityDisplay(entityId);
  const list = useTodoItems(entityId);
  const source = useTodoSource(entityId);
  const command = useCommand(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const touch = useTouchPx();
  const now = useMinute() - MINUTE_MS;
  const [open, setOpen] = useState(false);
  const { entity } = display;
  // The state is the number of open ones, and the tasks come a moment later.
  const count = entity ? (parseNumber(entity.state) ?? 0) : 0;
  const tasks = list.data;
  const waiting = list.phase === 'waiting';
  const todo = tasks?.filter((i) => !isDone(i)) ?? NO_TASKS;
  const done = tasks?.filter(isDone) ?? NO_TASKS;
  const left = tasks ? todo.length : count;
  const {
    hero,
    context,
    rowPx,
    done: showDone,
  } = readTodoPlan(
    usePaneValue((box) =>
      // The shape it will have with its tasks, also while they are on their way. When
      // there will be none, the number is all there is to show and it is big.
      planTodo(box, tasks || waiting ? left : 0, showCompleted ? done.length : 0, touch),
    ),
  );
  const late = todo.filter((i) => isLate(i, now, locale));
  // Which one is late, and not only that something is: a diamond stood over three names.
  const named = late.length > 0 ? late : todo;
  const names = usePaneValue((box) =>
    fitLine(
      named.map((item, i) => (i === 0 && late.length > 0 ? `Late: ${item.summary}` : item.summary)),
      box.w - 2 * INSET_X,
      { more: true, of: todo.length },
    ),
  );
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing || !entity) {
    return <MissingTile label={friendly} icon={icon} state={display.missing!} ghost="rows" />;
  }

  const onTick = supports(entity, CAN_UPDATE) ? (item: TodoItem) => tick(command, source, item) : undefined;
  const progress = done.length > 0 ? `${done.length} of ${todo.length + done.length} done` : '';
  const line =
    list.phase === 'error'
      ? notAvailable('Tasks')
      : cls === 'S' && names
        ? names
        : [late.length > 0 ? `${late.length} late` : '', progress].filter(Boolean).join(', ');
  const slot = (rows: readonly TodoItem[], columnPx?: number) => (
    <ListSlot
      rows={rows}
      rowPx={rowPx}
      columnPx={columnPx}
      // How many there are is the big number, or the word in the header.
      more={null}
      // The header says that something is late, so that is not what is left out.
      first={(item) => late.includes(item)}
      render={(item, i) => (
        <Task key={keyOf(item, i)} item={item} command={command} now={now} onTick={onTick} low={rowPx < 40} />
      )}
    />
  );
  const rows = showDone === 'below' ? [...todo, ...done] : todo;
  const nothing = !waiting && left === 0 && done.length === 0 && list.phase !== 'error';

  return (
    <>
      {nothing ? (
        <MissingTile
          label={friendly}
          icon={icon}
          state={describeMissing('empty-collection', { line: 'Nothing to do' })}
          ghost="none"
        />
      ) : (
        <BaseTile
          entityId={entityId}
          label={friendly}
          icon={icon}
          advisory={late.length > 0}
          word={hero ? undefined : `${left} left`}
          meta={
            hero && !context && done.length > 0 && showDone === 'none' ? `${done.length} done` : undefined
          }
          // Where the rows took the line under the count, a reason would push one of
          // them out. The toast has it.
          command={context ? command : { ...command, reason: undefined }}
          onClick={() => setOpen(true)}
          primary={
            // None left: that is a list that is done, or an empty one. Not known yet.
            !hero || (waiting && left === 0) ? null : left > 0 ? (
              <Hero value={String(left)} unit="left" />
            ) : (
              <StateWord text="All done" />
            )
          }
          context={hero && context && line ? <ContextLine>{line}</ContextLine> : undefined}
          flex={
            showDone === 'beside' ? (
              <div className="pane-split">
                <div>{slot(todo)}</div>
                <div>{slot(done)}</div>
              </div>
            ) : rows.length > 0 ? (
              slot(rows, cls === 'M' || cls === 'T' ? undefined : cls === 'XL' ? TASK_PX_XL : TASK_PX)
            ) : undefined
          }
        />
      )}
      {/* Beside the pane and not in it: some lists drop a task that is done, and the
          window stays where it is when the last one goes. */}
      {open && (
        <TileModal
          title={friendly}
          subtitle={left > 0 ? `${left} left` : nothing ? 'Nothing to do' : 'All done'}
          onClose={() => setOpen(false)}
        >
          <div className="list-window">
            {[...todo, ...done].map((item, i) => (
              <div key={keyOf(item, i)}>
                {i === todo.length && <div className="list-window__head">Done</div>}
                <Task item={item} command={command} now={now} onTick={onTick} />
                {item.description && <div className="task-note">{item.description}</div>}
              </div>
            ))}
            {list.phase === 'error' && <div className="slot-note">{notAvailable('Tasks')}</div>}
          </div>
        </TileModal>
      )}
    </>
  );
};
