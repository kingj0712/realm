import { useEffect, useMemo, useRef, useState, type FC, type PointerEvent, type ReactNode } from 'react';
import { mdiChevronLeft, mdiPlus } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useTouchPx } from '../../components/pane';
import { isWindowOpen } from '../../components/useDialogFocus';
import { SamplesShown } from '../../hass';
import { useHouse, type House } from '../../house';
import { beginExternalDrag } from '../canvas/externalDrag';
import { smallerSpans } from '../canvas/sizes';
import { looksFor, specOf, type Look, type Offer } from '../looks';
import { TILE_BY_TYPE } from '../tileRegistry';
import { thingsIn } from '../sections/plan';
import { bringOffer, putAt, putNext } from './bring';
import { usePictures } from './usePictures';
import { bestFor, emptyOffer, isOne, shelves, stockOf } from './stock';
import { holdSubject } from './holdRow';
import { HouseRow } from './HouseRow';
import { LookPicture } from './LookPicture';
import { RowList, type RowListHandle } from './RowList';
import { SearchField } from './SearchField';
import { choiceRows, whereOf, type Row } from './tree';

// Two beside each other in the panel.
const LEAST_PX = 190;
const GAP = 12;

// Drawn once it comes near, and kept: sixty live panes at once would be sixty panes that
// nobody looks at.
const Near: FC<{ width: number; children: ReactNode }> = ({ width, children }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [isNear, setIsNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || isNear) return;
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((entry) => entry.isIntersecting)) setIsNear(true);
      },
      { rootMargin: '400px 0px' },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [isNear]);
  return (
    <span ref={ref} className="gallery__near" style={{ width, height: (width / 336) * 216 }}>
      {isNear && children}
    </span>
  );
};

function holdLook(e: PointerEvent<HTMLElement>, look: Look, house: House): void {
  const spec = specOf(emptyOffer(look));
  const { w, h } = spec;
  beginExternalDrag(e, {
    label: look.name,
    w,
    h,
    smaller: smallerSpans(spec, spec),
    onDrop: (place) => {
      // The best guess at once. Another one is a press away, in the settings.
      const { ready, offers } = stockOf(look, house);
      const [best] = isOne(look) ? bestFor(look, house) : [];
      const offer = ready ?? offers[0] ?? (best && looksFor(best, house, [look])[0]) ?? emptyOffer(look);
      putAt({ ...bringOffer(offer, look.name, house), w, h }, null, place, house);
    },
  });
}

const matches = (text: string, query: string): boolean =>
  query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word));

interface Stocked {
  rows: Row[];
  offerOf: (row: Row) => Offer | undefined;
}

// Rows for a look that is about one thing: the best few, then every one that fits.
function oneOf(look: Look, house: House, query: string): Stocked {
  const best = bestFor(look, house).map((thing) => ({ thing, from: 'Suggested' }));
  return {
    rows: choiceRows(house, { best, fits: (thing) => look.main!(thing, house) > 0 }, query),
    offerOf: (row) => (row.kind === 'thing' ? looksFor(row.thing, house, [look])[0] : undefined),
  };
}

// Rows for one about a machine or a list: each with what stands in its places already.
function machinesOf(offers: readonly Offer[], house: House, query: string): Stocked {
  const byKey = new Map<string, Offer>();
  const rows = offers.flatMap((offer, i): Row[] => {
    // A list is about the first thing in it.
    const thing = offer.main ?? thingsIn(offer.props, house)[0];
    if (!thing) return [];
    const name = typeof offer.props.label === 'string' ? offer.props.label : thing.name;
    const where = whereOf(house).ofThing(thing);
    if (query && !matches(`${name} ${where} ${thing.name}`, query)) return [];
    const key = `${thing.id} ${i}`;
    byKey.set(key, offer);
    return [{ kind: 'thing', key, level: 1, thing, name, where }];
  });
  return { rows, offerOf: (row) => byKey.get(row.key) };
}

