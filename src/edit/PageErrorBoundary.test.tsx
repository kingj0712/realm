import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HassProvider } from '../hass';
import { createMockStore } from '../hass/MockHass';
import { getDashboardStore, useActiveTab } from '../state';
import { PageErrorBoundary } from './PageErrorBoundary';

const store = getDashboardStore();
const { actions } = store.getState();

// Stands for whatever a document can have in it that nobody has thought of.
const Page = () => {
  const { name } = useActiveTab();
  if (name === 'Bad') throw new Error('Cannot read properties of null');
  return <p>{`The page ${name}`}</p>;
};
const show = () =>
  render(
    <HassProvider store={createMockStore()}>
      <PageErrorBoundary>
        <Page />
      </PageErrorBoundary>
    </HassProvider>,
  );

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('a page that cannot be drawn says so, and leads back to a snapshot', () => {
  actions.renameTab(store.getState().history.present.activeTabId, 'Good');
  actions.saveSnapshot('Before import');
  show();
  screen.getByText('The page Good');
  actions.setEditing(true);
  act(() => actions.renameTab(store.getState().history.present.activeTabId, 'Bad'));
  screen.getByText('This dashboard cannot be shown');
  screen.getByText('Cannot read properties of null');
  // The settings that did it do not open again.
  expect(store.getState().isEditing).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  screen.getByText('This dashboard cannot be shown');

  fireEvent.click(screen.getByRole('button', { name: 'Open Snapshots' }));
  fireEvent.click(screen.getByRole('button', { name: 'Restore Before import' }));
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Restore' })));
  screen.getByText('The page Good');
  // The bad one is kept as well: somebody may want to put it right.
  expect(store.getState().snapshots[0].name).toBe('Before restore');
});
