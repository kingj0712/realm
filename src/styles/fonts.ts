// The one web-font request Realm makes, built from tokens.css so the numeral
// face is named in exactly one place.
//
// Notes to self:
// - Families and weights follow docs/design/visual-language.md section 3.2.
//   Request only weights the tokens use, and no italics. font-synthesis is off
//   on :host, so a weight missing from this list shows up thin (or upright) in
//   review instead of being faked by the browser.
// - The mono face comes from the --font-mono-face token. Swapping the numeral
//   face is a one-line change in tokens.css; nothing here needs to move.
// - Google answers 400 for the WHOLE request if any family lacks a requested
//   weight, and then every face falls back to system fonts. A replacement mono
//   must ship real 400, 500 and 600 (Share Tech Mono has only 400, which is one
//   reason it was retired).
// - Wall tablet and TV on a LAN without internet still fall back to system
//   fonts. Self-hosting is an open owner decision (it changes the deploy shape).

// Matches the token in source form and after the build minifier has been at it
// (no space after the colon, either quote style).
const MONO_FACE_TOKEN = /--font-mono-face:\s*(['"])([^'"]+)\1/;

// Reads the numeral face out of the tokens stylesheet text. Null means the
// token was renamed or lost its quotes; the request then carries no mono and
// numerals fall back to the system mono, which is obvious in review.
// fonts.test.ts fails before that can ship.
export function monoFaceFromTokens(tokensCss: string): string | null {
  return MONO_FACE_TOKEN.exec(tokensCss)?.[2] ?? null;
}

// Google Fonts css2 wants spaces as plus signs in family names.
function family(name: string, weights: number[]): string {
  return `family=${name.trim().replace(/\s+/g, '+')}:wght@${weights.join(';')}`;
}

export function fontRequestUrl(tokensCss: string): string {
  const families = [
    family('Barlow Semi Condensed', [500, 600]), // --font-display: labels, tags, state words, units
    family('Barlow', [400, 500]), // --font-body: sentences
  ];
  const mono = monoFaceFromTokens(tokensCss);
  if (mono) families.push(family(mono, [400, 500, 600])); // --font-mono: live numerals, machine strings
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}
