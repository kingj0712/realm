import { createContext, type Dispatch, type SetStateAction } from 'react';

// How many rows a list left out without having a line to say so. BaseTile gives this and
// prints the number in the header, ListSlot adds to it. "2 running" over one row with one
// switch read as the whole list, and the wrong valve got the blame.
export const MoreContext = createContext<Dispatch<SetStateAction<number>> | null>(null);
