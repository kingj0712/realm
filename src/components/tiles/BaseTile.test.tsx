import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BaseTile } from './BaseTile';

// Notes to self: this file exists for one line in BaseTile, the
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
