import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassProvider, HassStore } from '../hass';
import type { HassEntity } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ToastHost } from './ToastHost';
import { TileModal } from './tiles/TileModal';
import { ToggleTile } from './tiles/ToggleTile';

// What a keyboard and a screen reader meet when something opens over the dashboard,
// and who tells the operator that a command went wrong.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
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
    // Not on the button that says yes.
    expect(document.activeElement?.textContent).toBe('Cancel');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialogs()).toHaveLength(1);
    expect(document.activeElement).toBe(unlock);
  });
});

describe('a command that goes wrong', () => {
  const light = (state: string): HassEntity => ({
    entity_id: 'light.den',
    state,
    attributes: { friendly_name: 'Den' },
    last_changed: new Date().toISOString(),
    last_updated: new Date().toISOString(),
    context: { id: 'c', user_id: null, parent_id: null },
  });
  const toasts = () => [...document.querySelectorAll('.toast__detail')].map((t) => t.textContent);
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  let answer: { ok: () => void; no: (e: unknown) => void };
  const mount = () => {
    const store = new HassStore({ 'light.den': light('off') });
    store.setServiceHandler(() => new Promise<void>((ok, no) => (answer = { ok, no })));
    const view = render(
      <HassProvider store={store}>
        <ToggleTile entityId="light.den" />
        <ToastHost />
      </HassProvider>,
    );
    fireEvent.click(view.getByRole('button', { name: 'Den' }));
    return store;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('is told once, by the pane that sent it', async () => {
    mount();
    answer.no({ message: 'Refused' });
    await wait(0);
    expect(toasts()).toEqual(['Turning on: Refused']);
  });

  it('is told once when Home Assistant gives up after the pane has', async () => {
    mount();
    await wait(11_500);
    answer.no({ message: 'Failed to deliver message' });
    await wait(10);
    expect(toasts()).toEqual(['Turning on: No response']);
  });

  it('is taken back when the lamp comes on after all', async () => {
    const store = mount();
    await wait(10_600);
    expect(toasts()).toHaveLength(1);
    act(() => store.setEntity('light.den', { state: 'on' }));
    expect(toasts()).toEqual([]);
    expect(document.querySelector('.request-line--failed')).toBeNull();
  });

  it('says nothing about a call that worked', async () => {
    const store = mount();
    act(() => store.setEntity('light.den', { state: 'on' }));
    answer.ok();
    await wait(1000);
    expect(document.querySelectorAll('.toast')).toHaveLength(0);
  });
});
