import { useState, type FC, type MouseEvent, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, useEntityDisplay, useHass, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { ageMs, formatAge } from '../../format/time';
import { formatNumber, parseNumber, resolveDecimals } from '../../format/value';

interface SpeedTestTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Service to call when "RUN TEST" is clicked. Defaults to button.press.
  runService?: { domain: string; service: string };
}

// A result older than this is history, not the state of the connection, so
// the pane stops showing it as healthy. Judged from the last_run attribute
// (the integration sets it per test), never from last_updated.
const STALE_AFTER_MS = 2 * DAY_MS;

export const SpeedTestTile: FC<SpeedTestTileProps> = ({ entityId, label, icon, runService }) => {
  const display = useEntityDisplay(entityId);
  const store = useHass();
  const { locale } = useHassEnv();
  const [open, setOpen] = useState(false);
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Gone, never mapped or offline: there is nothing to run a test on.
  // no-data (state `unknown`) is left out on purpose. The default run
  // service presses this very entity, and a button that has never been
  // pressed reads `unknown`, so a missing pane here would take away the only
  // way to start the first test. It gets the normal body instead: dashes, a
  // "Never" pill and the RUN TEST button.
  if (display.missing && display.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={display.missing} ghost="rows" />;
  }
  const entity = display.entity;
  // no-data always comes with its entity (see getEntityDisplayState). This
  // line is for the type checker, which cannot know that.
  if (!entity) return null;

  const isRunning = entity.state === 'running' || entity.state === 'testing';
  const down = parseNumber(entity.attributes.download);
  const up = parseNumber(entity.attributes.upload);
  const ping = parseNumber(entity.attributes.ping);
  const lastRun = typeof entity.attributes.last_run === 'string' ? entity.attributes.last_run : undefined;

  // Download and upload are read side by side, so they share one decision.
  // Sized by the download (the larger one on almost every line): 942 and 36,
  // where each on its own gave "942" next to "35.8".
  const speedDecimals = resolveDecimals({ key: `${entityId}|speed`, unit: 'Mbps', reference: down ?? up });
  const speed = (value: number | null) => (value == null ? '--' : formatNumber(value, speedDecimals, locale));

  // NaN when there is no usable last_run: then nothing was checked, and the
  // pane is idle instead of a green that was never earned.
  const runAge = ageMs(lastRun);
  const freshness: TileStatus = Number.isNaN(runAge) ? 'idle' : runAge > STALE_AFTER_MS ? 'stale' : 'ok';
  const status: TileStatus = isRunning ? 'info' : freshness;
  const pill = isRunning ? 'Testing' : formatAge(lastRun, { locale }) || 'Never';

  const runTest = (e: MouseEvent) => {
    e.stopPropagation();
    const dom = runService?.domain ?? 'button';
    const svc = runService?.service ?? 'press';
    store.callService(dom, svc, undefined, { entity_id: entityId });
  };

  return (
    <>
      <BaseTile label={friendly} status={status} icon={icon} pill={pill} onClick={() => setOpen(true)}>
        <div className="speedtest-tile">
          <div className="speedtest-tile__row speedtest-tile__row--down">
            <span className="speedtest-tile__arrow">↓</span>
            <span className="speedtest-tile__num">{speed(down)}</span>
            <span className="speedtest-tile__unit">Mbps</span>
          </div>
          <div className="speedtest-tile__row speedtest-tile__row--up">
            <span className="speedtest-tile__arrow">↑</span>
            <span className="speedtest-tile__num">{speed(up)}</span>
            <span className="speedtest-tile__unit">Mbps</span>
          </div>
          <div className="speedtest-tile__ping">
            <span className="speedtest-tile__ping-label">PING</span>
            <span className="speedtest-tile__ping-val">
              {ping == null ? '--' : formatNumber(ping, 0, locale)} ms
            </span>
            <button type="button" className="speedtest-tile__run" onClick={runTest}>
              RUN TEST
            </button>
          </div>
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={pill} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
