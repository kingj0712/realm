import type { FC } from 'react';
import type { Span } from './sizes';

const PAGE = { w: 26, h: 18 };
const IN = 2;

// A size as a small rectangle on the page: twelve columns wide, and three cells high.
export const SpanPicture: FC<{ span: Span }> = ({ span }) => (
  <svg
    className="span-picture"
    width={PAGE.w}
    height={PAGE.h}
    viewBox={`0 0 ${PAGE.w} ${PAGE.h}`}
    aria-hidden
  >
    <rect x="0.5" y="0.5" width={PAGE.w - 1} height={PAGE.h - 1} rx="1.5" className="span-picture__page" />
    <rect
      x={IN}
      y={IN}
      width={(Math.min(12, span.w) / 12) * (PAGE.w - 2 * IN)}
      height={(Math.min(12, span.h) / 12) * (PAGE.h - 2 * IN)}
      rx="0.5"
      className="span-picture__pane"
    />
  </svg>
);
