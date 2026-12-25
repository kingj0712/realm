import { useId, type FC, type ReactNode } from 'react';

// The sky, drawn. One line weight, and at most one color per picture: the sun
// and lightning in the sun's amber, falling water in sky, everything else in the
// ink of the text around it (visual-language.md 6.4).
//
// Notes to self: these were mdi icons, and a sun behind a cloud came out as one
// flat blue blob. Drawn on a 32px square. The strokes do not scale, so a 20px
// glyph in a forecast row and a 40px one beside the hero look like one set.
const CLOUD = 'M9.5 23.5H23a4.9 4.9 0 0 0 .8-9.73A8 8 0 0 0 8.6 12.8A5.4 5.4 0 0 0 9.5 23.5Z';

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const Sun: FC<{ x: number; y: number; r: number; rays?: readonly number[] }> = ({ x, y, r, rays = RAYS }) => (
  <g className="sky-glyph__sun" transform={`translate(${x} ${y})`}>
    <circle r={r} />
    {rays.map((deg) => (
      <line key={deg} x1={r + 2.8} x2={r + 5.6} transform={`rotate(${deg})`} />
    ))}
  </g>
);
const Moon: FC<{ x: number; y: number; r: number }> = ({ x, y, r }) => (
  <path
    transform={`translate(${x} ${y}) scale(${r / 10})`}
    d="M3.4-9.4A10 10 0 1 0 9.4 3.4A8 8 0 0 1 3.4-9.4Z"
  />
);
const Drops: FC<{ long?: boolean }> = ({ long }) => (
  <g className="sky-glyph__water">
    {[10.5, 16, 21.5].map((x) => (
      <line key={x} x1={x + 0.6} y1={24} x2={x - (long ? 1.6 : 0.8)} y2={long ? 30.5 : 28} />
    ))}
  </g>
);
const Flakes: FC<{ at: ReadonlyArray<readonly [number, number]> }> = ({ at }) => (
  <g>
    {at.map(([x, y]) => (
      <line key={x} x1={x} x2={x + 0.01} y1={y} y2={y} className="sky-glyph__dot" />
    ))}
  </g>
);

interface WeatherGlyphProps {
  // A Home Assistant weather condition.
  condition: string;
  size: number;
  // The sun is down: a partly cloudy sky has a moon in it.
  night?: boolean;
}

export const WeatherGlyph: FC<WeatherGlyphProps> = ({ condition, size, night = false }) => {
  // useId puts characters in its ids that url(#...) does not take.
  const mask = `sky${useId().replace(/[^\w-]/g, '')}`;
  // With something falling out of it the cloud moves up.
  const cloud = (y = 0) => <path d={CLOUD} transform={`translate(0 ${y})`} />;
  // The part of the sun or the moon that the cloud leaves free, with a little
  // air between the two.
  const behindCloud = (body: ReactNode) => (
    <>
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
        <rect width="32" height="32" fill="#fff" />
        <path d={CLOUD} transform="translate(-2 4.5)" fill="#000" stroke="#000" strokeWidth="4" />
      </mask>
      <g mask={`url(#${mask})`}>{body}</g>
      <path d={CLOUD} transform="translate(-2 4.5)" />
    </>
  );

  const draw = (): ReactNode => {
    switch (condition) {
      case 'sunny':
      case 'clear':
        return <Sun x={16} y={16} r={6} />;
      // A clear night is a moon, not a sun.
      case 'clear-night':
        return <Moon x={16} y={16} r={10.5} />;
      case 'partlycloudy':
        return behindCloud(
          night ? <Moon x={21} y={10} r={7.5} /> : <Sun x={21} y={11} r={5} rays={[225, 270, 315, 0, 45]} />,
        );
      case 'fog':
        return (
          <>
            {cloud(-4)}
            <line x1="7" x2="25" y1="24" y2="24" />
            <line x1="10" x2="22" y1="28.5" y2="28.5" />
          </>
        );
      case 'rainy':
        return (
          <>
            {cloud(-4)}
            <Drops />
          </>
        );
      case 'pouring':
        return (
          <>
            {cloud(-4)}
            <Drops long />
          </>
        );
      case 'snowy':
      case 'hail':
        return (
          <>
            {cloud(-4)}
            <Flakes
              at={[
                [10, 24.5],
                [16, 27.5],
                [22, 24.5],
              ]}
            />
          </>
        );
      case 'snowy-rainy':
        return (
          <>
            {cloud(-4)}
            <g className="sky-glyph__water">
              <line x1="11" y1="24" x2="9.6" y2="28" />
              <line x1="22" y1="24" x2="20.6" y2="28" />
            </g>
            <Flakes at={[[16, 27]]} />
          </>
        );
      case 'lightning':
      case 'lightning-rainy':
        return (
          <>
            {cloud(-4)}
            <path className="sky-glyph__bolt" d="M17.5 19.5L13.5 25H18L14.5 30.5" />
            {condition === 'lightning-rainy' && (
              <g className="sky-glyph__water">
                <line x1="9.5" y1="24" x2="8.4" y2="28" />
                <line x1="23.5" y1="24" x2="22.4" y2="28" />
              </g>
            )}
          </>
        );
      case 'windy':
      case 'windy-variant':
        return (
          <>
            <path d="M4 12H18.5A3.5 3.5 0 1 0 15 8.5" />
            <path d="M4 17H25A3.5 3.5 0 1 1 21.5 20.5" />
            <path d="M4 22H14.5A3 3 0 1 1 11.5 25" />
          </>
        );
      // HA's catch-all for severe or unusual weather. A plain cloud undersells it.
      case 'exceptional':
        return (
          <>
            <circle cx="16" cy="16" r="11" />
            <line x1="16" x2="16" y1="10" y2="17.5" />
            <line x1="16" x2="16.01" y1="21.5" y2="21.5" className="sky-glyph__dot" />
          </>
        );
      default:
        return cloud();
    }
  };

  return (
    <svg className="sky-glyph" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      {draw()}
    </svg>
  );
};
