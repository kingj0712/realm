import { serialize, type DashboardState } from '../state';

// Hand somebody a dashboard as a file, in the form Import reads.
export function downloadDashboard(name: string, state: DashboardState): void {
  const blob = new Blob([serialize(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'snapshot';
  const link = document.createElement('a');
  link.href = url;
  link.download = `realm-snapshot-${slug}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
