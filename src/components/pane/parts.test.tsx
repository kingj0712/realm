import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pane, usePaneSize } from '../../layout/PaneContext';
import { ModalPortal } from '../ModalPortal';
import { BaseTile } from '../tiles/BaseTile';
import { Lamp } from './Lamp';
import { ListSlot } from './ListSlot';

// The parts no tile leans on yet, and the wiring between them and a pane.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Lamp', () => {
  it('presses its own button and does not open the pane', () => {
    const open = vi.fn();
    const press = vi.fn();
    const { getByRole, container } = render(
      <BaseTile
        label="Porch"
        onClick={open}
        primary={<Lamp state="on" icon="M0 0" label="Turn off Porch" onPress={press} />}
      />,
    );
    const lamp = getByRole('button', { name: 'Turn off Porch' });
    fireEvent.click(lamp);
    fireEvent.keyDown(lamp, { key: 'Enter' });
    expect(press).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector('.tile')!);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('ListSlot', () => {
  const rows = Array.from({ length: 84 }, (_, i) => i);
  const list = <ListSlot rows={rows} render={(i) => <div key={i} className="row" />} />;

  it('is cut to its slot before anything is painted', () => {
    // jsdom has no layout: give every element room for five rows.
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(120);
    const { container } = render(list);
    expect(container.querySelectorAll('.row')).toHaveLength(4);
    expect(container.querySelector('.list-slot__more')?.textContent).toBe('+80 more');
  });

  it('shows everything where there is no height to fit into', () => {
    const { container } = render(list);
    expect(container.querySelectorAll('.row')).toHaveLength(84);
  });
});

describe('ModalPortal', () => {
  it('does not hand the size of the pane it was opened from to what is in it', () => {
    const seen: string[] = [];
    const Probe = () => {
      seen.push(usePaneSize().cls);
      return null;
    };
    render(
      <Pane initial={{ w: 336, h: 104 }}>
        <Probe />
        <ModalPortal>
          <Probe />
        </ModalPortal>
      </Pane>,
    );
    expect(seen).toEqual(['S', 'M']);
  });
});
