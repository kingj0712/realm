import { Fragment, type FC } from 'react';

// A number in the readout face, with its decimal point, its thousands separators
// and the colons of a time pulled in. In a monospaced face a point gets the full width of a
// digit, and at 44px 14.2 read as "14 . 2". Every separator takes the same bite,
// so a reading that changes still does not move. Splitting on both the point and
// the comma covers every number format in Home Assistant's profile.
export const Digits: FC<{ children: string }> = ({ children }) =>
  children.split(/([.,:])/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="digits__sep">
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
