import { Fragment, useLayoutEffect, useRef, type CSSProperties, type FC, type ReactNode } from 'react';
import { ROW_HEIGHT, bottomOf, type Rect } from '../../layout/grid';
import { ModalPortal } from '../../components/ModalPortal';
import { Icon } from '../../components/Icon';
import { useActiveTab, useDashboard } from '../../state';
import { useCanvas, type Busy } from './canvasStore';
import { nameOfPane } from './commands';
import { setChip } from './externalDrag';
import { STEP_Y, around, boxOf, type Box, type Metrics } from './geometry';
import type { Landing } from './landing';
import { PaneBar } from './PaneBar';
import { sectionOf, sectionsOf } from '../../layout/sections';
import { isStay, landingWords, pxText } from './words';

const at = ({ left, top, width, height }: Box): CSSProperties => ({ left, top, width, height });

// A place on the grid, drawn as a frame.
const Frame: FC<{ rect: Rect; m: Metrics; kind: string; children?: ReactNode }> = ({
  rect,
  m,
  kind,
  children,
}) => (
  <div className={`landing landing--${kind}`} style={at(boxOf(rect, m))}>
    {children}
  </div>
);

// The middle of the gutter above row y.
const lineAt = (y: number) => y * STEP_Y - (STEP_Y - ROW_HEIGHT) / 2;

const Landings: FC<{ landing: Landing; m: Metrics; from: readonly Rect[]; brought: boolean }> = ({
  landing,
  m,
  from,
  brought,
}) => {
  const items = useActiveTab().items;
  switch (landing.kind) {
    case 'free':
      return landing.rects.map((r) => (
        <Frame key={r.id} rect={r} m={m} kind="free">
          {brought && <span className="landing__px">{pxText(boxOf(r, m))}</span>}
        </Frame>
      ));
    case 'swap':
      return landing.rects.map((r) => (
        <Frame key={r.id} rect={r} m={m} kind="swap">
          {/* Only on the place that is empty. The other one is under the pane that is held. */}
          {r.id === landing.with && <span className="landing__word">Swap</span>}
        </Frame>
      ));
    case 'row':
      return (
        <>
          <div className="landing-line" style={{ top: lineAt(landing.y) }} />
          {landing.rects.map((r) => {
            const { left, width } = boxOf(r, m);
            const top = lineAt(landing.y);
            return (
              <Fragment key={r.id}>
                <Frame rect={r} m={m} kind="row" />
                <div className="landing-line landing-line--part" style={{ top, left, width }} />
              </Fragment>
            );
          })}
        </>
      );
    case 'section':
      return <div className="landing-line landing-line--section" style={{ top: lineAt(landing.y) }} />;
    case 'use': {
      const item = items.find((it) => it.id === landing.id);
      return item ? <Frame rect={item} m={m} kind="use" /> : null;
    }
    case 'none':
      // Over its own place there is nothing to refuse.
      return landing.rects
        .filter((r) => !from.some((f) => f.x === r.x && f.y === r.y))
        .map((r) => <Frame key={r.id} rect={r} m={m} kind="none" />);
  }
};

// What the pointer carries when it comes from outside the grid: the name of what it will
// be, and what happens when it is let go here.
const Chip: FC<{ busy: Extract<Busy, { kind: 'bring' }> }> = ({ busy }) => {
  const { what, landing } = busy;
  return (
    <ModalPortal>
      <div ref={setChip} className="drag-chip">
        <span className="drag-chip__name">
          {what.icon && <Icon path={what.icon} size={18} />}
          {what.label}
        </span>
        <span className="drag-chip__words">{landingWords(landing, what, nameOfPane)}</span>
      </div>
    </ModalPortal>
  );
};

const Sizing: FC<{ busy: Extract<Busy, { kind: 'resize' }>; m: Metrics }> = ({ busy, m }) => (
  <>
    {busy.sizes.map((r) => (
      <Frame key={`${r.w}x${r.h}`} rect={r} m={m} kind="size" />
    ))}
    <Frame rect={busy.rect} m={m} kind="next" />
    <span className="size-badge">{busy.says}</span>
  </>
);

// Everything edit mode draws over the panes, in the px of the grid. It takes no presses
// itself; the action bar in it does.
export const CanvasLayer: FC<{ m: Metrics }> = ({ m }) => {
  const items = useActiveTab().items;
  const selectedIds = useDashboard((s) => s.selectedIds);
  const busy = useCanvas((s) => s.busy);
  const swapping = useCanvas((s) => s.swapping);
  const said = useCanvas((s) => s.said);
  const ref = useRef<HTMLDivElement | null>(null);
  const selected = items.filter((it) => selectedIds.includes(it.id));

  // The columns show while something is held. Drawn by CSS from their width.
  useLayoutEffect(() => {
    ref.current?.style.setProperty('--col-step', `${(m.width + 8) / m.cols}px`);
  }, [m]);

  const held =
    busy?.kind === 'move'
      ? items.filter((it) => busy.ids.includes(it.id))
      : busy?.kind === 'section'
        ? items.filter((it) => it.id === busy.header)
        : [];
  // A header holds its whole section, and that is what gets the frame.
  const section =
    selected.length === 1 && busy === null
      ? sectionOf(
          sectionsOf(items, m.cols).filter((s) => s.header?.id === selected[0].id),
          selected[0].id,
        )
      : null;

  return (
    <div
      ref={ref}
      className={`canvas-layer${busy && busy.kind !== 'mark' ? ' canvas-layer--busy' : ''}`}
      style={{ minHeight: bottomOf(items) * STEP_Y }}
    >
      {section && <div className="section-frame" style={at(boxOf(around(section.items), m))} />}
      {held.map((it) => (
        <Frame key={it.id} rect={it} m={m} kind="ghost" />
      ))}
      {busy &&
        'landing' in busy &&
        busy.landing &&
        !(busy.kind === 'section' && isStay(busy.landing, busy.header)) && (
          <Landings landing={busy.landing} m={m} from={held} brought={busy.kind === 'bring'} />
        )}
      {busy?.kind === 'bring' && <Chip busy={busy} />}
      {busy?.kind === 'resize' && <Sizing busy={busy} m={m} />}
      {busy?.kind === 'mark' && <div className="mark-box" style={at(busy.box)} />}
      {selected.length > 0 && !busy && !swapping && <PaneBar selected={selected} m={m} />}
      <span className="sr-only" role="status" data-testid="canvas-says">
        {said?.text}
      </span>
    </div>
  );
};
