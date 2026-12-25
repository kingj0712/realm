// Whatever the settings can empty, one thing at a time, in every kind of pane: it still
// draws. And with a row that is none, as out of a file that somebody has edited by hand.
// A new prop is in here by itself.
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HassProvider } from '../hass';
import { createMockStore } from '../hass/MockHass';
import { Pane } from '../layout/PaneContext';
import { withField } from './panel/rowKinds';
import { TILE_REGISTRY } from './tileRegistry';
import { DrawnPane } from './DrawnPane';
import type { TileMeta } from './types';

const SIZES = [
  [336, 104],
  [336, 216],
  [680, 328],
];
const store = createMockStore();
type Props = Record<string, unknown>;

// React says on the console what it throws as well.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function wrongWith(type: string, props: Props): string | null {
  for (const [w, h] of SIZES) {
    try {
      render(
        <HassProvider store={store}>
          <Pane initial={{ w, h }} height={h}>
            <DrawnPane type={type} props={props} />
          </Pane>
        </HassProvider>,
      );
    } catch (e) {
      return `${w}x${h}: ${(e as Error).message}`;
    } finally {
      cleanup();
    }
  }
  return null;
}

// What a press on the cross, or an empty field, leaves of the default settings.
function emptied({ schema, defaultProps }: TileMeta): Array<[string, Props]> {
  return Object.entries(schema).flatMap(([prop, { kind, optional }]): Array<[string, Props]> => {
    const value = defaultProps[prop];
    if (value === undefined) return [];
    if (kind === 'entity' && !optional) return [[`no ${prop}`, { ...defaultProps, [prop]: '' }]];
    if (kind !== 'rows') return [[`no ${prop}`, withField(defaultProps, prop, undefined)]];
    const [first, ...rest] = value as unknown[];
    const withFirst = (row: unknown) => ({ ...defaultProps, [prop]: [row, ...rest] });
    const fields = typeof first === 'object' && first !== null ? Object.keys(first) : [];
    return [
      [`nothing in ${prop}`, { ...defaultProps, [prop]: [] }],
      [`an empty row in ${prop}`, withFirst(null)],
      [`a row of ${prop} that is a number`, withFirst(7)],
      ...fields
        .filter((key) => !/entityId/i.test(key) && !['cells', 'type'].includes(key))
        .map((key): [string, Props] => [
          `a row of ${prop} without ${key}`,
          withFirst(withField(first, key, '')),
        ]),
    ];
  });
}

it.each(TILE_REGISTRY.map((meta) => [meta.type, meta] as const))('%s draws without', (type, meta) => {
  const wrong = emptied(meta).flatMap(([what, props]) => {
    const error = wrongWith(type, props);
    return error ? [`${what}, ${error}`] : [];
  });
  expect(wrong).toEqual([]);
});
