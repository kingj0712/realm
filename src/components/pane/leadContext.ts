import { createContext } from 'react';
import type { LeadPlace } from './fit';

// Where BaseTile put the hero, so the hero can work out its own room. A tile
// never sets this.
export const PLAIN_LEAD: LeadPlace = { graphic: false, micro: false, split: false };
export const LeadContext = createContext<LeadPlace>(PLAIN_LEAD);
