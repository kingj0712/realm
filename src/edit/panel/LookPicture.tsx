import type { FC } from 'react';
import { TileErrorBoundary } from '../../components/TileErrorBoundary';
import { Pane } from '../../layout/PaneContext';
import { lookOfType, sizesOf, type Props } from '../looks';
import { TILE_BY_TYPE } from '../tileRegistry';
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
}

// A pane as a picture of itself: the real one, live, only smaller. Medium where the look
// has that size, because then all of them fill the same frame.
export const LookPicture: FC<LookPictureProps> = ({ type, props, width }) => {
  const look = lookOfType(type);
  const sizes = look ? sizesOf(look, props) : [];
  const size: SizeClass = sizes.includes('M') ? 'M' : (sizes[0] ?? 'M');
  const box = boxOf(size);
  const frame = boxOf('M');
  const scale = width / Math.max(box.width, frame.width);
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
        <TileErrorBoundary tileType={type} isEditing={false} settings={props}>
          <Pane initial={{ w: box.width, h: box.height }} height={box.height} inert>
            {TILE_BY_TYPE[type]?.render(props)}
          </Pane>
        </TileErrorBoundary>
      </span>
    </span>
  );
};
