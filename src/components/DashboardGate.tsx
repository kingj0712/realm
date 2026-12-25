import { useEffect, useState, type FC, type ReactNode } from 'react';
import { useSyncState } from '../state';

// Longer than Home Assistant needs on a good day, shorter than anyone waits
// for a blank page without wondering.
const QUIET_MS = 1500;

// Holds an empty frame until it is known which dashboard to show. Without it a
// reload would flash the Welcome tab, or this browser's old dashboard, just
// before Home Assistant's own arrives. The store is created by the first
// component that asks for the dashboard, so nothing outside the gate may.
export const DashboardGate: FC<{ children: ReactNode }> = ({ children }) => {
  const ready = useSyncState((s) => s.ready);
  return ready ? children : <Holding />;
};

const Holding: FC = () => {
  const problem = useSyncState((s) => s.problem);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), QUIET_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="dashboard-hold" role="status">
      {problem === 'outdated' ? (
        <>
          <p className="dashboard-hold__title">This screen needs a reload</p>
          <p className="dashboard-hold__text">
            The dashboard was saved by a newer version of Realm than the one running here.
          </p>
          <button type="button" className="storage-btn" onClick={() => window.location.reload()}>
            Reload
          </button>
        </>
      ) : (
        waited && (
          <>
            <p className="dashboard-hold__title">Waiting for Home Assistant</p>
            <p className="dashboard-hold__text">
              {problem === 'offline'
                ? 'There is no connection right now. Your dashboard opens as soon as it is back.'
                : 'Your dashboard opens as soon as it answers.'}
            </p>
          </>
        )
      )}
    </div>
  );
};
