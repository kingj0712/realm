import type { FC, ReactNode } from 'react';

interface NamedProps {
  name: string;
  // At the right end of the name's line: the switch of the thing the slider sets.
  aside?: ReactNode;
  children?: ReactNode;
}

// A control with its name over it, for the details, where a slider stands among
// others and has no hero over it that says what it is for. A <Segmented> has its own
// (showName).
export const Named: FC<NamedProps> = ({ name, aside, children }) => (
  <div className="named-control">
    <div className="named-control__head">
      <span className="named-control__name">{name}</span>
      {aside}
    </div>
    {children}
  </div>
);
