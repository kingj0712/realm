import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { mdiChevronDown, mdiChevronLeft, mdiClose } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useHouse, type House, type Thing } from '../../house';
import { isSectionHeader } from '../../layout/sections';
import { getDashboardStore, useActiveTab } from '../../state';
import { say, setCanvas } from '../canvas/canvasStore';
import { resizeSelected } from '../canvas/commands';
import { classOf, sizeName, sizesFor } from '../canvas/sizes';
import { SpanPicture } from '../canvas/SpanPicture';
import { tileDisplayName } from '../canvas/words';
import { EntityPicker } from '../EntityPicker';
import { findEntityIds } from '../entityRemap';
import {
  aboutOther,
  alsoOnDevice,
  firstLook,
  iconFor,
  lookOfType,
  mainOf,
  placesOf,
  pointAt,
  type Look,
  type Place,
  type Props,
} from '../looks';
import { TILE_BY_TYPE } from '../tileRegistry';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { interestOf } from '../looks/about';
import { bringOf, bringOffer, fromOf, putBeside, type Subject } from './bring';
import { dressFor, withLook } from './dress';
import { FieldSet } from './fields/Field';
import { IconField } from './fields/IconField';
import { LimitsField } from './fields/LimitsField';
import { RowsField } from './fields/RowsField';
import { SchemaField } from './fields/SchemaField';
import { TextField } from './fields/TextField';
import { holdSubject } from './holdRow';
import { HouseRow } from './HouseRow';
import { LookGrid, useLookChoices } from './LookGrid';
import { planOf, withoutEntity } from './plan';
import { withField } from './rowKinds';
import { sectionLeft } from './sectionLeft';
import type { Row } from './tree';

const FIRST_LOOKS = 8;
const FIRST_LEFT = 5;
// Of the device a pane is about, what its look cannot show.
const MOST_OTHERS = 4;

const Group: FC<{ title?: string; aside?: ReactNode; children: ReactNode }> = ({
  title,
  aside,
  children,
}) => (
  <section className="group" aria-label={title}>
    {title && (
      <div className="group__head">
        <h3 className="group__title" tabIndex={-1}>
          {title}
        </h3>
        {aside}
      </div>
    )}
    {children}
  </section>
);

// Change the settings of a pane. What belongs to one field is one undo step, however many
// letters it takes.
function update(item: LayoutItem, props: Props, key: string): void {
  getDashboardStore()
    .getState()
    .actions.updateTile(item.id, (it) => ({ ...it, props }), `tile:${item.id}:prop:${key}`);
}

// ---- what it is about --------------------------------------------------------------------

const About: FC<{ item: LayoutItem; prop: string; look: Look | undefined; house: House }> = ({
  item,
  prop,
  look,
  house,
}) => {
  const { schema } = TILE_BY_TYPE[item.type];
  const id = typeof item.props[prop] === 'string' ? (item.props[prop] as string) : '';
  const fits = useMemo(
    () => (look?.main ? (thing: Thing) => look.main!(thing, house) > 0 : undefined),
    [look, house],
  );
  const main = mainOf(item, house);
  const best = useMemo(() => {
    const device = main && house.devices.find((d) => d.id === main.deviceId);
    if (!device || !fits) return undefined;
    const own = device.things.filter((thing) => !thing.category);
    // Of a pump somebody wants its alarm now and the level of the pit in a minute. What this
    // look cannot show is there too, with the look it would become. A machine has enough of
    // its own.
    const others = look?.slots.length === 0 ? own.filter((thing) => !fits(thing) && thing.reported) : [];
    others.sort((a, b) => interestOf(b) - interestOf(a));
    const all = [...own.filter(fits), ...others.slice(0, MOST_OTHERS)];
    return all.length > 1 ? all.map((thing) => ({ thing, from: device.name })) : undefined;
  }, [main, fits, look, house]);
  const pick = (next: string) => {
    const thing = house.things.get(next);
    const dress = thing && fits && !fits(thing) ? dressFor(item, thing, house) : null;
    if (dress) {
      getDashboardStore()
        .getState()
        .actions.changeItems((items) => withLook(items, item, dress), `tile:${item.id}:prop:${prop}`);
      setCanvas({ goTo: { id: item.id, stay: true } });
      say(`${lookOfType(dress.type)!.name}, ${thing!.name}`);
      return;
    }
    // The same as dropping it there: the places beside it follow, and so do the limits.
    const props = thing && aboutOther(item, thing, house);
    update(item, props ?? pointAt(item, prop, next), prop);
  };
  return (
    <>
      <EntityPicker
        label="What it shows"
        value={id}
        fits={fits}
        best={best}
        isNear={(thing) => main?.deviceId !== undefined && thing.deviceId === main.deviceId}
        becomes={(thing) => firstLook(thing, house)?.look.name}
        empty="Choose what it shows"
        onChange={pick}
        onClear={
          schema[prop].optional ? () => update(item, withField(item.props, prop, undefined), prop) : undefined
        }
      />
      {id && <p className="field__id mono">{id}</p>}
    </>
  );
};

