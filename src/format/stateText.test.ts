import { describe, expect, it } from 'vitest';
import { sentenceCase, stateText } from './stateText';

describe('stateText', () => {
  it('spells out weather conditions that are one raw word in HA', () => {
    expect(stateText('weather', 'partlycloudy')).toBe('Partly cloudy');
    expect(stateText('weather', 'clear-night')).toBe('Clear');
    expect(stateText('weather', 'lightning-rainy')).toBe('Lightning, rainy');
    expect(stateText('weather', 'sunny')).toBe('Sunny');
  });

  it('names the climate modes people read wrong as enums', () => {
    expect(stateText('climate', 'heat_cool')).toBe('Heat/Cool');
    expect(stateText('climate', 'fan_only')).toBe('Fan only');
  });

  it('falls back to sentence case for words no table knows', () => {
    expect(stateText('climate', 'heat')).toBe('Heat');
    expect(stateText('climate', 'heating')).toBe('Heating');
    expect(stateText('climate', 'eco')).toBe('Eco');
    expect(stateText('weather', 'some_new-condition')).toBe('Some new condition');
    expect(stateText('vacuum', 'returning')).toBe('Returning');
    expect(stateText('sensor', 'unavailable')).toBe('Unavailable');
  });

  it('leaves the capitals of a user-named preset alone', () => {
    expect(stateText('climate', 'Movie Night')).toBe('Movie Night');
  });

  it('always returns text, even for words that are Object.prototype members', () => {
    // A plain object lookup returned the inherited function for these.
    expect(stateText('weather', 'constructor')).toBe('Constructor');
    expect(stateText('climate', 'toString')).toBe('ToString');
    expect(stateText('climate', '__proto__')).toBe('Proto');
    // The domain is a lookup too.
    expect(stateText('constructor', 'keys')).toBe('Keys');
    expect(stateText('__proto__', 'valueOf')).toBe('ValueOf');
    for (const word of ['hasOwnProperty', 'valueOf', 'isPrototypeOf']) {
      expect(typeof stateText('weather', word)).toBe('string');
    }
  });
});

describe('sentenceCase', () => {
  it('swaps separators for spaces and capitalizes the first letter only', () => {
    expect(sentenceCase('not_home')).toBe('Not home');
    expect(sentenceCase('windy-variant')).toBe('Windy variant');
    expect(sentenceCase('__idle__')).toBe('Idle');
  });

  it('returns an empty string for an empty state', () => {
    expect(sentenceCase('')).toBe('');
    expect(sentenceCase('_')).toBe('');
  });
});
