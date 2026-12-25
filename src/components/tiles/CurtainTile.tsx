import type { FC, ReactNode } from 'react';
import type { Ask } from '../pane';
import { CoverPane } from './coverPane';

interface CurtainTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Ask before it opens. See CoverPane.
  ask?: Ask;
}

// Two panels on a rod. Their folds are drawn in each panel's own width, so they
// bunch up as the curtain opens.
export const CurtainTile: FC<CurtainTileProps> = (pane) => (
  <CoverPane
    {...pane}
    travel="apart"
    drawing={
      <>
        <span className="curtain curtain--left" />
        <span className="curtain curtain--right" />
        <span className="curtain-rod" />
      </>
    }
  />
);
