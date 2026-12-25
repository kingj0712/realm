import type { FC } from 'react';
import { TileErrorBoundary } from '../../components/TileErrorBoundary';
import { Pane } from '../../layout/PaneContext';
import { lookOfType, sizesOf, type Props } from '../looks';
import { DrawnPane } from '../DrawnPane';
import { SIZE, type SizeClass } from '../types';

// px at the full width of the page: a cell of 3 columns by 4 rows, and the gutter.
const boxOf = (size: SizeClass) => ({
  width: (SIZE[size].w / 3) * 344 - 8,
  height: SIZE[size].h * 28 - 8,
});

interface LookPictureProps {
  type: string;
  props: Props;
  // How wide a medium pane is drawn.
  width: number;
  // False while there is something more pressing. Its frame has its size already.
  isDrawn?: boolean;
}

// A pane as a picture of itself: the real one, live, only smaller. Medium where the look
// has that size, because then all of them fill the same frame.
export const LookPicture: FC<LookPictureProps> = ({ type, props, width, isDrawn = true }) => {
  const look = lookOfType(type);
  const sizes = look ? sizesOf(look, props) : [];
  const size: SizeClass = sizes.includes('M') ? 'M' : (sizes[0] ?? 'M');
  const frame = boxOf('M');
  // A title goes across the whole page, and as small as that it is a hair on a black
  // ground. So of that one the beginning, as large as it is.
  const isTitle = size === 'HEADER';
  const box = isTitle ? { width, height: boxOf(size).height } : boxOf(size);
  const scale = isTitle ? 1 : width / Math.max(box.width, frame.width);
  return (
    <span
      className="look-picture"
      style={{ width, height: frame.height * (width / frame.width) }}
      aria-hidden
    >
      <span
        className="look-picture__pane"
        style={{ width: box.width, height: box.height, transform: `scale(${scale})` }}
      >
        {isDrawn && (
          <TileErrorBoundary tileType={type} settings={props}>
            <Pane initial={{ w: box.width, h: box.height }} height={box.height} inert>
              <DrawnPane type={type} props={props} />
            </Pane>
          </TileErrorBoundary>
        )}
      </span>
    </span>
  );
};