// What a look could show, after somebody chose the look.
const Stock: FC<{ look: Look; house: House; onBack: () => void }> = ({ look, house, onBack }) => {
  const [query, setQuery] = useState('');
  const isCoarse = useTouchPx() > 32;
  const list = useRef<RowListHandle | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  // The picture that was pressed is gone, and the keyboard goes on in what came instead.
  // With a finger the field would bring up the keyboard of the screen.
  useEffect(() => {
    const field = root.current?.querySelector<HTMLElement>('[role="searchbox"], .btn--primary');
    const back = root.current?.querySelector<HTMLElement>('.panel__back');
    ((!isCoarse && field) || back)?.focus({ preventScroll: true });
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { ready, offers } = useMemo(() => stockOf(look, house), [look, house]);
  const asked = query.trim();
  const { rows, offerOf } = useMemo(
    () => (isOne(look) ? oneOf(look, house, asked) : machinesOf(offers, house, asked)),
    [look, house, offers, asked],
  );
  const hasAny = asked !== '' || rows.some(canStop);
  const add = (offer: Offer | undefined, name: string) =>
    offer && putNext(bringOffer(offer, name, house), house);
  const { description, type, defaultProps } = TILE_BY_TYPE[look.type];
  const px = isCoarse ? { head: 40, row: 48, found: 56 } : { head: 36, row: 36, found: 48 };
  return (
    <div
      ref={root}
      className="stock"
      onKeyDown={(e) => {
        // One step back is all the looks, and not the page.
        if (e.key !== 'Escape' || isWindowOpen()) return;
        e.stopPropagation();
        onBack();
      }}
    >
      <div className="panel__tools">
        <button type="button" className="ed-back panel__back" onClick={onBack}>
          <Icon path={mdiChevronLeft} size={18} />
          <span>All looks</span>
        </button>
        <div className="stock__head">
          <SamplesShown>
            <LookPicture type={type} props={defaultProps} width={STOCK_PX} />
          </SamplesShown>
          <div>
            <h3 className="stock__name">{look.name}</h3>
            <p className="stock__says">{description}</p>
          </div>
        </div>
        {ready && (
          <button
            type="button"
            className="btn btn--primary panel__wide"
            onClick={() => add(ready, look.name)}
          >
            <Icon path={mdiPlus} size={16} />
            Add to the page
          </button>
        )}
        {hasAny ? (
          <SearchField
            value={query}
            onChange={setQuery}
            label={`Search what a ${look.name.toLowerCase()} can show`}
            placeholder={ready ? 'Or choose what it is about' : 'What should it show?'}
            onDown={() => list.current?.enter()}
          />
        ) : (
          !ready && (
            <div className="panel__none">
              <p>Nothing in your home fits it yet.</p>
              <button type="button" className="btn" onClick={() => add(emptyOffer(look), look.name)}>
                Add it empty
              </button>
            </div>
          )
        )}
      </div>
      {hasAny && (
        <RowList
          ref={list}
          className="row-list--flat"
          label={look.name}
          rows={rows}
          heightOf={(row) =>
            row.kind === 'head' ? px.head : 'where' in row && row.where ? px.found : px.row
          }
          canStop={canStop}
        >
          {(row, isStop) => {
            const name = 'name' in row ? row.name : look.name;
            const subject = row.kind === 'thing' ? row.thing : null;
            return (
              <HouseRow
                row={row}
                house={house}
                isStop={isStop}
                onPress={() => add(offerOf(row), name)}
                onAdd={() => add(offerOf(row), name)}
                onHold={(e) => {
                  const offer = offerOf(row);
                  if (subject && offer) holdSubject(e, subject, house, bringOffer(offer, name, house));
                }}
              />
            );
          }}
        </RowList>
      )}
    </div>
  );
};
const STOCK_PX = 132;
const canStop = (row: Row): boolean => row.kind === 'thing';

// Every look there is, with made up numbers in it: for somebody who knows what it should
// look like and not yet what it should show.
export const Gallery: FC = () => {
  const house = useHouse();
  const [query, setQuery] = useState('');
  const [look, setLook] = useState<Look | null>(null);
  const all = useMemo(() => shelves(query), [query]);
  const pages = useRef<HTMLDivElement | null>(null);
  const scrolled = useRef(0);
  // The look somebody comes back from, where the keyboard goes on.
  const left = useRef<string | null>(null);
  const { ref: shelf, width } = usePictures(GAP, 2, LEAST_PX);
  useEffect(() => {
    if (look || !pages.current) return;
    pages.current.scrollTop = scrolled.current;
    if (left.current === null) return;
    pages.current.querySelector<HTMLElement>(`[data-look="${left.current}"]`)?.focus({ preventScroll: true });
    left.current = null;
  }, [look]);
  const back = () => {
    left.current = look?.id ?? null;
    setLook(null);
  };

  if (look) return <Stock look={look} house={house} onBack={back} />;
  return (
    <>
      <div className="panel__tools">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Search the looks"
          placeholder="Search looks: dial, list, weather"
        />
      </div>
      <div
        ref={pages}
        className="gallery"
        onScroll={(e) => {
          scrolled.current = e.currentTarget.scrollTop;
        }}
      >
        {all.length === 0 && <p className="hrow-empty">{`No look is called "${query.trim()}"`}</p>}
        <div ref={shelf} />
        <SamplesShown>
          {all.map(({ title, looks }) => (
            <section key={title} className="gallery__shelf" aria-label={title}>
              <h3 className="gallery__title">{title}</h3>
              <div className="look-grid look-grid--gallery">
                {looks.map((one) => (
                  <div key={one.id} className="look-card" style={{ width }}>
                    <Near width={width}>
                      <LookPicture
                        type={one.type}
                        props={TILE_BY_TYPE[one.type].defaultProps}
                        width={width}
                      />
                    </Near>
                    <span className="look-card__name">{one.name}</span>
                    <button
                      type="button"
                      className="look-card__press drag-source"
                      data-look={one.id}
                      aria-label={one.name}
                      title={TILE_BY_TYPE[one.type].description}
                      onPointerDown={(e) => holdLook(e, one, house)}
                      onClick={() => setLook(one)}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </SamplesShown>
      </div>
    </>
  );
};
