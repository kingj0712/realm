// Locale plumbing shared by the formatters in this folder.
// Notes to self:
// - Every formatter takes the locale as a parameter and works without one.
//   With no locale (npm run dev, or an HA too old to send one) the browser's
//   own language and formats are used, which is what HA calls 'system'.
// - Tiles get the locale from useHassEnv() and pass it in. Nothing in this
//   folder reads global state, so every function here is plain to unit test.
import type { HassLocale } from '../types';

// Any subset of hass.locale. Tests pass just the field they care about.
export type FormatLocale = Partial<HassLocale>;

const checked = new Map<string, string | undefined>();

// The HA language as a tag Intl accepts, or undefined for "use the browser".
// HA language codes are BCP 47 already ('en', 'en-GB', 'pt-BR', 'zh-Hans').
// The check is here because Intl throws a RangeError on a malformed tag, and
// a bad profile value must not take a whole pane down.
export function intlLanguage(locale?: FormatLocale): string | undefined {
  const tag = locale?.language;
  if (!tag) return undefined;
  if (!checked.has(tag)) {
    let ok: string | undefined;
    try {
      ok = Intl.getCanonicalLocales(tag)[0];
    } catch {
      ok = undefined;
    }
    checked.set(tag, ok);
  }
  return checked.get(tag);
}

let browserLanguage: string | undefined;

// The language words should be written in: HA's when there is one, the
// browser's otherwise.
export function wordLanguage(locale?: FormatLocale): string {
  const fromHa = intlLanguage(locale);
  if (fromHa) return fromHa;
  browserLanguage ??= new Intl.DateTimeFormat().resolvedOptions().locale;
  return browserLanguage;
}

// The hand-written strings in this folder ("12 min ago", "Yesterday") are
// English. Other languages go through Intl or HA's own formatter instead.
export function isEnglish(locale?: FormatLocale): boolean {
  return /^en(-|$)/i.test(wordLanguage(locale));
}
