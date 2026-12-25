// The weather of the demo: a week of days, and the same days hour by hour. Both come out
// of one list, so the window of the pane never has rain at three on a day that is dry in
// the pane behind it.
const HOUR_MS = 3_600_000;

interface DemoDay {
  condition: string;
  hi: number;
  lo: number;
  // Chance of rain or snow in percent.
  rain: number;
}

const day = (condition: string, hi: number, lo: number, rain: number): DemoDay => ({
  condition,
  hi,
  lo,
  rain,
});
// Today first.
const WEEK: readonly DemoDay[] = [
  day('partlycloudy', 58, 42, 35),
  day('cloudy', 58, 42, 20),
  day('rainy', 55, 41, 80),
  day('sunny', 64, 46, 0),
  day('sunny', 67, 49, 0),
  day('lightning-rainy', 61, 50, 60),
  day('cloudy', 53, 39, 15),
  day('snowy', 40, 29, 45),
];

// Noon of the day `ahead` days from the one `at` is in, on the clock of the browser.
const noon = (at: number, ahead: number) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + ahead, 12);
};

// The way Home Assistant sends a daily forecast.
export const demoDays = (at: number) =>
  WEEK.map(({ condition, hi, lo, rain }, ahead) => ({
    datetime: noon(at, ahead).toISOString(),
    condition,
    temperature: hi,
    templow: lo,
    precipitation_probability: rain,
  }));

// Coldest at five in the morning and warmest at three in the afternoon, a cosine up and
// a longer one down.
const COLDEST = 5;
const WARMEST = 15;
function curve(from: number, to: number, share: number): number {
  return from + ((to - from) * (1 - Math.cos(Math.PI * share))) / 2;
}
function usual(hour: number, ahead: number): number {
  const today = WEEK[ahead];
  const before = WEEK[Math.max(0, ahead - 1)];
  const after = WEEK[Math.min(WEEK.length - 1, ahead + 1)];
  const night = 24 - WARMEST + COLDEST;
  if (hour < COLDEST) return curve(before.hi, today.lo, (hour + 24 - WARMEST) / night);
  if (hour < WARMEST) return curve(today.lo, today.hi, (hour - COLDEST) / (WARMEST - COLDEST));
  return curve(today.hi, after.lo, (hour - WARMEST) / night);
}

// Two days of hours, from the one `at` is in. The demo has 54 degrees whatever the clock
// says, so the line begins there and is on its usual course a few hours later: it never
// goes over the high the pane has for the day.
export function demoHours(at: number, temperature: number) {
  const first = new Date(at);
  first.setMinutes(0, 0, 0);
  const midnight = noon(at, 0).setHours(0);
  const off = temperature - usual(first.getHours(), 0);
  return Array.from({ length: 48 }, (_, i) => {
    const time = new Date(first.getTime() + i * HOUR_MS);
    const hour = time.getHours();
    const ahead = Math.round((new Date(time).setHours(0, 0, 0, 0) - midnight) / (24 * HOUR_MS));
    const { condition, rain } = WEEK[ahead];
    // The likeliest hour is six in the evening. Around six in the morning it is a tenth.
    const share = 0.1 + 0.9 * ((1 + Math.cos((Math.PI * (hour - 18)) / 12)) / 2) ** 2;
    return {
      datetime: time.toISOString(),
      condition,
      temperature: Math.round(usual(hour, ahead) + off * Math.exp(-i / 1.5)),
      precipitation_probability: Math.round(rain * share),
    };
  });
}
