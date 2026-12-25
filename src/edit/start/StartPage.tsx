import { useMemo, type FC, type ReactNode } from 'react';
import { isSampled, useHouse, type House } from '../../house';
import { useActiveTab, useCanEdit, useDashboard, useDashboardActions } from '../../state';
import { setCanvas } from '../canvas/canvasStore';
import { layOutHome } from '../sections';
import { useMedia } from '../ui/useMedia';
import { templatesFor } from './fitted';
import { planOfHome } from './homePlan';
import { PageView, fitPage, useWidth } from './PageView';
import { someOf } from './choice';
import type { LayoutItem } from '../types';

interface StartPageProps {
  onBuild: () => void;
  onTemplates: () => void;
}

// What stands on a tab with nothing on it, which is the first thing anybody sees of Realm:
// three ways to begin. In edit mode the canvas has its own line there.
export const StartPage: FC<StartPageProps> = (props) => {
  const isEditing = useDashboard((s) => s.isEditing);
  const { items } = useActiveTab();
  const canEdit = useCanEdit();
  if (isEditing || items.length > 0) return null;
  return canEdit ? (
    <ThreeWays {...props} />
  ) : (
    <p className="start-quiet">There is nothing here yet. An administrator can set up this dashboard.</p>
  );
};

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function knownWords(house: House): string {
  if (isSampled(house)) return 'Home Assistant is not connected, so these are the devices of a sample house.';
  const { floors, areas, devices } = house;
  const parts = [
    ...(floors.length > 0 ? [counted(floors.length, 'floor')] : []),
    ...(areas.length > 0 ? [counted(areas.length, 'room')] : []),
    counted(devices.length, 'device'),
  ];
  return `Home Assistant knows ${someOf(parts)}.`;
}

const PICTURE_PX = 372; // what start.css leaves of the picture inside its margin

const ThreeWays: FC<StartPageProps> = ({ onBuild, onTemplates }) => {
  const house = useHouse();
  const { setEditing } = useDashboardActions();
  const isDesk = useMedia('(min-width: 900px) and (pointer: fine)');
  const home = useMemo(() => {
    let n = 0;
    return layOutHome(planOfHome(house), () => `home ${n++}`)[0]?.items ?? [];
  }, [house]);
  // The longest one, it fills the picture.
  const template = templatesFor(house).at(-1)!;

  return (
    <div className="start">
      <h1 className="start__title">How do you want to start?</h1>
      <p className="start__known">{knownWords(house)}</p>
      <div className="start__ways">
        <Way
          title="Build from my home"
          about="A page for the whole house, then a tab per floor with a section per room. You choose what goes in."
          action="Build"
          isFirst
          onChoose={onBuild}
          picture={<Picture items={home} />}
        />
        <Way
          title="From a template"
          about="A finished page with your devices in it."
          action="Choose"
          onChoose={onTemplates}
          picture={<Picture items={template.items} />}
        />
        <Way
          title="Start empty"
          about="One pane after the other, as you like it."
          action="Start"
          onChoose={(button) => {
            // This page goes. With a mouse the house stands beside the empty one at once;
            // where it covers all of it, the place of the first pane is what to see first.
            const root = button.getRootNode() as ShadowRoot;
            setEditing(true);
            if (isDesk) setCanvas({ add: { from: 'house' }, panel: false });
            else
              requestAnimationFrame(() =>
                root.querySelector<HTMLElement>('.empty-page__first')?.focus({ preventScroll: true }),
              );
          }}
          picture={<EmptyGrid />}
        />
      </div>
    </div>
  );
};

interface WayProps {
  title: string;
  about: string;
  action: string;
  isFirst?: boolean;
  picture: ReactNode;
  onChoose: (button: HTMLElement) => void;
}

const Way: FC<WayProps> = ({ title, about, action, isFirst, picture, onChoose }) => (
  <article className={`start-way${isFirst ? ' start-way--first' : ''}`}>
    <div className="start-way__picture">{picture}</div>
    <div className="start-way__text">
      <h2 className="start-way__title">{title}</h2>
      <p className="start-way__about">{about}</p>
      {/* The button reaches over the whole card (start.css). */}
      <button
        type="button"
        className={`btn start-way__btn${isFirst ? ' btn--primary' : ''}`}
        aria-label={`${title}: ${action}`}
        onClick={(e) => onChoose(e.currentTarget)}
      >
        {action}
      </button>
    </div>
  </article>
);

const Picture: FC<{ items: readonly LayoutItem[] }> = ({ items }) => {
  const [ref, box] = useWidth();
  const { width, scale } = fitPage(box);
  return (
    <div ref={ref} className="start-way__page">
      {box > 0 && <PageView items={items} width={width} scale={scale} cut={PICTURE_PX} />}
    </div>
  );
};

// The grid with nothing in it, and the place of the first pane.
const EmptyGrid: FC = () => (
  <svg className="start-grid" viewBox="0 0 312 600" aria-hidden>
    {Array.from({ length: 10 }, (_, row) =>
      [0, 1].map((column) => (
        <rect
          key={`${row} ${column}`}
          x={column * 160 + 0.5}
          y={row * 60 + 0.5}
          width="151"
          height="51"
          rx="2"
        />
      )),
    )}
    <rect className="start-grid__first" x="1" y="1" width="150" height="50" rx="2" />
    <path className="start-grid__plus" d="M76 18v16M68 26h16" />
  </svg>
);
