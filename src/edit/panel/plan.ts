// Which field of a pane stands where in the panel. Pure.
//
// Notes to self: nothing is listed by hand per type. The look says what a pane is about
// and which places it has, the schema says what kind each prop is, and everything that is
// left goes under More. So a new prop is in the panel as soon as it is in the schema, and
// plan.test.ts fails when one would be in two places or in none.
import { lookOfType, type Props } from '../looks';
import { TILE_BY_TYPE } from '../tileRegistry';

export interface FieldPlan {
  // The entity it is about.
  main?: string;
  // What it is about when that is not one entity: an address, a title, a list.
  first: string[];
  // Places for more entities beside it.
  parts: string[];
  name?: string;
  icon?: string;
  // One prop for limits above and below, or two for the ones below.
  limits: 'both' | 'low' | null;
  // It has a lowest and a highest that can be set.
  hasScale: boolean;
  more: string[];
}

const LOW = ['warnBelow', 'alarmBelow'];

export function planOf(type: string): FieldPlan {
  const schema = TILE_BY_TYPE[type]?.schema ?? {};
  const look = lookOfType(type);
  const plan: FieldPlan = { first: [], parts: [], limits: null, hasScale: false, more: [] };
  // In the order of the look: the most telling place first.
  const slots = (look?.slots ?? []).map((slot) => slot.prop).filter((prop) => prop in schema);
  for (const prop of new Set([...slots, ...Object.keys(schema)])) {
    const { kind, place, optional } = schema[prop];
    if (place === 'more') plan.more.push(prop);
    else if (place === 'first' || (kind === 'rows' && !optional)) plan.first.push(prop);
    else if (kind === 'entity' && prop === look?.mainProp) plan.main = prop;
    else if (kind === 'entity') plan.parts.push(prop);
    else if (prop === 'label') plan.name = prop;
    else if (kind === 'icon') plan.icon = prop;
    else if (kind === 'limits') plan.limits = 'both';
    else if (LOW.includes(prop) && look?.takes?.includes('low')) plan.limits = 'low';
    // Asked of the look: the `max` of a calendar is how many events it shows.
    else if (['min', 'max'].includes(prop) && look?.takes?.includes('scale')) plan.hasScale = true;
    else plan.more.push(prop);
  }
  return plan;
}

// The settings of a pane without the entity in this place. A pane that cannot do without
// one gets an empty id, which is how it knows that somebody still has to choose.
export function withoutEntity(type: string, props: Props, prop: string): Props {
  const { [prop]: _gone, ...rest } = props;
  return TILE_BY_TYPE[type]?.schema[prop]?.optional ? rest : { ...rest, [prop]: '' };
}

// Every prop that has a place in it.
export function propsIn(plan: FieldPlan): string[] {
  return [
    ...(plan.main ? [plan.main] : []),
    ...plan.first,
    ...plan.parts,
    ...(plan.name ? [plan.name] : []),
    ...(plan.icon ? [plan.icon] : []),
    ...(plan.limits === 'both' ? ['thresholds'] : plan.limits === 'low' ? LOW : []),
    ...(plan.hasScale ? ['min', 'max'] : []),
    ...plan.more,
  ];
}