// ---- the places beside it -------------------------------------------------------------------

const Parts: FC<{ item: LayoutItem; parts: readonly string[]; house: House }> = ({ item, parts, house }) => {
  const { schema } = TILE_BY_TYPE[item.type];
  const main = mainOf(item, house);
  const places = new Map<string, Place>(placesOf(item, house).map((place) => [place.slot.prop, place]));
  const [isAll, setIsAll] = useState(false);
  // Seven empty places for what this car does not say are not seven questions.
  const isWorth = (prop: string) =>
    !!item.props[prop] || !places.has(prop) || places.get(prop)!.options.length > 0;
  const shown = isAll ? parts : parts.filter(isWorth);
  return (
    <div className="parts">
      {shown.map((prop) => {
        const place = places.get(prop);
        const { label, domains } = schema[prop];
        const id = typeof item.props[prop] === 'string' ? (item.props[prop] as string) : '';
        const thing = house.things.get(id);
        const match = place?.slot.match;
        return (
          <FieldSet key={prop} label={place?.slot.name ?? label}>
            <EntityPicker
              label={place?.slot.name ?? label}
              value={id}
              domains={domains}
              fits={match && ((one) => match(one, house) > 0)}
              best={place?.options.slice(0, 6).map((option) => ({
                thing: option,
                from: fromOf(option, main, house),
              }))}
              note={thing && fromOf(thing, main, house)}
              empty={place && place.options.length > 0 ? 'Choose' : 'Nothing yet'}
              onChange={(next) => update(item, withField(item.props, prop, next), prop)}
              onClear={() => update(item, withoutEntity(item.type, item.props, prop), prop)}
            />
          </FieldSet>
        );
      })}
      {shown.length < parts.length && (
        <button type="button" className="ed-link" onClick={() => setIsAll(true)}>
          {parts.length - shown.length === 1
            ? 'Show the empty place'
            : `Show ${parts.length - shown.length} empty places`}
        </button>
      )}
    </div>
  );
};

// ---- what is left ------------------------------------------------------------------------------

interface LeftOver {
  key: string;
  row: Row;
  subject: Subject;
  add: () => void;
}

// How long a row that was added says so before it goes.
const KEPT_MS = 2000;

// Things that are not on the page, with a plus: the rest of the device, the rest of the room.
//
// Notes to self: on a laptop the panel lies over a third of the page, and the new pane may
// well be under it. So the row says what happened, and stays where it is until nobody has
// pressed one for a moment: somebody adds the next one, and the plus of that would have
// moved under the pointer.
const Left: FC<{ title: string; all: readonly LeftOver[]; house: House }> = ({ title, all, house }) => {
  const [isAll, setIsAll] = useState(false);
  const [kept, setKept] = useState<{ rows: readonly LeftOver[]; added: ReadonlySet<string> } | null>(null);
  const rows = useRef<HTMLDivElement | null>(null);
  const isDone = all.length === 0;
  useEffect(() => {
    if (!kept) return;
    const timer = window.setTimeout(() => {
      // The last one of them takes its group along, with the keyboard on the title of it.
      const group = rows.current?.closest('.group');
      if (isDone && group?.contains((group.getRootNode() as ShadowRoot).activeElement))
        group.closest('.panel')?.querySelector<HTMLElement>('.panel__title h2')?.focus();
      setKept(null);
    }, KEPT_MS);
    return () => window.clearTimeout(timer);
  }, [kept, isDone]);

  const shown = kept?.rows ?? (isAll ? all : all.slice(0, FIRST_LEFT));
  if (shown.length === 0) return null;
  const hidden = all.filter((row) => !shown.some(({ key }) => key === row.key)).length;
  const press = (row: LeftOver, at: number) => {
    const added = new Set([...(kept?.added ?? []), row.key]);
    setKept({ rows: shown, added });
    row.add();
    const isLeft = ({ key }: LeftOver) => !added.has(key);
    const next = shown.slice(at + 1).find(isLeft) ?? shown.find(isLeft);
    // After the plus that was pressed has made way for its tick.
    requestAnimationFrame(() => {
      const box = rows.current;
      const to = next
        ? box?.querySelector<HTMLElement>(`[data-left="${CSS.escape(next.key)}"] .hrow__add`)
        : box?.closest('.group')?.querySelector<HTMLElement>('.group__title');
      to?.focus({ preventScroll: true });
    });
  };
  return (
    <Group title={title}>
      <div ref={rows} className="left" role="grid" aria-label={title}>
        {shown.map((entry, at) => {
          const { key, row, subject } = entry;
          const isAdded = kept?.added.has(key) ?? false;
          return (
            <div key={key} role="presentation" data-left={key}>
              <HouseRow
                row={row}
                house={house}
                isStop
                isAdded={isAdded}
                onPress={() => press(entry, at)}
                onAdd={() => press(entry, at)}
                onHold={isAdded ? undefined : (e) => holdSubject(e, subject, house)}
              />
            </div>
          );
        })}
      </div>
      {hidden > 0 && (
        <button
          type="button"
          className="ed-link"
          onClick={() => {
            setKept(null);
            setIsAll(true);
          }}
        >
          {`${hidden} more`}
        </button>
      )}
    </Group>
  );
};

