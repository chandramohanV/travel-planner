// The trips the owner has, shared by every screen. A change replaces a trip with the server's version of it.
import { createContext, useContext } from 'react';
import type { Trip } from '../../../shared/trip';

export type TripsStore = {
  trips: Trip[];
  replaceTrip: (trip: Trip) => void;
  removeTrip: (tripId: string) => void;
  signOut: () => Promise<void>;
};

export const TripsContext = createContext<TripsStore | null>(null);

export function useTrips(): TripsStore {
  const store = useContext(TripsContext);
  if (!store) throw new Error('useTrips needs a TripsContext above it.');
  return store;
}
