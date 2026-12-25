import { describe, expect, it } from 'vitest';
import type { ForecastHour } from '../../hass/live/forecast';
import { demoDays, demoHours } from '../../hass/demoForecast';
import { hourAt, hourlyPlot, rainWord } from './hourly';

const HOUR = 3_600_000;
const START = new Date(2026, 11, 24, 20).getTime();
const NOW = START + 0.5 * HOUR;
const F = '\u00b0F';

const hours = (temps: number[], rain: Array<number | null> = [], ms = HOUR): ForecastHour[] =>
  temps.map((temp, i) => ({ t: START + i * ms, ms, condition: 'sunny', temp, rain: rain[i] ?? null }));
const day = (temp: (i: number) => number) => hours(Array.from({ length: 25 }, (_, i) => temp(i)));

describe('hourlyPlot', () => {
  it('ends where the 24 hours do, or where the forecast does', () => {
    expect(
      hourlyPlot(
        day(() => 50),
        F,
        NOW,
      ).end,
    ).toBe(START + 24 * HOUR);
    // Seven numbers are seven hours, and the last one is held to the end of its hour.
    const short = hourlyPlot(hours([50, 51, 52, 53, 54, 55, 56]), F, NOW);
    expect(short.end).toBe(START + 7 * HOUR);
    expect(short.line.split('L')).toHaveLength(8);
  });

  it('has the highest over the lowest, with a row for the number of each', () => {
    const { hi, lo } = hourlyPlot(
      day((i) => 50 + (i < 13 ? i : 24 - i)),
      F,
      NOW,
    );
    expect([hi.value, lo?.value]).toEqual([62, 50]);
    expect(hi.x).toBe(50);
    expect(hi.y).toBeGreaterThan(13);
    expect(lo!.y).toBeLessThan(87);
  });

  it('says one number for a day that is as warm all day', () => {
    const { hi, lo } = hourlyPlot(
      day((i) => 50 + (i % 2) * 0.2),
      F,
      NOW,
    );
    expect(lo).toBeNull();
    expect(Math.round(hi.value)).toBe(50);
  });

  it('puts now between two hours, and nowhere when they begin later', () => {
    const plot = hourlyPlot(hours([50, 60, 60, 60]), F, NOW);
    expect(plot.now?.x).toBeCloseTo(12.5);
    expect(plot.now!.y).toBeGreaterThan(plot.hi.y);
    expect(hourlyPlot(hours([50, 60, 60, 60]), F, START - 3 * HOUR).now).toBeNull();
  });

  it('draws no rain that is not expected', () => {
    expect(hourlyPlot(hours([50, 50, 50], [0, 9, 4]), F, NOW)).toMatchObject({ bars: [], peak: null });
    const wet = hourlyPlot(hours([50, 50, 50, 50], [0, 60, 60, 20]), F, NOW);
    expect(wet.bars.map((b) => [b.x, b.w, b.chance])).toEqual([
      [25, 25, 60],
      [50, 25, 60],
      [75, 25, 20],
    ]);
    // The first one of a tie: that is when it begins.
    expect(wet.peak?.x).toBe(25);
  });

  it('gives an entry every three hours three hours of bar', () => {
    const plot = hourlyPlot(hours([50, 50, 50, 50], [10, 20, 30, 40], 3 * HOUR), F, NOW);
    expect(plot.end - plot.start).toBe(12 * HOUR);
    expect(plot.bars[1]).toMatchObject({ x: 25, w: 25 });
  });

  it('finds the hour under the pointer', () => {
    const list = hours([50, 51, 52, 53]);
    const plot = hourlyPlot(list, F, NOW);
    expect([-1, 0, 0.3, 0.99, 2].map((share) => hourAt(list, plot, share).temp)).toEqual([
      50, 50, 51, 53, 53,
    ]);
  });
});

describe('rainWord', () => {
  it('knows snow by the thermometer, in both units, and looks at the wet hours only', () => {
    const wet = (temps: number[], unit: string) => rainWord(hours(temps, [50, 50, 0]), unit);
    expect(wet([40, 41, 10], F)).toBe('Chance of rain');
    expect(wet([20, 32, 50], F)).toBe('Chance of snow');
    expect(wet([20, 41, 50], F)).toBe('Chance of rain or snow');
    expect(wet([3, 4, -9], '\u00b0C')).toBe('Chance of rain');
    expect(wet([-23, -25, 5], '\u00b0C')).toBe('Chance of snow');
  });
});

describe('the hours of the demo', () => {
  it('begin at the temperature the pane has, and keep to the high and the low of the day', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const at = new Date(2026, 11, 24, hour, 40).getTime();
      const list = demoHours(at, 54);
      expect(list).toHaveLength(48);
      expect(list[0]).toMatchObject({
        temperature: 54,
        datetime: new Date(2026, 11, 24, hour).toISOString(),
      });
      const [today, tomorrow] = demoDays(at);
      const temps = list.slice(0, 24).map((h) => h.temperature);
      expect(Math.max(...temps)).toBeLessThanOrEqual(Math.max(today.temperature, tomorrow.temperature));
      expect(Math.min(...temps)).toBeGreaterThanOrEqual(Math.min(today.templow, tomorrow.templow));
    }
  });
});
