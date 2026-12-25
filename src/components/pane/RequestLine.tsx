import type { FC } from 'react';
import type { CommandView } from './command';
import { StatusGlyph } from './StatusGlyph';

// The line under the hero while a command is out ("Turning on", in the
// operator's color) and for ten seconds after one failed (the mark and the
// reason). BaseTile draws it in place of the context line, and a detail window on
// top of its controls. There are many of those, so there it says which one (`full`).
export const RequestLine: FC<{ command: CommandView; full?: boolean }> = ({ command, full = false }) =>
  command.reason != null ? (
    <div className="context-line request-line--failed" title={command.reason}>
      <StatusGlyph kind="warn" size={14} />
      <span>{full ? `${command.failed}: ${command.reason}` : command.reason}</span>
    </div>
  ) : (
    <div className="context-line request-line">{command.says}</div>
  );
