import type { FC, ReactNode } from 'react';
import type { MissingDescriptor } from '../format/missing';

// Which dashed skeleton sits under the message:
//  - 'value': one short block where the reading will be (the default)
//  - 'rows':  a few list rows (lists, multi-row panes)
//  - 'frame': one box that takes the space left (charts, cameras, maps)
//  - 'none':  no skeleton, for a slot too small to hold one
export type MissingGhost = 'value' | 'rows' | 'frame' | 'none';

interface MissingStateProps {
  // From getEntityDisplayState(...).missing, or describeMissing(kind, {...})
  // for the kinds a pane decides itself (empty-collection, needs-setup).
  state: MissingDescriptor;
  ghost?: MissingGhost;
  // A pane's own skeleton (a tank outline, a gauge track), drawn in place of
  // the stock ghost. Outlines only, see the rules below.
  children?: ReactNode;
}

const GHOST_BLOCKS: Record<Exclude<MissingGhost, 'none'>, number> = { value: 1, rows: 3, frame: 1 };

// An entity id with a line-break opportunity after every dot and underscore,
// so in a narrow pane it wraps as "binary_sensor.no_such_" / "leak" and not
// in the middle of a word. <wbr> adds no text, so copying the id still works.
// Notes to self: no regex lookbehind here. Safari before 16.4 fails to parse
// one, and a parse error takes the whole bundle down, not just this pane.
function breakableId(id: string): ReactNode[] {
  const parts = id.match(/[^._]*[._]?/g)?.filter(Boolean) ?? [id];
  return parts.flatMap((part, i) => (i === 0 ? [part] : [<wbr key={i} />, part]));
}

// The body of a pane that has nothing to show. One component for all seven
// kinds, so "no device", "offline" and "nothing due" look like members of one
// family and never like a pane that reads zero.
//
// Notes to self:
// - This is the BODY only. The pill and the status belong to the pane header:
//   pass state.pill and state.status to BaseTile, or use MissingTile, which
//   does both.
// - One line, top-left, right under the header. At most one hint. Do not add
//   a second hint or an icon row: if the message needs more, it is too long.
// - The ghost says "something goes here" and nothing about what the value is.
//   Dashed outlines only: no fill level, no ring arc, no digits, no needle. An
//   empty tank outline must not read as "tank empty".
// - The action is a cue, not a button, and CSS shows it in edit mode only
//   (.grid-tile--editing). In edit mode the grid lays an overlay over every
//   pane, so a click anywhere selects the pane and opens the Inspector, which
//   is where the device is chosen. A real button here could never be reached.
// - Never render this for a normal Off, Closed or 0. Those are readings.
export const MissingState: FC<MissingStateProps> = ({ state, ghost = 'value', children }) => {
  const { kind, line, hint, action, entityId } = state;
  // Set the entity id in mono when the line starts with it, so it reads as
  // an id and not as a word. The rest of the line stays in the body face.
  const idLeads = entityId != null && line.startsWith(entityId);

  return (
    <div className={`missing-state missing-state--${kind}`} data-missing={kind}>
      <div className="missing-state__line" title={idLeads ? entityId : undefined}>
        {idLeads ? (
          <>
            <span className="missing-state__id">{breakableId(entityId)}</span>
            {line.slice(entityId.length)}
          </>
        ) : (
          line
        )}
      </div>
      {hint && <div className="missing-state__hint">{hint}</div>}
      {action && <div className="missing-state__action">{action}</div>}
      {children ? (
        <div className="missing-state__ghost missing-state__ghost--custom" aria-hidden="true">
          {children}
        </div>
      ) : (
        ghost !== 'none' && (
          <div className={`missing-state__ghost missing-state__ghost--${ghost}`} aria-hidden="true">
            {Array.from({ length: GHOST_BLOCKS[ghost] }, (_, i) => (
              <span key={i} className="missing-state__ghost-block" />
            ))}
          </div>
        )
      )}
    </div>
  );
};
