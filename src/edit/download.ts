import { serialize, type DashboardState } from '../state';

// Hand somebody a dashboard as a file, in the form Import reads.
function save(state: DashboardState, name: string): void {
  const url = URL.createObjectURL(new Blob([serialize(state)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `realm-${name}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

// The one that is open, by the day.
export const downloadDashboard = (state: DashboardState): void =>
  save(state, `layout-${new Date().toISOString().slice(0, 10)}`);

// A saved version, by its name.
export function downloadSnapshot(name: string, state: DashboardState): void {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  save(state, `snapshot-${slug || 'dashboard'}`);
}
