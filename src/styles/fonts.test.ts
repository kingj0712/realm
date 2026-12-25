import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontRequestUrl, monoFaceFromTokens } from './fonts';

// Read the real stylesheet from disk: Vitest replaces CSS imports with an empty
// string unless CSS processing is switched on, and this test is about the file.
// Nothing here names the current face, so swapping --font-mono-face stays a
// one-line change.
const tokensCss = readFileSync('src/styles/tokens.css', 'utf8');
const BARLOW = 'family=Barlow+Semi+Condensed:wght@500;600&family=Barlow:wght@400;500';

describe('font request', () => {
  it('finds the mono face token in tokens.css', () => {
    // If this fails, --font-mono-face was renamed or lost its quotes and the
    // panel would load no mono web font at all.
    const face = monoFaceFromTokens(tokensCss);
    expect(face).toBeTruthy();
    expect(face).toBe(face?.trim());
  });

  it('names the mono face once and builds --font-mono from it', () => {
    const face = monoFaceFromTokens(tokensCss) ?? '';
    const quoted = tokensCss.split(`'${face}'`).length - 1;
    expect(quoted).toBe(1);
    expect(tokensCss).toMatch(/--font-mono:\s*var\(--font-mono-face\)/);
    expect(tokensCss).toMatch(/--font-hero:\s*var\(--font-mono\)/);
  });

  it('requests the families and weights of visual-language.md 3.2', () => {
    const face = (monoFaceFromTokens(tokensCss) ?? '').replace(/\s+/g, '+');
    expect(fontRequestUrl(tokensCss)).toBe(
      `https://fonts.googleapis.com/css2?${BARLOW}&family=${face}:wght@400;500;600&display=swap`,
    );
  });

  it('follows a face swap in the token, in source or minified form', () => {
    expect(monoFaceFromTokens(":host { --font-mono-face: 'JetBrains Mono'; }")).toBe('JetBrains Mono');
    expect(monoFaceFromTokens(':host{--font-mono-face:"JetBrains Mono"}')).toBe('JetBrains Mono');
    expect(fontRequestUrl(":host{--font-mono-face:'JetBrains Mono'}")).toBe(
      `https://fonts.googleapis.com/css2?${BARLOW}&family=JetBrains+Mono:wght@400;500;600&display=swap`,
    );
  });

  it('requests no mono when the token is missing, so it cannot fail silently', () => {
    expect(monoFaceFromTokens(':host { color: red; }')).toBeNull();
    expect(fontRequestUrl(':host { color: red; }')).toBe(
      `https://fonts.googleapis.com/css2?${BARLOW}&display=swap`,
    );
  });
});
