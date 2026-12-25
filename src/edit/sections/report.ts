// The sections and the first tab the builders make of a house, as text for a person to
// read. For sections.test.ts, which keeps it in fixtures/.
import type { House } from '../../house';
import { layOutSection, type SectionPlan } from './plan';
import { buildHome } from './buildHome';

const rowsIn = (props: Record<string, unknown>): string => {
  const rows = props.entries ?? props.rows ?? props.metrics ?? props.zones ?? props.hosts;
  if (!Array.isArray(rows)) return '';
  const names = (rows as Array<{ label?: string; name?: string }>).map((row) => row.label ?? row.name);
  return ` (${names.slice(0, 8).join(', ')}${names.length > 8 ? `, and ${names.length - 8} more` : ''})`;
};

function linesOf(plan: SectionPlan): string[] {
  const items = layOutSection({ ...plan, checked: true }, () => '');
  const checked = plan.panes.filter((pane) => pane.checked);
  const rest = plan.panes.filter((pane) => !pane.checked).map((pane) => `${pane.name} (${pane.look.name})`);
  return [
    `  ${plan.title}${plan.checked ? '' : ' (only offered)'}`,
    ...checked.map(({ name, look, props }, i) => {
      const { x, y, w, h } = items[i + 1];
      return `    ${`${x},${y - 2} ${w}x${h}`.padEnd(11)} ${name}: ${look.name}${rowsIn(props)}`;
    }),
    ...(rest.length > 0
      ? [`    not checked: ${rest.slice(0, 12).join(', ')}${rest.length > 12 ? ', ...' : ''}`]
      : []),
  ];
}

export const reportHome = (house: House): string =>
  `${buildHome(house)
    .tabs.map((tab) => [tab.name, ...tab.sections.flatMap(linesOf)].join('\n'))
    .join('\n\n')}\n`;
