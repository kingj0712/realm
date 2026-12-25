import { describe, expect, it } from 'vitest';
import {
  bodyOver,
  daysThatFit,
  fitForms,
  fitNumeral,
  fitVocabulary,
  fitWords,
  fitsBeside,
  footPx,
  footRows,
  heroRoom,
  listsFigures,
  microFits,
  nameFits,
  numeralWidth,
  plotHeight,
  roomUnderLead,
  segmentsFit,
  stripIsLabeled,
  TREND_MIN,
  WELL_MIN,
  wordWidth,
} from './fit';

const PLAIN = { graphic: false, micro: false, split: false };

describe('fitNumeral', () => {
  it('takes the step of the height class when it fits', () => {
    expect(fitNumeral(4, '\u00b0F', 312, 'short')).toBe('short');
    expect(fitNumeral(4, '\u00b0F', 312, 'regular')).toBe('regular');
    expect(fitNumeral(4, '\u00b0F', 312, 'tall')).toBe('tall');
  });

  it('drops whole steps, one at a time, as the room shrinks', () => {
    const seen: string[] = [];
    for (let room = 320; room >= 40; room -= 1) {
      const rung = fitNumeral(6, 'hPa', room, 'tall');
      if (seen[seen.length - 1] !== rung) seen.push(rung);
    }
    expect(seen).toEqual(['tall', 'regular', 'short', 'min']);
  });

  it('never goes above its own class', () => {
    expect(fitNumeral(1, '', 2000, 'short')).toBe('short');
  });

  it('settles on the smallest step when nothing fits', () => {
    expect(fitNumeral(30, 'kWh', 100, 'regular')).toBe('min');
  });

  it('keeps five characters and a unit whole in a phone half pane', () => {
    // Spec 3.7: 175px pane, 151 inside.
    expect(fitNumeral(5, 'psi', 151, 'short')).toBe('short');
  });

  it('counts the unit, and no gap in front of a percent', () => {
    expect(numeralWidth(2, '%', 'short', 'short')).toBeLessThan(numeralWidth(2, 'A', 'short', 'short'));
    expect(numeralWidth(2, 'Mbps', 'short', 'short')).toBeGreaterThan(numeralWidth(2, '', 'short', 'short'));
  });
});

describe('fitWords', () => {
  it('starts one step under the numeral of its class', () => {
    expect(fitWords(['Closed'], 312, 'tall')).toBe('tall');
    // The tall word is 44px where the tall numeral is 56.
    expect(wordWidth('Closed', 'tall') / wordWidth('Closed', 'regular')).toBeCloseTo(44 / 32);
  });

  it('matches the words that were measured, and never comes out narrower', () => {
    // Barlow Semi Condensed 600 caps at 0.06em, spec 3.4.
    const measured: Array<[string, number]> = [
      ['CLOSED', 112],
      ['STANDBY', 131],
      ['UNAVAILABLE', 198],
      ['LEAK DETECTED', 233],
      ['SMOKE DETECTED', 255],
    ];
    for (const [word, px] of measured) {
      expect(wordWidth(word, 'regular'), word).toBeGreaterThanOrEqual(px);
      expect(wordWidth(word, 'regular'), word).toBeLessThan(px * 1.06);
    }
  });

  it('drops two steps at most, unless the third one saves the word', () => {
    // Half a phone, less the insets and the lamp.
    expect(fitWords(['Unlocked', 'Locked'], 107, 'tall')).toBe('min');
    expect(fitWords(['Up to date'], 107, 'tall')).toBe('min');
    expect(fitWords(['A very long state word'], 60, 'tall')).toBe('short');
    expect(fitWords(['A very long state word'], 60, 'regular')).toBe('min');
  });

  it('sizes a set by its widest word', () => {
    expect(fitWords(['On'], 100, 'regular')).toBe('regular');
    expect(fitWords(['On', 'Disconnected'], 200, 'regular')).toBe('short');
  });
});

describe('fitVocabulary', () => {
  const LONG = ['Clear', 'Leak detected'];
  const SHORT = ['Clear', 'Leak'];

  it('uses the long words while they cost nothing', () => {
    expect(fitVocabulary(LONG, SHORT, 268, 'regular')).toEqual({ rung: 'regular', form: 'long' });
  });

  it('prefers the short words at full size to the long ones a step down', () => {
    // A 242px pane, less its insets and the window in front of the word.
    expect(fitVocabulary(LONG, SHORT, 174, 'regular')).toEqual({ rung: 'regular', form: 'short' });
    expect(fitVocabulary(LONG, SHORT, 178, 'short')).toEqual({ rung: 'short', form: 'short' });
    expect(fitVocabulary(LONG, SHORT, 268, 'tall')).toEqual({ rung: 'tall', form: 'short' });
  });

  it('has nothing to switch to without a second vocabulary', () => {
    expect(fitVocabulary(LONG, [], 174, 'regular')).toEqual({ rung: 'min', form: 'long' });
  });
});

