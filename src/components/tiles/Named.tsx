import { useState, type FC, type ReactNode } from 'react';
import { ReadoutContext, type Readout } from '../pane/readout';

interface NamedProps {
  name: string;
  // At the right end of the name's line: the switch of the thing the slider sets.
  aside?: ReactNode;
  children?: ReactNode;
}

// A control with its name over it, for the details, where a slider stands among
// others and has no hero over it that says what it is for, or how far it is. The value
// comes from the slider itself. A <Segmented> has a name of its own (showName).
export const Named: FC<NamedProps> = ({ name, aside, children }) => {
  const [readout, setReadout] = useState<Readout | null>(null);
  return (
    <div className="named-control">
      <div className="named-control__head">
        <span className="named-control__name">{name}</span>
        {/* The slider reads it out itself. */}
        {readout && (
          <span className={`named-control__value${readout.asked ? ' is-asked' : ''}`} aria-hidden>
            {readout.text}
          </span>
        )}
        {aside}
      </div>
      <ReadoutContext.Provider value={setReadout}>{children}</ReadoutContext.Provider>
    </div>
  );
};
