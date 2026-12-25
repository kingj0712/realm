import { createContext } from 'react';

// What a slider in a detail window says beside its name: "28%". On a pane the hero
// follows the finger, but the window covers the hero, and there the finger went where
// nobody could read it. <Named> gives this, and every <Slider> inside it fills it in.
export interface Readout {
  text: string;
  // Asked for, and not what the device says.
  asked: boolean;
}
export const ReadoutContext = createContext<((readout: Readout | null) => void) | null>(null);
