import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type FC } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassProvider, createMockStore } from '../../../hass';
import { NumberField, numberIn } from './NumberField';

describe('a number somebody types', () => {
  it.each<[text: string, point: number | null, comma: number | null]>([
    ['18', 18, 18],
    ['18.5', 18.5, 18.5],
    ['18,5', 18.5, 18.5],
    ['.5', 0.5, 0.5],
    ['-3', -3, -3],
    ['\u22123', -3, -3],
    // The same text is five thousand in one language and five in the other.
    ['5,000', 5000, 5],
    ['5.000', 5, 5000],
    ['1,200.5', 1200.5, 1200.5],
    ['1.200,5', 1200.5, 1200.5],
    ['1 200,5', 1200.5, 1200.5],
    ["1'200.5", 1200.5, 1200.5],
    ['1,234,567', 1234567, 1234567],
    // Nobody writes thousands with a zero in front.
    ['0,125', 0.125, 0.125],
    ['0.125', 0.125, 0.125],
    ['18.', 18, 18],
    ['-', null, null],
    ['1,2,3', null, null],
    ['12,34.5', null, null],
    ['abc', null, null],
  ])('%s', (text, point, comma) => {
    expect([numberIn(text, '.'), numberIn(text, ',')]).toEqual([point, comma]);
  });
});

describe('the field', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const saved: Array<number | undefined> = [];
  const Field: FC<{ first?: number }> = ({ first }) => {
    const [value, setValue] = useState(first);
    return (
      <NumberField
        label="Warn above"
        value={value}
        onChange={(next) => {
          saved.push(next);
          setValue(next);
        }}
      />
    );
  };
  const mount = (first?: number, language = 'en') => {
    saved.length = 0;
    const store = createMockStore();
    store.setEnv({ locale: { language } });
    const shown = render(
      <HassProvider store={store}>
        <Field first={first} />
      </HassProvider>,
    );
    return { ...shown, input: screen.getByRole('textbox') as HTMLInputElement };
  };
  const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });

  it('keeps what was typed when it goes away in the middle of it', () => {
    const { input, unmount } = mount();
    type(input, '3');
    unmount();
    expect(saved).toEqual([3]);
  });

  it('throws it away on Escape, also what has counted on the way', () => {
    const { input } = mount(12);
    type(input, '3');
    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved).toEqual([]);
    expect(input.value).toBe('12');
    type(input, '3');
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved).toEqual([3]);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(saved).toEqual([3, 12]);
    expect(input.value).toBe('12');
  });

  it('writes and reads a number the way of the language', () => {
    const { input } = mount(1.125, 'de');
    expect(input.value).toBe('1,125');
    type(input, '1,126');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(saved).toEqual([1.126]);
  });
});
