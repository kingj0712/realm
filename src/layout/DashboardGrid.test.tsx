import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DashboardGrid, type GridTile } from './DashboardGrid';

beforeEach(() => {
  // The grid waits for a width before it draws anything.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1368);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('does not render the tiles again when only the grid around them changed', () => {
  const items: GridTile[] = ['a', 'b'].map((id, i) => ({
    id,
    type: 'ValueTile',
    x: i * 3,
    y: 0,
    w: 3,
    h: 4,
  }));
  const renderTile = vi.fn((item: GridTile) => <div>{item.id}</div>);
  const nothing = () => {};
  const grid = (selectedId: string | null, list = items) => (
    <DashboardGrid
      items={list}
      isEditing
      selectedId={selectedId}
      onSelect={nothing}
      onCommit={nothing}
      onDuplicate={nothing}
      onRemove={nothing}
      renderTile={renderTile}
      tileName={(type) => type}
    />
  );
  const { rerender } = render(grid(null));
  expect(renderTile).toHaveBeenCalledTimes(2);
  rerender(grid('a'));
  expect(renderTile).toHaveBeenCalledTimes(2);
  // A tile whose saved item did change is drawn again, and only that one.
  rerender(grid('a', [{ ...items[0] }, items[1]]));
  expect(renderTile).toHaveBeenCalledTimes(3);
});