const rowOf = (thing: Thing): Row => ({ kind: 'thing', key: thing.id, level: 1, thing, name: thing.short });

const LeftOnDevice: FC<{ item: LayoutItem; house: House }> = ({ item, house }) => {
  const items = useActiveTab().items;
  const all = useMemo(() => {
    const used = new Set(findEntityIds(items.map((it) => it.props)));
    const left = alsoOnDevice(item, house).filter((thing) => !used.has(thing.id));
    // What somebody looks at first, the settings and diagnostics after it.
    return [...left.filter((t) => !t.category), ...left.filter((t) => t.category)].map((thing) => ({
      key: thing.id,
      row: rowOf(thing),
      subject: thing,
      add: () => {
        const bring = bringOf(thing, house);
        if (bring) putBeside(bring, house);
      },
    }));
  }, [item, items, house]);
  return <Left title="Also on this device" all={all} house={house} />;
};

const LeftInRoom: FC<{ item: LayoutItem; house: House }> = ({ item, house }) => {
  const items = useActiveTab().items;
  const all = useMemo(
    () =>
      sectionLeft(item, items, house).map(({ thing, name, offer }) => ({
        key: thing.id,
        row: { ...rowOf(thing), name } as Row,
        subject: thing,
        add: () => putBeside(bringOffer(offer, name, house), house),
      })),
    [item, items, house],
  );
  return <Left title="Also in this room" all={all} house={house} />;
};

// ---- size ------------------------------------------------------------------------------------------

const ORDER: SizeClass[] = ['S', 'M', 'T', 'W', 'L', 'XL', 'BAND', 'BANNER'];

const Sizes: FC<{ item: LayoutItem }> = ({ item }) => {
  const sizes = sizesFor(item);
  const now = classOf(item);
  const [best] = sizes;
  return (
    <Group
      title="Size"
      aside={
        now !== best && (
          <button
            type="button"
            className="ed-link"
            title={`What this look is made for: ${sizeName(best).toLowerCase()}`}
            onClick={() => resizeSelected(best)}
          >
            Best fit
          </button>
        )
      }
    >
      <div className="sizes" role="group" aria-label="Size">
        {ORDER.filter((size) => sizes.includes(size)).map((size) => (
          <button
            key={size}
            type="button"
            className="size-card"
            aria-pressed={size === now}
            onClick={() => resizeSelected(size)}
          >
            <SpanPicture span={SIZE[size]} />
            <span>{sizeName(size)}</span>
          </button>
        ))}
      </div>
      {!now && <p className="field__note">{`Now ${item.w} columns by ${item.h} rows, a size of its own.`}</p>}
    </Group>
  );
};

// ---- the face ---------------------------------------------------------------------------------------

const Looks: FC<{ item: LayoutItem; house: House }> = ({ item, house }) => {
  const choices = useLookChoices(item, house);
  const [isAll, setIsAll] = useState(false);
  if (choices.length < 2) return null;
  const own = choices.findIndex(({ to }) => to === null);
  const shown = isAll || own >= FIRST_LOOKS ? choices : choices.slice(0, FIRST_LOOKS);
  return (
    <Group
      title="Look"
      aside={
        shown.length < choices.length && (
          <button type="button" className="ed-link" onClick={() => setIsAll(true)}>
            {`${choices.length - shown.length} more`}
          </button>
        )
      }
    >
      <LookGrid item={item} choices={shown} />
    </Group>
  );
};

