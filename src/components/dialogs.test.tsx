import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmModal } from './ConfirmModal';
import { TileModal } from './tiles/TileModal';

// What a keyboard and a screen reader meet when something opens over the dashboard.
afterEach(() => {
  cleanup();
});

const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role=dialog]')];

describe('a window', () => {
  const Page = () => {
    const [open, setOpen] = useState(false);
    const [asking, setAsking] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Den
        </button>
        <button type="button">Next pane</button>
        {open && (
          <TileModal title="Den" onClose={() => setOpen(false)}>
            <button type="button" onClick={() => setAsking(true)}>
              Unlock
            </button>
          </TileModal>
        )}
        {asking && <ConfirmModal message="Unlock?" onConfirm={() => {}} onCancel={() => setAsking(false)} />}
      </>
    );
  };
  // StrictMode runs every effect twice in development: the focus must survive that.
  const show = () =>
    render(
      <StrictMode>
        <Page />
      </StrictMode>,
    );
  const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });

  it('has a name, takes the focus, and gives it back to what opened it', () => {
    const { getByRole } = show();
    const opener = getByRole('button', { name: 'Den' });
    opener.focus();
    fireEvent.click(opener);
    const [window] = dialogs();
    expect(window.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(window.getAttribute('aria-labelledby')!)?.textContent).toBe('Den');
    expect(document.activeElement).toBe(window);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps Tab inside', () => {
    const { getByRole } = show();
    fireEvent.click(getByRole('button', { name: 'Den' }));
    const inside = within(dialogs()[0]);
    const close = inside.getByRole('button', { name: 'close' });
    const last = inside.getByRole('button', { name: 'Unlock' });
    tab(true);
    expect(document.activeElement).toBe(last);
    tab();
    expect(document.activeElement).toBe(close);
    tab(true);
    expect(document.activeElement).toBe(last);
  });

  it('closes one at a time, the question before the details it came from', () => {
    const { getByRole } = show();
    fireEvent.click(getByRole('button', { name: 'Den' }));
    const unlock = within(dialogs()[0]).getByRole('button', { name: 'Unlock' });
    unlock.focus();
    fireEvent.click(unlock);
    expect(dialogs()).toHaveLength(2);
    expect(document.activeElement?.textContent).toBe('Confirm');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialogs()).toHaveLength(1);
    expect(document.activeElement).toBe(unlock);
  });
});
