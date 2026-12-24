import type { FC } from 'react';
import type { CommandView } from './command';
import { StatusGlyph } from './StatusGlyph';

// The line under the hero while a command is out ("Turning on", in the
// operator's color) and for ten seconds after one failed (the mark and the
// reason). BaseTile draws it in place of the context line.
export const RequestLine: FC<{ command: CommandView }> = ({ command }) =>
  command.reason != null ? (
    <div className="context-line request-line--failed" title={command.reason}>
      <StatusGlyph kind="warn" size={14} />
      <span>{command.reason}</span>
    </div>
  ) : (
    <div className="context-line request-line">{command.says}</div>
  );
