import type { FC } from 'react';

interface HeaderTileProps {
  text: string;
  subtitle?: string;
  // Kept so saved layouts still load. It only adds a class that has no styles:
  // section rules are neutral (see the .header-tile note in components.css), and
  // the Inspector no longer offers the field.
  accent?: 'default' | 'ok' | 'warn' | 'alarm' | 'info';
}

// Section header for organizing tiles within a page. Renders raw text and a
// neutral rule, no BaseTile chrome.
export const HeaderTile: FC<HeaderTileProps> = ({ text, subtitle, accent = 'default' }) => (
  <div className={`header-tile header-tile--${accent}`}>
    <div className="header-tile__text">{text}</div>
    {subtitle && <div className="header-tile__sub">{subtitle}</div>}
  </div>
);
