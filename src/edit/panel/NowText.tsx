import type { FC } from 'react';
import { Unit } from '../../components/pane';
import { useNow } from './now';

// What a thing says right now, at the end of its row.
export const NowText: FC<{ id: string }> = ({ id }) => {
  const { text, unit, isSilent } = useNow(id);
  return (
    <span className={`now${unit !== undefined ? ' now--number' : ''}${isSilent ? ' is-silent' : ''}`}>
      <span className="now__text">{text}</span>
      {unit && <Unit>{unit}</Unit>}
    </span>
  );
};
