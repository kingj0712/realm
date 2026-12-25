import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { describeMissing } from '../../format/missing';
import { usePaneSize } from '../pane';

interface WeatherRadarTileProps {
  label?: string;
  icon?: ReactNode;
  // Embed URL for an iframe (e.g. https://embed.windy.com/embed.html?... or rainviewer).
  iframeUrl?: string;
}

// A frame for a radar map from another site. The map is the pane: it runs to the
// edges under the header, and the header is not laid over it because the map has
// buttons of its own up there.
export const WeatherRadarTile: FC<WeatherRadarTileProps> = ({ label = 'Weather radar', icon, iframeUrl }) => {
  const { cls } = usePaneSize();
  const url = iframeUrl?.trim();
  if (!url) {
    const state = describeMissing('needs-setup', {
      line: 'No radar map yet',
      hint: 'Use an embed link from Windy, RainViewer or your weather service.',
      action: 'Add a map link',
    });
    const short = cls === 'S' || cls === 'W';
    return (
      <MissingTile label={label} icon={icon} state={state} ghost="none">
        {short ? undefined : <RadarGhost />}
      </MissingTile>
    );
  }
  return (
    <BaseTile label={label} icon={icon}>
      <iframe className="radar" src={url} title={label} loading="lazy" allow="geolocation" />
    </BaseTile>
  );
};

// Rings and a cross, dashed like every other skeleton. No sweep: nothing is being
// scanned.
const RadarGhost: FC = () => (
  <svg className="radar-ghost" viewBox="-50 -50 100 100">
    {[16, 32, 48].map((r) => (
      <circle key={r} r={r} />
    ))}
    <path d="M-48 0H48M0-48V48" />
  </svg>
);
