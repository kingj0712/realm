import type { FC } from 'react';
import { isTightUnit } from '../../format/value';

// The unit behind a number that is its own element: smaller, one tone down, in the
// case Home Assistant reports. A percent and a bare degree touch the number,
// everything else stands off by --unit-gap (tokens.css).
// Only the hero does more (Hero.tsx): there, degrees hang from the cap line.
export const Unit: FC<{ children?: string }> = ({ children }) =>
  children ? <span className={isTightUnit(children) ? 'unit unit--tight' : 'unit'}>{children}</span> : null;
