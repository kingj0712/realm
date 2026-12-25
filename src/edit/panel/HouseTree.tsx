import { useImperativeHandle, useMemo, useRef, useState, type FC, type KeyboardEvent, type Ref } from 'react';
import { useTouchPx } from '../../components/pane';
import { useHouse } from '../../house';
import { useDashboard } from '../../state';
import { useCanvas } from '../canvas/canvasStore';
import { findEntityIds } from '../entityRemap';
import { bringOf, bringTitle, putNext } from './bring';
import { Chips } from './Chips';
import { hintDone, useHintDone } from './hint';
import { holdBring, holdSubject } from './holdRow';
import { HouseRow, isOpenable, subjectOf } from './HouseRow';
import { RowList, type RowListHandle } from './RowList';
import { SearchField } from './SearchField';
import {
  foundRows,
  isAboutSections,
  keepFor,
  NEW_SECTION,
  openAtFirst,
  treeRows,
  type Row,
  type Show,
} from './tree';

const SHOWS: ReadonlyArray<{ value: Show; label: string }> = [
  { value: 'all', label: 'Everything' },
  { value: 'new', label: 'Not on a page yet' },
  { value: 'sensors', label: 'Sensors' },
  { value: 'controls', label: 'Controls' },
];

const FINE = { head: 36, row: 36, found: 48 };
const COARSE = { head: 40, row: 48, found: 56 };

// What is open stays open while the panel is closed, until the page is loaded again.
let lastOpen: { house: string; open: ReadonlySet<string> } | null = null;
const remember = (house: string, open: ReadonlySet<string>): void => {
  lastOpen = { house, open };
};

const canStop = (row: Row): boolean => row.kind !== 'head' && row.kind !== 'empty';

export interface HouseTreeHandle {
  focusSearch: () => void;
}

// The house, to put on the page: search it, open a room, drag something out or press plus.
export const HouseTree: FC<{ ref?: Ref<HouseTreeHandle> }> = ({ ref }) => {
  const house = useHouse();
  const isCoarse = useTouchPx() > 32;
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const known = house.areas.map((area) => area.id).join();
  const [open, setOpen] = useState<ReadonlySet<string>>(() =>
    lastOpen?.house === known ? lastOpen.open : openAtFirst(house),
  );
  const search = useRef<HTMLInputElement | null>(null);
  const list = useRef<RowListHandle | null>(null);
  const isHintDone = useHintDone();
  // A phone has a list and no page to drag onto.
  const isList = useCanvas((s) => s.list !== null);
  useImperativeHandle(ref, () => ({ focusSearch: () => search.current?.focus() }));

  const doc = useDashboard((s) => s.history.present);
  const onPage = useMemo(
    () =>
      new Set(findEntityIds(doc.tabs.find((tab) => tab.id === doc.activeTabId)?.items.map((i) => i.props))),
    [doc],
  );
  const everywhere = useMemo(
    () =>
      show === 'new' ? new Set(findEntityIds(doc.tabs.map((t) => t.items.map((i) => i.props)))) : onPage,
    [doc, show, onPage],
  );

  // Not deferred: the list would be a moment behind the field, and Enter right after the
  // last letter would go to the first row of the list before.
  const asked = query.trim();
  const rows = useMemo(() => {
    const keep = keepFor(show, everywhere);
    if (asked !== '') {
      const found = foundRows(house, asked, keep);
      if (!isAboutSections(asked)) return found;
      return [NEW_SECTION, ...found.filter((row) => row.kind !== 'empty')];
    }
    const tree = treeRows(house, open, keep);
    if (tree.length === 0) return [emptyRow(show)];
    return show === 'all' ? [NEW_SECTION, ...tree] : tree;
  }, [house, open, show, asked, everywhere]);

  const px = isCoarse ? COARSE : FINE;
  const heightOf = useMemo(
    () => (row: Row) => (row.kind === 'head' ? px.head : 'where' in row && row.where ? px.found : px.row),
    [px],
  );

  const toggle = (key: string) => {
    const next = new Set(open);
    if (!next.delete(key)) next.add(key);
    setOpen(next);
    remember(known, next);
  };
  const bringOfRow = (row: Row) => {
    if (row.kind === 'new') return bringTitle();
    const subject = subjectOf(row);
    return subject && bringOf(subject, house);
  };
  const add = (row: Row) => {
    const bring = bringOfRow(row);
    if (!bring) return;
    hintDone();
    putNext(bring, house);
  };
  const onRowKey = (row: Row, e: KeyboardEvent): boolean => {
    const isOpen = isOpenable(row) && asked === '' ? row.isOpen : null;
    if (e.key === 'ArrowRight' && isOpen === false) toggle(row.key);
    else if (e.key === 'ArrowLeft' && isOpen === true) toggle(row.key);
    else return false;
    return true;
  };

  return (
    <>
      <div className="panel__tools">
        <SearchField
          ref={search}
          value={query}
          onChange={setQuery}
          label="Search your home"
          placeholder="Search rooms, devices, readings"
          onDown={() => list.current?.enter()}
        />
        <Chips label="Show" options={SHOWS} value={show} onChange={setShow} />
      </div>
      <RowList
        ref={list}
        className={asked === '' ? undefined : 'row-list--flat'}
        label="Your home"
        rows={rows}
        heightOf={heightOf}
        canStop={canStop}
        onRowKey={onRowKey}
        onLeave={() => search.current?.focus()}
      >
        {(row, isStop) => {
          const subject = subjectOf(row);
          const canOpen = isOpenable(row) && asked === '';
          return (
            <HouseRow
              row={row}
              house={house}
              isStop={isStop}
              // Asked for what is on no page, a tick would only be about the rest of a device.
              used={show === 'new' ? undefined : onPage}
              onPress={() => (canOpen ? toggle(row.key) : add(row))}
              onAdd={subject || row.kind === 'new' ? () => add(row) : undefined}
              hasPlaceForPlus
              onHold={
                subject
                  ? (e) => holdSubject(e, subject, house)
                  : row.kind === 'new'
                    ? (e) => holdBring(e, bringTitle(), house)
                    : undefined
              }
            />
          );
        }}
      </RowList>
      {!isHintDone && (
        <p className="panel__hint">
          {isList
            ? 'Press + to put something on the page'
            : isCoarse
              ? 'Hold a row and drag it onto the page, or press +'
              : 'Drag a row onto the page, or press +'}
        </p>
      )}
    </>
  );
};

const emptyRow = (show: Show): Row => ({
  kind: 'empty',
  key: 'nothing',
  level: 1,
  text: show === 'new' ? 'Everything in your home is on a page' : 'There is nothing here yet',
});
