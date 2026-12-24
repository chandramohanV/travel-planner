// The trips the owner has, shared by every screen. A change replaces a trip with the server's version of it.
import { createContext, useContext } from 'react';
import type { ShareRole } from '../../../shared/share';
import type { Trip } from '../../../shared/trip';
import type { Result } from '../api/client';

/** The owner may do everything; a guest only what their link's role allows. The server decides for real. */
export type Access = 'owner' | ShareRole;

export type TripsStore = {
  access: Access;
  trips: Trip[];
  replaceTrip: (trip: Trip) => void;
  removeTrip: (tripId: string) => void;
  /** Only the owner is signed in, so only the owner can sign out. */
  signOut?: () => Promise<Result<undefined>>;
  setDone: (tripId: string, instructionId: string, done: boolean) => void;
  /** Ticks made on this device that the server does not have yet. */
  unsentTicks: number;
  isOffline: boolean;
  /** True only when these trips and the app itself are stored, so they open without a connection. */
  isSavedOnPhone: boolean;
};

export const TripsContext = createContext<TripsStore | null>(null);

export function useTrips(): TripsStore {
  const store = useContext(TripsContext);
  if (!store) throw new Error('useTrips needs a TripsContext above it.');
  return store;
}