describe('fitForms', () => {
  const FORMS = ['1,234,567.9', '1,234,568', '1.23M'];

  it('writes a number shorter before it cuts it', () => {
    expect(fitForms(FORMS, 'kWh', 312, 'regular').form).toBe(0);
    expect(fitForms(FORMS, 'kWh', 151, 'short')).toEqual({ form: 1, rung: 'min' });
    expect(fitForms(FORMS, 'kWh', 110, 'short')).toEqual({ form: 2, rung: 'min' });
  });

  it('gives the shorter form the size it has room for', () => {
    expect(fitForms(['12,345,678.9', '12.3M'], '', 125, 'regular')).toEqual({ form: 1, rung: 'short' });
  });
});

// Rows of 20px with 8px between them: 5 is 132px, 6 is 160, 7 is 188, 8 is 216.
describe('room by height', () => {
  const M = (h: number) => ({ w: 336, h });

  it('gives the block under a regular hero what the spec draws', () => {
    expect(roomUnderLead(M(216))).toBe(88);
    expect(roomUnderLead(M(328))).toBe(188);
  });

  it('has room for a bare line at six rows and for a well from seven', () => {
    expect(roomUnderLead(M(160))).toBeGreaterThanOrEqual(TREND_MIN);
    expect(roomUnderLead(M(160))).toBeLessThan(WELL_MIN);
    expect(roomUnderLead(M(188))).toBeGreaterThanOrEqual(WELL_MIN);
  });

  it('numbers the range strip only when the trend under it keeps its height', () => {
    expect(stripIsLabeled(M(104))).toBe(false);
    expect(stripIsLabeled(M(188))).toBe(false);
    expect(stripIsLabeled(M(216))).toBe(true);
    for (let h = 182; h <= 272; h += 1) {
      const slot = roomUnderLead(M(h)) - (stripIsLabeled(M(h)) ? 16 : 0);
      expect(slot, `${h}px`).toBeGreaterThanOrEqual(WELL_MIN);
    }
  });

  it('never takes a plot for taller than it is', () => {
    expect(plotHeight(M(216))).toBe(46);
    expect(plotHeight({ w: 680, h: 216 })).toBe(142);
    expect(plotHeight({ w: 680, h: 104 })).toBe(48);
  });

  it('lists the figures beside a chart where at least three of them fit', () => {
    expect(listsFigures(M(216))).toBe(false);
    expect(listsFigures(M(328))).toBe(true);
    expect(listsFigures({ w: 680, h: 216 })).toBe(true);
    expect(listsFigures({ w: 680, h: 160 })).toBe(false);
    expect(listsFigures({ w: 680, h: 104 })).toBe(false);
    expect(listsFigures({ w: 1368, h: 104 })).toBe(true);
  });

  it('drops days before it squeezes their rows', () => {
    expect(daysThatFit(M(328), 7)).toBe(7);
    expect(daysThatFit(M(300), 7)).toBe(5);
    expect(daysThatFit({ w: 680, h: 104 }, 3)).toBe(3);
  });
});

describe('heroRoom', () => {
  it('is the pane less its insets when nothing sits beside the hero', () => {
    expect(heroRoom({ w: 336, h: 216 }, PLAIN)).toBe(312);
    expect(heroRoom({ w: 175, h: 104 }, PLAIN)).toBe(151);
  });

  it('gives up the trend column in a short pane', () => {
    expect(heroRoom({ w: 336, h: 104 }, { ...PLAIN, micro: true })).toBe(164);
  });

  it('has one cell of an XL pane with its picture beside it, and all of it without', () => {
    expect(heroRoom({ w: 680, h: 328 }, { ...PLAIN, split: true })).toBe(656);
    expect(heroRoom({ w: 680, h: 328 }, { ...PLAIN, split: true, half: true })).toBe(312);
  });

  it('gives up the graphic column, by size', () => {
    const tank = { ...PLAIN, graphic: true };
    expect(heroRoom({ w: 336, h: 216 }, tank)).toBe(200);
    expect(heroRoom({ w: 336, h: 328 }, tank)).toBe(184);
    expect(heroRoom({ w: 175, h: 216 }, tank)).toBe(87);
  });

  it('keeps at least 200px beside a chart', () => {
    expect(heroRoom({ w: 492, h: 104 }, { ...PLAIN, split: true })).toBeGreaterThanOrEqual(200);
  });

  it('has no more in a strip of 12 columns than the 300px of pane.css', () => {
    expect(heroRoom({ w: 1152, h: 104 }, { ...PLAIN, split: true })).toBe(300);
    expect(heroRoom({ w: 1376, h: 216 }, { ...PLAIN, split: true })).toBe(300);
    expect(heroRoom({ w: 1152, h: 104 }, PLAIN)).toBe(1128);
  });
});

