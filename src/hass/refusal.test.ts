import { describe, expect, it, vi } from 'vitest';
import { inWords, refusalText } from './refusal';

// The objects are what the websocket of a real Home Assistant gives back.
describe('refusalText', () => {
  it('says what was wrong, and not in which class of errors it is', () => {
    expect(refusalText({ code: 'service_validation_error', message: 'Validation error: Wrong code' })).toBe(
      'Wrong code',
    );
    expect(refusalText({ code: 'home_assistant_error', message: 'The plug is out of reach' })).toBe(
      'The plug is out of reach',
    );
  });

  it('makes words of a key', () => {
    expect(refusalText({ message: 'invalid_code' })).toBe('Invalid code');
    // One word can be somebody's sentence.
    expect(refusalText({ message: 'busy' })).toBe('busy');
  });

  it('knows a lost connection in each of its forms', () => {
    const lost = { type: 'result', success: false, error: { code: 3, message: 'Connection lost' } };
    for (const e of [3, lost, { code: 3 }]) expect(refusalText(e)).toBe('Connection lost');
  });

  it('never prints an object', () => {
    for (const e of [undefined, null, {}, { message: 4 }, { error: {} }]) {
      expect(refusalText(e)).toBe('Refused by Home Assistant');
    }
    expect(refusalText(new Error('Broken'))).toBe('Broken');
  });
});

describe('inWords', () => {
  const refused = {
    code: 'service_validation_error',
    message: 'invalid_code',
    translation_domain: 'alarm_control_panel',
    translation_key: 'invalid_code',
    translation_placeholders: { entity: 'Security' },
  };
  const key = 'component.alarm_control_panel.exceptions.invalid_code.message';

  it('has the sentence of the integration, in the language of the user', async () => {
    const localize = vi.fn(() => 'Ungültiger Code');
    const load = vi.fn(async () => localize);
    expect(refusalText(await inWords(refused, { loadBackendTranslation: load }))).toBe('Ungültiger Code');
    expect(load).toHaveBeenCalledWith('exceptions', 'alarm_control_panel');
    expect(localize).toHaveBeenCalledWith(key, { entity: 'Security' });
  });

  it('stays with what it has when there is no such text, or it cannot be asked for', async () => {
    const without = [
      {},
      { loadBackendTranslation: async () => () => '' },
      { loadBackendTranslation: () => Promise.reject(new Error('gone')) },
    ];
    for (const hass of without) expect(refusalText(await inWords(refused, hass))).toBe('Invalid code');
    const plain = { message: 'No' };
    expect(await inWords(plain, { loadBackendTranslation: async () => () => 'Yes' })).toBe(plain);
  });

  it('does not wait for ever', async () => {
    vi.useFakeTimers();
    const answer = inWords(refused, { loadBackendTranslation: () => new Promise(() => {}) });
    await vi.advanceTimersByTimeAsync(2000);
    expect(await answer).toBe(refused);
    vi.useRealTimers();
  });
});
