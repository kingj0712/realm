import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Pane } from '../../layout/PaneContext';
import { BLINK_MS, CHATTER_MS, forgetBlinks } from '../pane/alarmBlink';
import type { CommandView } from '../pane';
import { BaseTile, type TileStatus } from './BaseTile';

// Notes to self: the keyboard block exists for one line in BaseTile, the
// `e.target !== e.currentTarget` guard in its keydown handler. keydown
// bubbles, so without the guard Enter or Space on a button inside a pane (a
// thermostat stepper, a vehicle lock) also opened the pane's modal. Removing
// the guard once left every other test green, which is why it has its own.
afterEach(cleanup);

function setup() {
  const openPane = vi.fn();
  const pressInner = vi.fn();
  render(
    <BaseTile label="Thermostat" onClick={openPane}>
      <button type="button" onClick={pressInner}>
        plus
      </button>
    </BaseTile>,
  );
  const inner = screen.getByRole('button', { name: 'plus' });
  // The pane is the focusable ancestor that carries role="button".
  const pane = inner.closest<HTMLElement>('.tile')!;
  return { openPane, pane, inner };
}

describe('BaseTile keyboard', () => {
  it('opens on Enter and on Space when the pane itself has focus', () => {
    const { openPane, pane } = setup();
    fireEvent.keyDown(pane, { key: 'Enter' });
    expect(openPane).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(pane, { key: ' ' });
    expect(openPane).toHaveBeenCalledTimes(2);
  });

  it('does not open when Enter or Space is pressed on a control inside it', () => {
    const { openPane, inner } = setup();
    fireEvent.keyDown(inner, { key: 'Enter' });
    fireEvent.keyDown(inner, { key: ' ' });
    expect(openPane).not.toHaveBeenCalled();
  });

  it('leaves the inner key press alone, so the browser can still click the control', () => {
    // The old handler called preventDefault() on the bubbled event, which is
    // what stopped the button's own activation.
    const { inner } = setup();
    // fireEvent returns false when a handler called preventDefault().
    expect(fireEvent.keyDown(inner, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(inner, { key: ' ' })).toBe(true);
  });

  it('claims Enter and Space on the pane, so Space does not scroll the page', () => {
    const { pane } = setup();
    expect(fireEvent.keyDown(pane, { key: ' ' })).toBe(false);
    expect(fireEvent.keyDown(pane, { key: 'Enter' })).toBe(false);
  });

  it('ignores other keys', () => {
    const { openPane, pane } = setup();
    fireEvent.keyDown(pane, { key: 'a' });
    fireEvent.keyDown(pane, { key: 'Tab' });
    expect(openPane).not.toHaveBeenCalled();
  });

  it('is focusable and announced as a button only when it can be opened', () => {
    const { pane } = setup();
    expect(pane.getAttribute('role')).toBe('button');
    expect(pane.tabIndex).toBe(0);
    cleanup();

    render(<BaseTile label="Static">body</BaseTile>);
    const still = screen.getByText('body').closest<HTMLElement>('.tile')!;
    expect(still.hasAttribute('role')).toBe(false);
    expect(still.hasAttribute('tabindex')).toBe(false);
    // No handler either: a key press on it is not claimed.
    expect(fireEvent.keyDown(still, { key: 'Enter' })).toBe(true);
  });
});

describe('BaseTile status', () => {
  const draw = (status: TileStatus, props: Partial<Parameters<typeof BaseTile>[0]> = {}) => {
    const { container } = render(
      <BaseTile label="Pane" status={status} {...props}>
        body
      </BaseTile>,
    );
    return (selector: string) => container.querySelector(selector);
  };

  it.each(['ok', 'info', 'idle'] as const)('draws no mark on a normal pane (%s)', (status) => {
    const q = draw(status, { pill: 'Closed' });
    expect(q('.status-glyph')).toBeNull();
    expect(q('.tile__pill')?.textContent).toBe('Closed');
  });

  it('marks a warning and an alarm with a shape that has a name', () => {
    expect(draw('warn')('.status-glyph--warn')?.getAttribute('aria-label')).toBe('Warning');
    cleanup();
    expect(draw('alarm')('.status-glyph--alarm')?.getAttribute('aria-label')).toBe('Alarm');
  });

  it('draws one mark at most: the priority wins over the data quality', () => {
    const q = draw('warn', { quality: 'offline' });
    expect(q('.tile__aside')?.querySelectorAll('.status-glyph')).toHaveLength(1);
    expect(q('.status-glyph--warn')).not.toBeNull();
  });

  it('leaves the mark to the body when the pane has its own window', () => {
    expect(draw('alarm', { indicator: 'body' })('.status-glyph')).toBeNull();
  });

  it('reads the old "unavail" pill as offline and any other stale pane as old', () => {
    expect(draw('stale', { pill: 'unavail' })('.status-glyph--offline')).not.toBeNull();
    cleanup();
    expect(draw('stale', { pill: '7 mo ago' })('.status-glyph--stale')).not.toBeNull();
  });

  it('shows a notice without calling the pane abnormal', () => {
    const q = draw('idle', { advisory: true });
    expect(q('.status-glyph--advisory')).not.toBeNull();
    expect(q('.tile--idle')).not.toBeNull();
  });
});

describe('BaseTile alarm blink', () => {
  afterEach(() => {
    vi.useRealTimers();
    forgetBlinks();
  });
  const blinking = (c: HTMLElement) => c.querySelector('.tile')!.classList.contains('is-blinking');
  const alarm = (since?: string) => (
    <BaseTile label="Leak" status="alarm" since={since}>
      body
    </BaseTile>
  );

  it('stops by itself after a minute and keeps the alarm look', () => {
    vi.useFakeTimers();
    const { container } = render(alarm('2026-12-24T14:00:00Z'));
    expect(blinking(container)).toBe(true);
    act(() => vi.advanceTimersByTime(BLINK_MS - 100));
    expect(blinking(container)).toBe(true);
    act(() => vi.advanceTimersByTime(200));
    expect(blinking(container)).toBe(false);
    expect(container.querySelector('.tile')?.classList.contains('is-unacked')).toBe(true);
  });

  it('does not start over when the pane comes back after a tab switch', () => {
    vi.useFakeTimers();
    render(alarm('2026-12-24T14:00:00Z'));
    act(() => vi.advanceTimersByTime(BLINK_MS + 100));
    cleanup();
    expect(blinking(render(alarm('2026-12-24T14:00:00Z')).container)).toBe(false);
    cleanup();
    // A later leak is a new alarm.
    expect(blinking(render(alarm('2026-12-24T19:00:00Z')).container)).toBe(true);
  });

  it('belongs to one entity: a second pane on it with looser limits does not restart it', () => {
    vi.useFakeTimers();
    const freezer = (status: 'alarm' | 'ok') => (
      <BaseTile key={status} label="Freezer" entityId="sensor.freezer" status={status}>
        body
      </BaseTile>
    );
    const { container, rerender } = render(<>{freezer('alarm')}</>);
    act(() => vi.advanceTimersByTime(BLINK_MS + 100));
    rerender(
      <>
        {freezer('alarm')}
        {freezer('ok')}
      </>,
    );
    act(() => vi.advanceTimersByTime(CHATTER_MS + 1000));
    rerender(<>{freezer('alarm')}</>);
    expect(blinking(container)).toBe(false);
  });

  it('starts again when the screen wakes up', () => {
    vi.useFakeTimers();
    const { container } = render(alarm('2026-12-24T14:00:00Z'));
    act(() => vi.advanceTimersByTime(BLINK_MS + 100));
    expect(blinking(container)).toBe(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(blinking(container)).toBe(true);
  });

  it('never blinks for a warning', () => {
    const { container } = render(
      <BaseTile label="Fuel" status="warn">
        body
      </BaseTile>,
    );
    expect(blinking(container)).toBe(false);
  });
});

describe('BaseTile slots', () => {
  const SLOTS = ['lead', 'micro', 'flex', 'attrs', 'graphic', 'visual', 'footer'] as const;
  const shown = (w: number, h: number, extra: Partial<Parameters<typeof BaseTile>[0]> = {}) => {
    const { container } = render(
      <Pane initial={{ w, h }}>
        <BaseTile
          label="Pane"
          primary="p"
          context="c"
          micro="m"
          flex="f"
          attrs="a"
          graphic="g"
          footer="b"
          {...extra}
        />
      </Pane>,
    );
    const found = SLOTS.filter((s) => container.querySelector(`.tile__${s}`));
    cleanup();
    return found;
  };

  it('shows what each size has room for', () => {
    expect(shown(336, 104, { footer: undefined })).toEqual(['lead', 'micro']); // S
    expect(shown(336, 216)).toEqual(['lead', 'flex', 'graphic', 'footer']); // M
    expect(shown(336, 328)).toEqual(['lead', 'flex', 'attrs', 'graphic', 'footer']); // T
    expect(shown(680, 104)).toEqual(['lead', 'flex', 'footer']); // W
    expect(shown(1368, 104)).toEqual(['lead', 'flex', 'attrs', 'footer']); // a 12 column strip
    expect(shown(680, 216)).toEqual(['lead', 'flex', 'attrs', 'graphic', 'footer']); // L
  });

  it('puts the controls of a short pane where the trend would be, or under the hero', () => {
    expect(shown(336, 104)).toEqual(['lead', 'footer']);
    // A slider takes the width and the place of the context line. The trend stays.
    expect(shown(336, 104, { footerAtS: 'under' })).toEqual(['lead', 'micro', 'footer']);
    const { container } = render(
      <Pane initial={{ w: 336, h: 104 }}>
        <BaseTile label="Pane" primary="p" context="c" footer="b" footerAtS="under" />
      </Pane>,
    );
    expect(container.querySelector('.tile__context')).toBeNull();
  });

  it('starts at the top without a hero, for a list that needs the rows', () => {
    expect(
      shown(336, 216, { primary: null, context: undefined, footer: undefined, graphic: undefined }),
    ).toEqual(['flex']);
  });

  it('has two rows of controls only in a tall pane, the main one at the bottom', () => {
    const rows = (h: number) => {
      const { container } = render(
        <Pane initial={{ w: 336, h }}>
          <BaseTile label="Pane" primary="p" footer={['main', 'second']} />
        </Pane>,
      );
      const found = [...container.querySelectorAll('.tile__foot-row')].map((r) => r.textContent);
      cleanup();
      return found;
    };
    expect(rows(104)).toEqual(['main']);
    expect(rows(216)).toEqual(['main']);
    expect(rows(328)).toEqual(['second', 'main']);
  });

  it('gives a pane that is nothing but controls as many rows as stand under its hero', () => {
    const rows = (h: number, footerRows: number) => {
      const { container } = render(
        <Pane initial={{ w: 336, h }}>
          <BaseTile label="Pane" primary="p" footerRows={footerRows} footer={['a', 'b', 'c']} />
        </Pane>,
      );
      const found = container.querySelectorAll('.tile__foot-row').length;
      cleanup();
      return found;
    };
    expect([104, 188, 216, 328].map((h) => rows(h, 3))).toEqual([1, 1, 2, 3]);
    // Wanting fewer than a tall pane would have gets fewer.
    expect(rows(328, 1)).toBe(1);
  });

  it('stands the chart beside the controls at XL for a pane that asks, and nowhere else', () => {
    const beside = (w: number, h: number, flexAtXL?: 'side') => {
      const { container } = render(
        <Pane initial={{ w, h }}>
          <BaseTile label="Pane" primary="p" flex="f" footer="b" flexAtXL={flexAtXL} />
        </Pane>,
      );
      const found = container.querySelector('.flex-beside') != null;
      cleanup();
      return found;
    };
    expect(beside(680, 328, 'side')).toBe(true);
    expect(beside(680, 328)).toBe(false);
    expect(beside(680, 216, 'side')).toBe(false);
  });

  it('drops the chart of a low pane before its controls run into it', () => {
    // 188px: 60 under the hero, 48 of them for the controls.
    expect(shown(336, 188, { attrs: undefined, graphic: undefined })).toEqual(['lead', 'footer']);
    expect(shown(336, 188, { attrs: undefined, graphic: undefined, footer: undefined })).toEqual([
      'lead',
      'flex',
    ]);
  });

  it('lets the figures be the block of a regular pane that has no chart', () => {
    expect(shown(336, 216, { flex: undefined, graphic: undefined })).toEqual(['lead', 'attrs', 'footer']);
  });

  it('puts a dial in place of the hero, except where a dial does not fit', () => {
    const dial = { visual: 'v', graphic: undefined, footer: undefined, micro: undefined };
    expect(shown(336, 216, { ...dial, flex: undefined, attrs: undefined })).toEqual(['visual']);
    expect(shown(336, 104, { ...dial, attrs: undefined })).toEqual(['lead']);
  });

  it('still draws children the old way when there is no primary', () => {
    const { container } = render(<BaseTile label="Old">body</BaseTile>);
    expect(container.querySelector('.tile__body')?.textContent).toBe('body');
    expect(container.querySelector('.tile__body--slots')).toBeNull();
  });
});

describe('BaseTile with controls', () => {
  const mount = (command: CommandView = { phase: 'idle' }) => {
    const open = vi.fn();
    const press = vi.fn();
    const { container } = render(
      <Pane initial={{ w: 336, h: 216 }}>
        <BaseTile
          label="Garage"
          word="Closed"
          onClick={open}
          command={command}
          primary="p"
          context="Since noon"
          footer={
            <button type="button" onClick={press}>
              Open
            </button>
          }
        />
      </Pane>,
    );
    return { open, press, container };
  };

  it('is a group whose label opens the details, not a button around buttons', () => {
    const { open, container } = mount();
    const pane = container.querySelector('.tile')!;
    expect(pane.getAttribute('role')).toBe('group');
    expect(pane.hasAttribute('tabindex')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Garage, details' }));
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(pane);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('does nothing when a press lands beside a control in the footer', () => {
    const { open, press, container } = mount();
    fireEvent.click(container.querySelector('.tile__footer')!);
    fireEvent.click(container.querySelector('.tile__foot-row')!);
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(press).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it('shows the request, the wait and the reason in place of the line and the word', () => {
    const read = (command: CommandView) => {
      const { container } = mount(command);
      const text = (s: string) => container.querySelector(s)?.textContent ?? null;
      const found = [text('.context-line'), text('.tile__tag'), text('.tile__pill')];
      cleanup();
      return found;
    };
    expect(read({ phase: 'idle' })).toEqual([null, null, 'Closed']);
    expect(read({ phase: 'asked', says: 'Opening' })).toEqual(['Opening', null, 'Closed']);
    expect(read({ phase: 'pending', says: 'Opening' })).toEqual(['Opening', 'Pending', null]);
    expect(read({ phase: 'failed', reason: 'No response' })).toEqual(['No response', null, 'Closed']);
    expect(read({ phase: 'delivered' })).toEqual([null, 'Sent', null]);
  });
});
