import { useState, type FC } from 'react';

// 'row' 24px, 'large' 32, 'face' 36 and 'card' 48 stand in lists. 'hero' is as
// tall as the hero row of its pane, in place of the lamp.
export type AvatarSize = 'row' | 'large' | 'face' | 'card' | 'hero';

interface AvatarProps {
  name: string;
  // entity_picture, a path on the Home Assistant server.
  picture?: string;
  // Home, away, or nobody knows (offline, not found).
  where: 'home' | 'away' | 'unknown';
  size: AvatarSize;
}

export function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      // Not part[0]: half of an emoji is a question mark.
      .map((part) => [...part][0]?.toUpperCase() ?? '')
      .join('')
  );
}

// A person as a round mark. It is the dot of a list row grown up: a bright ring
// is home, a thin dim one is away, a dashed one is not known. The word beside it
// says the same, so nobody has to know that.
export const Avatar: FC<AvatarProps> = ({ name, picture, where, size }) => {
  // A picture that does not load (a deleted upload, no connection) is initials.
  const [broken, setBroken] = useState<string>();
  return (
    <span className={`avatar avatar--${size} avatar--${where}`} aria-hidden>
      {picture && picture !== broken ? (
        <img src={picture} alt="" draggable={false} onError={() => setBroken(picture)} />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
};
