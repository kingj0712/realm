// Why Home Assistant did not do it, in words. Pure, except that the words of an
// integration have to be asked for.
//
// Notes to self: a refusal is not always a sentence. An integration can send the key of
// one, and the page has the text in the language of the user: the alarm panel answered a
// wrong code with "invalid_code", and that is what its pane said. A connection that is
// lost while the call is out is an object with the reason inside it, or the bare number 3.
import { sentenceCase } from '../format/stateText';
import type { HassLike } from '../types';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const field = (v: unknown, name: string): unknown =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[name] : undefined;

const CONNECTION_LOST = 3; // ERR_CONNECTION_LOST of home-assistant-js-websocket

export function refusalText(e: unknown): string {
  const inner = field(e, 'error');
  if (e === CONNECTION_LOST || field(inner ?? e, 'code') === CONNECTION_LOST) return 'Connection lost';
  const message = text(field(e, 'message')) || text(field(inner, 'message'));
  if (!message) return typeof e === 'string' ? e : 'Refused by Home Assistant';
  // Its word for "you typed it wrong", in front of what was wrong.
  const plain = message.replace(/^Validation error: (?=.)/, '');
  return /^[a-z0-9]+(_[a-z0-9]+)+$/.test(plain) ? sentenceCase(plain) : plain;
}

// The texts are a question to Home Assistant, and a pane that waits for the reason still
// says that the command is on its way.
const TOO_LONG_MS = 2000;

// The same refusal with the sentence in it that Home Assistant's own page would show.
export async function inWords(e: unknown, hass: HassLike): Promise<unknown> {
  const [domain, key] = [text(field(e, 'translation_domain')), text(field(e, 'translation_key'))];
  if (!domain || !key || !hass.loadBackendTranslation) return e;
  const late = new Promise<null>((done) => setTimeout(() => done(null), TOO_LONG_MS));
  const localize = await Promise.race([
    hass.loadBackendTranslation('exceptions', domain).catch(() => null),
    late,
  ]);
  const placeholders = field(e, 'translation_placeholders') as Record<string, string> | undefined;
  const message = text(localize?.(`component.${domain}.exceptions.${key}.message`, placeholders));
  return message ? { ...(e as object), message } : e;
}
