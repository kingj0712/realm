import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pane, usePaneSize } from '../../layout/PaneContext';
import { ModalPortal } from '../ModalPortal';
import { BaseTile } from '../tiles/BaseTile';
import { Lamp } from './Lamp';
import { ListSlot } from './ListSlot';
import { Segmented } from './Segmented';
import { SETTLE_MS, useSetpoint } from './setpoint';
import { Slider } from './Slider';
import { Stepper } from './Stepper';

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

describe('Lamp of something that turns', () => {
  const lamp = (state: 'on' | 'off', turns?: number) =>
    render(<Lamp state={state} icon="M0 0" label="Fan" turns={turns} />).container.querySelector<HTMLElement>(
      '.lamp',
    )!;

  it('turns while it is on, and never faster than the slowest alarm blinks', () => {
    expect(lamp('on', 4).className).toContain('is-turning');
    expect(lamp('on', 0.5).style.getPropertyValue('--turn')).toBe('2s');
    expect(lamp('off', 4).className).not.toContain('is-turning');
    expect(lamp('on').className).not.toContain('is-turning');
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

  it('leaves out the rows that do not matter, and keeps the order of the others', () => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(72);
    const { container } = render(
      <ListSlot
        rows={rows.slice(0, 6)}
        first={(i) => i === 4}
        render={(i) => (
          <div key={i} className="row">
            {i}
          </div>
        )}
      />,
    );
    expect([...container.querySelectorAll('.row')].map((r) => r.textContent)).toEqual(['0', '4']);
    expect(container.querySelector('.list-slot__more')?.textContent).toBe('+4 more');
  });

  it('lays rows out in columns, and never in more of them than it has rows', () => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(72);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(700);
    const at = (count: number) => {
      const { container } = render(
        <ListSlot
          rows={rows.slice(0, count)}
          columnPx={200}
          render={(i) => <div key={i} className="row" />}
        />,
      );
      const slot = container.querySelector<HTMLElement>('.list-slot')!;
      const found = [slot.style.getPropertyValue('--list-cols'), container.querySelectorAll('.row').length];
      cleanup();
      return found;
    };
    // Three columns of three rows.
    expect(at(20)).toEqual(['3', 8]);
    expect(at(9)).toEqual(['3', 9]);
    expect(at(2)).toEqual(['2', 2]);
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

describe('Slider', () => {
  const mount = (props: Partial<Parameters<typeof Slider>[0]> = {}) => {
    const commit = vi.fn();
    const draft = vi.fn();
    const { getByRole, container } = render(
      <Slider
        label="Level"
        value={40}
        requested={undefined}
        format={(v) => `${v}%`}
        onCommit={commit}
        onDraft={draft}
        {...props}
      />,
    );
    // 212px wide with a 12px cap: 2px a percent.
    const row = container.querySelector<HTMLElement>('.slider__row')!;
    row.getBoundingClientRect = () => ({ left: 0, top: 0, width: 212, height: 32 }) as DOMRect;
    const cap = getByRole('slider');
    cap.getBoundingClientRect = () => ({ left: 80, top: 6, width: 12, height: 20 }) as DOMRect;
    Object.defineProperty(cap, 'offsetWidth', { value: 12 });
    return { commit, draft, row, cap };
  };
  const at = (clientX: number, clientY = 16, pointerType = 'mouse') => ({
    pointerId: 1,
    button: 0,
    clientX,
    clientY,
    pointerType,
  });

  it('sends once, when a mouse lets go', () => {
    const { commit, draft, row } = mount();
    fireEvent.pointerDown(row, at(126));
    fireEvent.pointerMove(row, at(146));
    expect(draft).toHaveBeenLastCalledWith(70);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.pointerUp(row, at(146));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(70);
    expect(draft).toHaveBeenLastCalledWith(null);
  });

  it('ignores a finger on the track, and one that scrolls the page', () => {
    const { commit, draft, row, cap } = mount();
    fireEvent.pointerDown(row, at(180, 16, 'touch'));
    fireEvent.pointerUp(row, at(180, 16, 'touch'));
    fireEvent.pointerDown(cap, at(86, 16, 'touch'));
    fireEvent.pointerMove(row, at(90, 40, 'touch'));
    fireEvent.pointerMove(row, at(150, 60, 'touch'));
    fireEvent.pointerUp(row, at(150, 60, 'touch'));
    expect(draft).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('follows a finger that takes the cap and moves it sideways', () => {
    const { commit, row, cap } = mount();
    fireEvent.pointerDown(cap, at(86, 16, 'touch'));
    fireEvent.pointerMove(row, at(106, 18, 'touch'));
    fireEvent.pointerUp(row, at(106, 18, 'touch'));
    expect(commit).toHaveBeenCalledWith(50);
  });

  it('forgets the drag when the page takes over', () => {
    const { commit, draft, row } = mount();
    fireEvent.pointerDown(row, at(126));
    fireEvent.pointerCancel(row, at(126));
    fireEvent.pointerUp(row, at(126));
    expect(draft).toHaveBeenLastCalledWith(null);
    expect(commit).not.toHaveBeenCalled();
  });

  it('walks with the arrow keys and sends when the key comes up', () => {
    const { commit, cap } = mount();
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    expect(cap.getAttribute('aria-valuetext')).toBe('50%');
    expect(commit).not.toHaveBeenCalled();
    fireEvent.keyUp(cap, { key: 'ArrowRight' });
    expect(commit).toHaveBeenCalledWith(50);
  });

  it('sends nothing when it ends where it was', () => {
    const { commit, row, cap } = mount();
    fireEvent.pointerDown(row, at(126));
    fireEvent.pointerMove(row, at(86));
    fireEvent.pointerUp(row, at(86));
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyDown(cap, { key: 'ArrowLeft' });
    fireEvent.keyUp(cap, { key: 'ArrowLeft' });
    expect(commit).not.toHaveBeenCalled();
  });

  it('stands where it was asked to be until the device agrees', () => {
    const { cap, commit } = mount({ requested: 80 });
    expect(cap.getAttribute('aria-valuenow')).toBe('80');
    fireEvent.keyDown(cap, { key: 'Home' });
    fireEvent.keyUp(cap, { key: 'Home' });
    expect(commit).toHaveBeenCalledWith(0);
  });
});

describe('Segmented', () => {
  const options = ['Off', 'Low', 'High'].map((label) => ({ value: label.toLowerCase(), label }));
  const mount = (width: number) => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width);
    const select = vi.fn();
    const open = vi.fn();
    const view = render(
      <div onClick={open}>
        <Segmented label="Fan" options={options} value="low" requested={undefined} onSelect={select} />
      </div>,
    );
    return { ...view, select, open };
  };

  it('moves with the arrows and picks only when it is pressed', () => {
    const { getByRole, select } = mount(300);
    const low = getByRole('radio', { name: 'Low' });
    expect(low.getAttribute('aria-checked')).toBe('true');
    low.focus();
    fireEvent.keyDown(low, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByRole('radio', { name: 'High' }));
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(document.activeElement!);
    expect(select).toHaveBeenCalledWith('high');
    // Asking for what is already there is not a command.
    fireEvent.click(low);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it('is one button with a list where its options do not fit', () => {
    const { getByRole, queryByRole, select, open } = mount(150);
    expect(queryByRole('radiogroup')).toBeNull();
    const button = getByRole('button', { name: 'Fan: Low' });
    fireEvent.click(button);
    expect(document.activeElement).toBe(getByRole('menuitemradio', { name: 'Low' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(getByRole('menuitemradio', { name: 'Off' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.click(getByRole('menuitemradio', { name: 'High' }));
    expect(select).toHaveBeenCalledWith('high');
    expect(queryByRole('menu')).toBeNull();
    // None of that opened the pane it stands in.
    expect(open).not.toHaveBeenCalled();
  });
});

describe('Stepper', () => {
  const Target = ({ onCommit }: { onCommit: (v: number) => void }) => {
    const setpoint = useSetpoint({ value: 68, min: 60, max: 71, step: 1, onCommit });
    return <Stepper label="target" setpoint={setpoint} text={String(setpoint.value)} />;
  };

  it('sends one command for a run of presses, and stops at the limit', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const { getByRole, container } = render(<Target onCommit={commit} />);
    const up = getByRole('button', { name: 'Raise target' });
    for (let i = 0; i < 5; i += 1) fireEvent.click(up);
    expect(container.querySelector('.stepper__value')?.textContent).toBe('71');
    expect(container.querySelector('.is-asked')).not.toBeNull();
    expect(up.hasAttribute('disabled')).toBe(true);
    expect(commit).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(SETTLE_MS));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(71);
    vi.useRealTimers();
  });

  it('counts two presses that come before it is drawn again', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const { getByRole } = render(<Target onCommit={commit} />);
    const up = getByRole('button', { name: 'Raise target' });
    act(() => {
      up.click();
      up.click();
    });
    act(() => void vi.advanceTimersByTime(SETTLE_MS));
    expect(commit).toHaveBeenCalledWith(70);
    vi.useRealTimers();
  });

  it('does not lose a press when its pane goes away', () => {
    const commit = vi.fn();
    const { getByRole, unmount } = render(<Target onCommit={commit} />);
    fireEvent.click(getByRole('button', { name: 'Lower target' }));
    unmount();
    expect(commit).toHaveBeenCalledWith(67);
  });
});
