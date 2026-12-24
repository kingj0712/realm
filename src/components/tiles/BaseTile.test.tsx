import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Pane } from '../../layout/PaneContext';
import { BLINK_MS, CHATTER_MS, forgetBlinks } from '../pane/alarmBlink';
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
    expect(shown(336, 104)).toEqual(['lead', 'micro', 'footer']); // S
    expect(shown(336, 216)).toEqual(['lead', 'flex', 'graphic', 'footer']); // M
    expect(shown(336, 328)).toEqual(['lead', 'flex', 'attrs', 'graphic', 'footer']); // T
    expect(shown(680, 104)).toEqual(['lead', 'flex', 'footer']); // W
    expect(shown(1368, 104)).toEqual(['lead', 'flex', 'attrs', 'footer']); // a 12 column strip
    expect(shown(680, 216)).toEqual(['lead', 'flex', 'attrs', 'graphic', 'footer']); // L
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
