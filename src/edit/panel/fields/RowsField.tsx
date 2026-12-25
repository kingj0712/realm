import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { mdiChevronDown, mdiDragVertical, mdiPlus, mdiTrashCanOutline } from '@mdi/js';
import { Icon } from '../../../components/Icon';
import { uid } from '../../../hass/uid';
import type { House } from '../../../house';
import { say } from '../../canvas/canvasStore';
import { follow } from '../../canvas/follow';
import { EntityPicker } from '../../EntityPicker';
import { findEntityIds } from '../../entityRemap';
import type { Props } from '../../looks';
import type { RowKind } from '../../types';
import { NowText } from '../NowText';
import {
  entityOfRow,
  nameOfRow,
  rowKindOf,
  schemaOf,
  withEntity,
  withField,
  withMoved,
  withRow,
} from '../rowKinds';
import { ThingPicker } from '../ThingPicker';
import { Field } from './Field';
import { SchemaField } from './SchemaField';
import { TextField } from './TextField';

interface RowsFieldProps {
  rowKind: RowKind | undefined;
  value: unknown;
  house: House;
  onChange: (rows: unknown[] | undefined) => void;
}

// A list in the settings: a row says what it is and what it says now, and opens to change
// it. Dragged by its grip, or with the arrow keys on it.
export const RowsField: FC<RowsFieldProps> = ({ rowKind, value, house, onChange }) => {
  const rows = useMemo(() => (Array.isArray(value) ? (value as unknown[]) : []), [value]);
  const spec = rowKindOf(rowKind);
  // A row has no id of its own. These go along when it moves, so that the open one stays
  // the open one and the grip keeps the focus.
  const [ids, setIds] = useState<string[]>(() => rows.map(uid));
  const keys = rows.map((_, i) => ids[i] ?? `new ${i}`);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [heldKey, setHeldKey] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const list = useRef<HTMLOListElement | null>(null);

  const nameOf = (row: unknown): string => {
    const thing = house.things.get(entityOfRow(spec, row) ?? '');
    return nameOfRow(spec, row) ?? thing?.name ?? entityOfRow(spec, row) ?? 'New';
  };
  // The list as it is, for a drag: the press on a grip saves the number that was being typed
  // in a row, and the list from before that has the old one in it.
  const latest = useRef({ rows, keys });
  useLayoutEffect(() => {
    latest.current = { rows, keys };
  });
  const set = (next: unknown[], nextKeys: string[]) => {
    latest.current = { rows: next, keys: nextKeys };
    setIds(nextKeys);
    onChange(next);
  };
  const replace = (at: number, row: unknown) =>
    set(
      rows.map((r, i) => (i === at ? row : r)),
      keys,
    );
  const remove = (at: number) =>
    set(
      rows.filter((_, i) => i !== at),
      keys.filter((_, i) => i !== at),
    );

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || to === from) return;
    set(withMoved(rows, from, to), withMoved(keys, from, to));
    say(`${nameOf(rows[from])}, place ${to + 1} of ${rows.length}`);
  };
  // An element that gets another place in the page loses the keyboard on the way.
  const held = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (held.current === null) return;
    const at = keys.indexOf(held.current);
    held.current = null;
    list.current?.children[at]?.querySelector<HTMLElement>('.frow__grip')?.focus({ preventScroll: true });
  });
  const onGripKey = (e: KeyboardEvent, at: number) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    held.current = keys[at];
    move(at, at + by);
  };
  // The others make room while it is held, so where it is, is where it stays.
  const onGrip = (e: PointerEvent<HTMLElement>, at: number) => {
    if (e.button !== 0) return;
    const boxes = [...(list.current?.children ?? [])].map((el) => el.getBoundingClientRect());
    const key = keys[at];
    follow(e.nativeEvent, {
      begin: 'now',
      onBegin: () => {
        setOpenKey(null);
        setHeldKey(key);
      },
      onMove: ({ y }) => {
        const to = Math.max(0, boxes.filter((box) => y > box.top).length - 1);
        const now = latest.current;
        const from = now.keys.indexOf(key);
        if (from < 0 || to === from) return;
        set(withMoved(now.rows, from, to), withMoved(now.keys, from, to));
      },
      onDrop: () => setHeldKey(null),
      onCancel: () => {
        setHeldKey(null);
        const now = latest.current;
        const from = now.keys.indexOf(key);
        if (from >= 0 && from !== at) set(withMoved(now.rows, from, at), withMoved(now.keys, from, at));
      },
    });
  };

  const chosen = new Set(rows.flatMap((row) => entityOfRow(spec, row) ?? []));
  const openAdd = (e: { currentTarget: HTMLElement }) => setAnchor(e.currentTarget.getBoundingClientRect());
  return (
    <div className="rows">
      <ol ref={list} className="rows__list">
        {rows.map((row, at) => {
          const id = entityOfRow(spec, row);
          const name = nameOf(row);
          const isOpen = openKey === keys[at];
          const inside = spec.entity === null ? findEntityIds(row).length : 0;
          return (
            <li
              key={keys[at]}
              className={`frow${isOpen ? ' is-open' : ''}${heldKey === keys[at] ? ' is-held' : ''}`}
            >
              <div className="frow__line">
                <button
                  type="button"
                  className="frow__grip"
                  aria-label={`Move ${name}, place ${at + 1} of ${rows.length}`}
                  title="Drag, or press the arrow keys"
                  onPointerDown={(e) => onGrip(e, at)}
                  onKeyDown={(e) => onGripKey(e, at)}
                >
                  <Icon path={mdiDragVertical} size={18} />
                </button>
                <button
                  type="button"
                  className="frow__main"
                  aria-expanded={isOpen}
                  onClick={() => setOpenKey(isOpen ? null : keys[at])}
                >
                  <span className="frow__name">{name}</span>
                  {id ? (
                    <NowText id={id} />
                  ) : (
                    <span className="now">{inside === 1 ? '1 thing' : `${inside} things`}</span>
                  )}
                  <span className={`frow__fold${isOpen ? ' is-open' : ''}`}>
                    <Icon path={mdiChevronDown} size={18} />
                  </span>
                </button>
              </div>
              {isOpen && (
                <div className="frow__fields">
                  {spec.name && (
                    <Field label="Name">
                      {(fieldId) => (
                        <TextField
                          id={fieldId}
                          value={nameOfRow(spec, row)}
                          empty={house.things.get(id ?? '')?.name}
                          onChange={(text) => replace(at, withField(row, spec.name!, text))}
                        />
                      )}
                    </Field>
                  )}
                  {spec.entity && (
                    <EntityPicker
                      label={`What ${name} is`}
                      value={id ?? ''}
                      fits={(thing) => spec.fits(thing, house)}
                      onChange={(next) => replace(at, withEntity(spec, row, next))}
                    />
                  )}
                  {Object.entries(schemaOf(rowKind, row)).map(([prop, descriptor]) => (
                    <SchemaField
                      key={prop}
                      prop={prop}
                      descriptor={descriptor}
                      props={row as Props}
                      about={id}
                      house={house}
                      onChange={(next) => replace(at, next)}
                    />
                  ))}
                  <button type="button" className="ed-link frow__remove" onClick={() => remove(at)}>
                    <Icon path={mdiTrashCanOutline} size={16} />
                    Take it out
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="rows__add" onClick={openAdd} aria-haspopup="dialog">
        <Icon path={mdiPlus} size={18} />
        {`Add ${spec.one}`}
      </button>
      {anchor && (
        <ThingPicker
          label={`Add ${spec.one}`}
          anchor={anchor}
          chosen={chosen}
          fits={(thing) => spec.fits(thing, house)}
          stay
          onPick={(id, thing) => {
            // Pressed again it goes out again.
            const at = rows.findIndex((row) => entityOfRow(spec, row) === id);
            if (at >= 0) remove(at);
            else if (thing) set(withRow(spec, rows, thing, house), [...keys, uid()]);
            else if (spec.entity) set([...rows, withEntity(spec, {}, id)], [...keys, uid()]);
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </div>
  );
};
