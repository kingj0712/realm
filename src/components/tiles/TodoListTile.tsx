import { useState, type FC, type ReactNode } from 'react';
import { mdiCheckboxBlankOutline, mdiCheckboxMarked } from '@mdi/js';
import { Icon } from '../Icon';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import {
  TASK_PX,
  TASK_PX_XL,
  dueText,
  isDone,
  isLate,
  planTodo,
  readTasks,
  readTodoPlan,
  type TodoItem,
} from './todo';
import { MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { parseNumber } from '../../format/value';
import {
  ContextLine,
  Hero,
  ListSlot,
  Row,
  StateWord,
  askedText,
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

const EMPTY: TodoItem[] = [];

function tick(command: Command, item: TodoItem) {
  const status = isDone(item) ? 'needs_action' : 'completed';
  command.send({
    domain: 'todo',
    service: 'update_item',
    data: { item: item.uid, status },
    what: `${isDone(item) ? 'Not done after all' : 'Ticking off'}, ${item.summary}`,
    // Every task is a request of its own: two ticked one after the other stay
    // ticked, and each is reported when it goes wrong.
    topic: item.uid,
    value: status,
    done: (entity) => readTasks(entity)?.find((i) => i.uid === item.uid)?.status === status,
  });
}

interface TaskProps {
  item: TodoItem;
  command: Command;
  now: number;
  // A row under 40px: one line of text.
  low?: boolean;
}

const Task: FC<TaskProps> = ({ item, command, now, low = false }) => {
  const { locale } = useHassEnv();
  const done = isDone(item);
  // On its way: the box shows what was asked for, in the color of a request.
  const wanted = askedText(command, item.uid) === (done ? 'needs_action' : 'completed');
  const late = isLate(item, now, locale);
  return (
    <div
      className={`task${low ? ' task--low' : ''}${done ? ' is-done' : ''}${late ? ' is-late' : ''}${wanted ? ' is-asked' : ''}`}
    >
      <Row
        name={item.summary}
        mark={
          <span className="task__box">
            <Icon path={done !== wanted ? mdiCheckboxMarked : mdiCheckboxBlankOutline} size={20} />
          </span>
        }
        aside={dueText(item, now, locale) || undefined}
        checked={done}
        onPress={() => tick(command, item)}
      />
    </div>
  );
};

// A to-do list: how many are left, and the ones to tick off.
export const TodoListTile: FC<TodoListTileProps> = ({ entityId, label, icon, showCompleted = true }) => {
  const display = useEntityDisplay(entityId);
  const command = useCommand(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const touch = useTouchPx();
  const now = useMinute() - MINUTE_MS;
  const [open, setOpen] = useState(false);
  const { entity } = display;
  const tasks = readTasks(entity);
  const items = tasks ?? EMPTY;
  const todo = items.filter((i) => !isDone(i));
  const done = items.filter(isDone);
  const {
    hero,
    context,
    rowPx,
    done: showDone,
  } = readTodoPlan(usePaneValue((box) => planTodo(box, todo.length, showCompleted ? done.length : 0, touch)));
  const names = usePaneValue((box) =>
    fitLine(
      todo.map((i) => i.summary),
      box.w - 2 * INSET_X,
      { more: true },
    ),
  );
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing || !entity) {
    return <MissingTile label={friendly} icon={icon} state={display.missing!} ghost="rows" />;
  }
  // Home Assistant's own lists keep the number of open ones in the state.
  const left = tasks ? todo.length : (parseNumber(entity.state) ?? 0);
  if (left === 0 && done.length === 0) {
    return (
      <MissingTile
        label={friendly}
        icon={icon}
        state={describeMissing('empty-collection', { line: 'Nothing to do' })}
        ghost="none"
      />
    );
  }

  const late = todo.filter((i) => isLate(i, now, locale)).length;
  const progress = done.length > 0 ? `${done.length} of ${items.length} done` : '';
  const line =
    cls === 'S' && names ? names : [late > 0 ? `${late} late` : '', progress].filter(Boolean).join(', ');
  const list = (rows: readonly TodoItem[], columnPx?: number) => (
    <ListSlot
      rows={rows}
      rowPx={rowPx}
      columnPx={columnPx}
      render={(item) => <Task key={item.uid} item={item} command={command} now={now} low={rowPx < 40} />}
    />
  );
  const rows = showDone === 'below' ? [...todo, ...done] : todo;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        advisory={late > 0}
        word={hero ? undefined : `${left} left`}
        meta={hero && !context && done.length > 0 && showDone === 'none' ? `${done.length} done` : undefined}
        // Where the rows took the line under the count, a reason would push one of
        // them out. The toast has it.
        command={context ? command : { ...command, reason: undefined }}
        onClick={() => setOpen(true)}
        primary={
          !hero ? null : left > 0 ? <Hero value={String(left)} unit="left" /> : <StateWord text="All done" />
        }
        context={hero && context && line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={
          showDone === 'beside' ? (
            <div className="pane-split">
              <div>{list(todo)}</div>
              <div>{list(done)}</div>
            </div>
          ) : rows.length > 0 ? (
            list(rows, cls === 'M' || cls === 'T' ? undefined : cls === 'XL' ? TASK_PX_XL : TASK_PX)
          ) : undefined
        }
      />
      {open && (
        <TileModal
          title={friendly}
          subtitle={left > 0 ? `${left} left` : 'All done'}
          onClose={() => setOpen(false)}
        >
          <div className="list-window">
            {[...todo, ...done].map((item, i) => (
              <div key={item.uid}>
                {i === todo.length && <div className="list-window__head">Done</div>}
                <Task item={item} command={command} now={now} />
                {item.description && <div className="task-note">{item.description}</div>}
              </div>
            ))}
          </div>
        </TileModal>
      )}
    </>
  );
};