describe('microFits', () => {
  const hero = numeralWidth(4, '\u00b0F', 'short', 'short');

  it('shows the trend from 264px, in short panes only', () => {
    expect(microFits({ w: 336, h: 104 }, hero)).toBe(true);
    expect(microFits({ w: 263, h: 104 }, 60)).toBe(false);
    expect(microFits({ w: 336, h: 216 }, hero)).toBe(false);
    expect(microFits({ w: 680, h: 104 }, hero)).toBe(false);
  });

  it('gives way to a hero that needs the width, and to the line under it', () => {
    expect(microFits({ w: 336, h: 104 }, 200)).toBe(false);
    const line = 'H 60.9 L 48.9 in 24 h';
    expect(microFits({ w: 336, h: 104 }, hero, line)).toBe(true);
    expect(microFits({ w: 268, h: 104 }, hero, line)).toBe(false);
  });
});

describe('room for controls', () => {
  const box = (h: number, w = 336) => ({ w, h });

  it('takes one row from a regular pane and up to two from a tall one', () => {
    expect([104, 216, 328].map((h) => footRows(box(h)))).toEqual([1, 1, 2]);
    expect(footPx(box(216), 1, 32)).toBe(48);
    expect(footPx(box(328), 2, 32)).toBe(88);
    // Touch rows are 48px with their air inside.
    expect(footPx(box(328), 2, 48)).toBe(112);
    // Beside the hero, not under it.
    expect(footPx(box(104), 1, 32)).toBe(0);
  });

  it('takes as many rows as a pane of controls wants, if they stand clear of the hero', () => {
    expect([104, 188, 216, 328].map((h) => footRows(box(h), 3))).toEqual([1, 1, 2, 3]);
    // With a finger there is one at regular height.
    expect(footRows(box(216), 3, 48)).toBe(1);
    expect(footRows(box(328), 3, 48)).toBe(3);
  });

  it('knows what stands beside the hero over the controls', () => {
    expect(bodyOver(box(216), 0, 32)).toBe(168);
    expect(bodyOver(box(216), 1, 32)).toBe(120);
    expect(bodyOver(box(216), 2, 32)).toBe(80);
    // It asked for three and got two.
    expect(bodyOver(box(216), 3, 32)).toBe(80);
  });

  it('drops the name in a button before it cuts the value', () => {
    expect(nameFits('Mode', 'Heat/Cool', 152)).toBe(true);
    expect(nameFits('Suction', 'Auto', 151)).toBe(true);
    expect(nameFits('Suction', 'Performance', 151)).toBe(false);
  });

  it('leaves the spec its 40px for a chart over a row of buttons, and 24 on a touch screen', () => {
    expect(roomUnderLead(box(216), footPx(box(216), 1, 32))).toBe(40);
    expect(roomUnderLead(box(216), footPx(box(216), 1, 48))).toBe(24);
  });

  it('puts a button beside a word only where both fit whole', () => {
    expect(fitsBeside(box(104), 130, 64)).toBe(true);
    expect(fitsBeside(box(104, 175), 130, 64)).toBe(false);
    expect(fitsBeside(box(104, 242), 130, 64, 'A line that is a good deal longer than that')).toBe(false);
    // 104px, as measured in the browser. The percent sign counts, or it is cut.
    expect(fitsBeside(box(104, 276), 60, 132, 'Since 1:21 AM')).toBe(true);
    expect(fitsBeside(box(104, 276), 60, 132, 'Since 1:21 AM, at 86%')).toBe(false);
  });
});

describe('segmentsFit', () => {
  it('needs 56px for each option, and room for the longest word', () => {
    expect(segmentsFit(['Off', 'Low', 'High'], 168)).toBe(true);
    expect(segmentsFit(['Off', 'Low', 'High'], 167)).toBe(false);
    expect(segmentsFit(['Auto', 'Circulate'], 170)).toBe(true);
    expect(segmentsFit(['Auto', 'Circulate'], 120)).toBe(false);
  });

  it('never puts more than four side by side', () => {
    expect(segmentsFit(['A', 'B', 'C', 'D', 'E'], 2000)).toBe(false);
  });
});
