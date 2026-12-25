import { useState, type FC } from 'react';

interface MediaArtProps {
  picture: string | null;
  playing: boolean;
  // How far in, 0 to 1. Null when nothing is on.
  progress: number | null;
}

// The cover. Without one, or when it does not load, a record: it turns while
// something plays and the arm is as far in as the song is.
export const MediaArt: FC<MediaArtProps> = ({ picture, playing, progress }) => {
  const [broken, setBroken] = useState<string | null>(null);
  if (picture && broken !== picture) {
    return <img className="media-art" src={picture} alt="" onError={() => setBroken(picture)} />;
  }
  const needle = needleAt(progress ?? 0);
  return (
    <svg className={`media-art record${playing ? '' : ' is-idle'}`} viewBox="0 0 96 96" aria-hidden>
      <circle className="record__disc" cx="46" cy="50" r="40" />
      <circle className="record__groove" cx="46" cy="50" r="34" />
      <circle className="record__groove" cx="46" cy="50" r="28" />
      <circle className="record__groove" cx="46" cy="50" r="22" />
      <g className={`record__label${playing ? ' is-turning' : ''}`}>
        <circle cx="46" cy="50" r="13" />
        <path d="M46 41v5" />
      </g>
      <circle className="record__hole" cx="46" cy="50" r="2" />
      <circle className="record__pivot" cx={PIVOT.x} cy={PIVOT.y} r="4" />
      <path
        className="record__arm"
        d={progress == null ? `M${PIVOT.x} ${PIVOT.y}V62` : `M${PIVOT.x} ${PIVOT.y}L${needle.x} ${needle.y}`}
      />
    </svg>
  );
};

const PIVOT = { x: 88, y: 14 };
const ARM = 50;

// Where the end of an arm of fixed length stands on the record: on the first groove
// at 0, by the label at 1. The two circles cross in two points, this is the near one.
function needleAt(progress: number): { x: number; y: number } {
  const r = 37 - Math.min(1, Math.max(0, progress)) * 21;
  const [dx, dy] = [46 - PIVOT.x, 50 - PIVOT.y];
  const d = Math.hypot(dx, dy);
  const along = (ARM * ARM - r * r + d * d) / (2 * d);
  const across = Math.sqrt(Math.max(0, ARM * ARM - along * along));
  const at = (v: number) => Math.round(v * 10) / 10;
  return {
    x: at(PIVOT.x + (along * dx - across * dy) / d),
    y: at(PIVOT.y + (along * dy + across * dx) / d),
  };
}
