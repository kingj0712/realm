// Turns a raw Home Assistant state enum into words a person would say.
// Notes to self: this is the quick fix only. It covers the two places where
// raw enums were reaching the screen (weather conditions and climate modes)
// plus a sentence-case fallback. The plan is for this to grow into
// stateText(entity) -> { text, status } with device_class tables (door Open
// or Closed, moisture Leak or Dry) and hass.formatEntityState for non-English
// installs. Keep new word tables in this file so that swap stays one edit.
//
// Strings are authored in natural case. Uppercase is a CSS decision
// (text-transform on the class that shows the text), never done here.

// Words follow Home Assistant's own frontend where it has them. clear-night is
// "Clear" because the moon icon already says it is night.
const WEATHER: Record<string, string> = {
  'clear-night': 'Clear',
  cloudy: 'Cloudy',
  exceptional: 'Exceptional',
  fog: 'Fog',
  hail: 'Hail',
  lightning: 'Lightning',
  'lightning-rainy': 'Lightning, rainy',
  partlycloudy: 'Partly cloudy',
  pouring: 'Pouring',
  rainy: 'Rainy',
  snowy: 'Snowy',
  'snowy-rainy': 'Snowy, rainy',
  sunny: 'Sunny',
  windy: 'Windy',
  'windy-variant': 'Windy, cloudy',
};

// Only the climate enums the fallback gets wrong need a row. Everything else
// (heat, cool, heating, idle, eco) sentence-cases correctly on its own.
const CLIMATE: Record<string, string> = {
  heat_cool: 'Heat/Cool',
  fan_only: 'Fan only',
};

const TABLES: Record<string, Record<string, string>> = {
  weather: WEATHER,
  climate: CLIMATE,
};

// 'not_home' to 'Not home', 'windy-variant' to 'Windy variant'.
// Used when no table knows the word, so an unknown enum still reads as text
// and not as a variable name. Only the first letter is touched: a preset the
// user named 'Movie Night' keeps its own capitals.
export function sentenceCase(raw: string): string {
  const words = raw.replace(/[_-]+/g, ' ').trim();
  if (!words) return '';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Notes to self: the tables are plain objects, so a bare TABLES[domain][state]
// also finds Object.prototype members. A preset called 'constructor' or
// 'toString' came back as a function, and the caller's .toUpperCase() threw.
// Object.hasOwn keeps both lookups to the rows written above.
export function stateText(domain: string, state: string): string {
  const table = Object.hasOwn(TABLES, domain) ? TABLES[domain] : undefined;
  return table && Object.hasOwn(table, state) ? table[state] : sentenceCase(state);
}