// Everything about the pane that is selected, the first things first.
//
// Notes to self: which field stands in which group is plan.ts. Nothing is saved with a
// button: the pane on the page is the preview, and Undo takes it back.
export const PaneFace: FC<{ item: LayoutItem; onBack?: () => void; onClose: () => void }> = ({
  item,
  onBack,
  onClose,
}) => {
  const house = useHouse();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const meta = TILE_BY_TYPE[item.type];
  const look = lookOfType(item.type);
  const plan = planOf(item.type);
  const isHeader = isSectionHeader(item);
  const main = mainOf(item, house);
  const { label: _own, ...nameless } = item.props;
  const usualName = tileDisplayName({ type: item.type, props: nameless });

  const field = (prop: string) => (
    <SchemaField
      key={prop}
      prop={prop}
      descriptor={meta.schema[prop]}
      props={item.props}
      about={plan.main ? (item.props[plan.main] as string | undefined) : undefined}
      house={house}
      wordShape={item.type === 'ButtonTile' ? 'button' : 'word'}
      hasData={item.type !== 'SpeedTestTile'}
      onChange={(props) => update(item, props, prop)}
    />
  );

  return (
    <>
      <header className="panel__head">
        {onBack && (
          <button type="button" className="ed-back panel__back" onClick={onBack}>
            <Icon path={mdiChevronLeft} size={18} />
            <span>Add</span>
          </button>
        )}
        <div className="panel__title">
          <h2 tabIndex={-1}>{tileDisplayName(item)}</h2>
        </div>
        <button type="button" className="ed-icon-btn" onClick={onClose} aria-label="Close">
          <Icon path={mdiClose} size={20} />
        </button>
      </header>
      <div className="panel__body">
        {!meta && <p className="field__note">This pane is of a kind that Realm no longer has.</p>}
        {plan.main && (
          <Group>
            <About item={item} prop={plan.main} look={look} house={house} />
          </Group>
        )}
        {/* What a list is about is the list, so that one is a group and not a field. */}
        {plan.first
          .filter((prop) => meta.schema[prop].kind === 'rows')
          .map((prop) => (
            <Group key={prop} title={meta.schema[prop].label}>
              <RowsField
                rowKind={meta.schema[prop].rowKind}
                value={item.props[prop]}
                house={house}
                onChange={(rows) => update(item, withField(item.props, prop, rows), prop)}
              />
              {meta.schema[prop].note && <p className="field__note">{meta.schema[prop].note}</p>}
            </Group>
          ))}
        {plan.first.some((prop) => meta.schema[prop].kind !== 'rows') && (
          <Group>{plan.first.filter((prop) => meta.schema[prop].kind !== 'rows').map(field)}</Group>
        )}
        {isHeader && <LeftInRoom item={item} house={house} />}
        {!isHeader && <Looks item={item} house={house} />}
        {(plan.limits || plan.hasScale) && (
          <Group title="Limits">
            <LimitsField
              props={item.props}
              kind={plan.limits ?? 'both'}
              hasScale={plan.hasScale}
              capacity={meta.schema.capacity && String(item.props.capacity ?? '')}
              thing={main}
              house={house}
              onChange={(props) => update(item, props, 'limits')}
            />
          </Group>
        )}
        {plan.parts.length > 0 && (
          <Group title={plan.main ? 'Also shown' : 'What it shows'}>
            <Parts item={item} parts={plan.parts} house={house} />
          </Group>
        )}
        {plan.name && (
          <Group title="Name and icon">
            <div className="name-row">
              {plan.icon && (
                <IconField
                  value={item.props[plan.icon] as string | undefined}
                  usual={look?.icon ?? (main && iconFor(main))}
                  onChange={(name) => update(item, withField(item.props, plan.icon!, name), 'icon')}
                />
              )}
              <TextField
                label="Name"
                value={item.props[plan.name] as string | undefined}
                empty={usualName}
                onChange={(name) => update(item, withField(item.props, plan.name!, name), 'label')}
              />
            </div>
          </Group>
        )}
        {!isHeader && <Sizes item={item} />}
        {main?.deviceId && <LeftOnDevice item={item} house={house} />}
        {plan.more.length > 0 && (
          <section className="group">
            <button
              type="button"
              className="group__fold"
              aria-expanded={isMoreOpen}
              onClick={() => setIsMoreOpen(!isMoreOpen)}
            >
              <span className="group__title">More</span>
              <Icon path={mdiChevronDown} size={18} />
            </button>
            {isMoreOpen && <div className="group__fields">{plan.more.map(field)}</div>}
          </section>
        )}
      </div>
    </>
  );
};
