import { createContext, useContext, useSyncExternalStore, type FC, type ReactNode } from 'react';
import type { HassStore } from './HassStore';

const HassContext = createContext<HassStore | null>(null);

// The Components page is a catalog, and what it shows is made up on purpose.
const SamplesContext = createContext(false);
export const SamplesShown: FC<{ children: ReactNode }> = ({ children }) => (
  <SamplesContext.Provider value>{children}</SamplesContext.Provider>
);

// Must a sample say that it is one here? True on every page but the catalog, once a
// real Home Assistant is connected.
export function useHidesSamples(): boolean {
  const store = useHass();
  const live = useSyncExternalStore(store.subscribeEnv, store.isLive);
  return !useContext(SamplesContext) && live;
}

interface HassProviderProps {
  store: HassStore;
  children: ReactNode;
}

export const HassProvider: FC<HassProviderProps> = ({ store, children }) => (
  <HassContext.Provider value={store}>{children}</HassContext.Provider>
);

export function useHass(): HassStore {
  const store = useContext(HassContext);
  if (!store) {
    throw new Error('useHass must be used inside a HassProvider');
  }
  return store;
}
