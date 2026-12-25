import { useMemo, useState, type FC, type KeyboardEvent } from 'react';
import { useHouse } from '../../house';
import { uid } from '../../hass/uid';
import { isHeader } from '../../layout/sections';
import { useDashboardActions } from '../../state';
import { offerUndo } from '../canvas/commands';
import { madeWords } from './choice';
import { templatesFor, type FittedTemplate } from './fitted';
import { PageView, fitPage, useWidth } from './PageView';
import { StartWindow, useSteps, type Step } from './StartWindow';

// How high the small picture in a card is.
const CARD_PX = 112;

const foundWords = ({ panes, of }: { panes: number; of: number }): string =>
  panes === of ? `All ${of} panes found a device` : `${panes} of ${of} panes found a device`;

// "From a template": three finished pages with the devices of this house in them.
export const Templates: FC<{ onClose: () => void }> = ({ onClose }) => {
  const house = useHouse();
  const { addTabs } = useDashboardActions();
  const templates = useMemo(() => templatesFor(house), [house]);
  const [id, setId] = useState(templates[0].id);
  const [step, setStep] = useState<Step>('choose');
  const chosen = templates.find((t) => t.id === id) ?? templates[0];
  const headers = chosen.items.filter(isHeader).length;

  // One stop for Tab, and the arrows inside, as in any group of which one is chosen.
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = (templates.indexOf(chosen) + by + templates.length) % templates.length;
    setId(templates[at].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[at].focus();
  };

  const create = () => {
    // Ids of its own, so the same one can be made twice.
    addTabs([{ name: chosen.name, items: chosen.items.map((item) => ({ ...item, id: uid() })) }]);
    onClose();
    offerUndo(`Made the tab ${chosen.name}`, 'Press a pane for its details.');
  };

  return (
    <StartWindow
      title="From a template"
      choose={
        <div className="start-cards" role="radiogroup" aria-label="Templates" onKeyDown={walk}>
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              isChosen={template === chosen}
              onChoose={() => {
                setId(template.id);
                setStep('look');
              }}
            />
          ))}
        </div>
      }
      page={<TemplatePage key={chosen.id} template={chosen} />}
      makes={madeWords(1, headers, chosen.items.length - headers)}
      action="Create"
      canAct={chosen.items.length > 0}
      step={step}
      onStep={setStep}
      onAct={create}
      onClose={onClose}
    />
  );
};

interface CardProps {
  template: FittedTemplate;
  isChosen: boolean;
  onChoose: () => void;
}

const TemplateCard: FC<CardProps> = ({ template, isChosen, onChoose }) => {
  const [ref, box] = useWidth();
  const { name, description, found, items } = template;
  const { width, scale } = fitPage(box);
  return (
    <div className="start-card" data-chosen={isChosen || undefined}>
      <div ref={ref} className="start-card__picture" style={{ height: CARD_PX }}>
        {box > 0 && <PageView items={items} width={width} scale={scale} cut={CARD_PX} />}
      </div>
      <div className="start-card__text">
        <button
          type="button"
          role="radio"
          aria-checked={isChosen}
          tabIndex={isChosen ? 0 : -1}
          className="start-card__name"
          onClick={onChoose}
        >
          {name}
        </button>
        <p className="start-card__about">{description}</p>
        {found && <p className="start-card__found">{foundWords(found)}</p>}
      </div>
    </div>
  );
};

const TemplatePage: FC<{ template: FittedTemplate }> = ({ template }) => {
  const [ref, box] = useWidth();
  const { width, scale } = fitPage(box, useSteps() ? Math.max(box, 360) : undefined);
  const { items, left } = template;
  return (
    // There is nothing in it to go to with Tab, and it is longer than the window.
    <div ref={ref} className="start-page" tabIndex={0} role="region" aria-label={`The page ${template.name}`}>
      {left.length > 0 && (
        <p className="start-left">
          <span className="start-left__word">Left out</span> {left.join(', ')}
        </p>
      )}
      {box > 0 && <PageView items={items} width={width} scale={scale} />}
    </div>
  );
};
