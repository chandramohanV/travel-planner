// Who is using the app and which trips they see: from the server, or from the device without a connection.
import { useCallback, useEffect, useState } from 'react';
import type { Trip } from '../../../shared/trip';
import { withTrip } from '../../../shared/tripView';
import { NOT_SIGNED_IN, onSignedOut, type ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { readSavedTrips } from '../offline/store';
import { onOtherTab } from '../offline/tabs';
import { openTodayOnLaunch } from './launch';

export type SignedIn = {
  status: 'signedIn';
  trips: Trip[];
  /** The list as it was read from the device, when that is where these trips first came from. */
  fromPhone: Trip[] | null;
  isExpired: boolean;
  isUnreachable: boolean;
  /** Counts the answers of the server, so that waiting ticks are sent after each one. */
  loads: number;
};

export type Session =
  { status: 'loading' } | { status: 'signedOut' } | { status: 'failed'; error: ApiError } | SignedIn;

type Loaded =
  | { status: 'signedOut' }
  | { status: 'loaded'; trips: Trip[] }
  | { status: 'failed'; error: ApiError; saved: Trip[] | null };

async function fallback(error: ApiError): Promise<Loaded> {
  if (error.code === NOT_SIGNED_IN) return { status: 'signedOut' };
  const saved = await readSavedTrips().catch(() => null);
  return { status: 'failed', error, saved };
}

async function loadSession(): Promise<Loaded> {
  const session = await api.session();
  if (!session.ok) return fallback(session.error);
  if (!session.data.signedIn) return { status: 'signedOut' };
  const trips = await api.trips();
  return trips.ok ? { status: 'loaded', trips: trips.data.trips } : fallback(trips.error);
}

/** A change saved while the list was on its way is newer than the list. */
function keepNewer(held: Trip[], loaded: Trip[]): Trip[] {
  return loaded.map((trip) => {
    const current = held.find((other) => other.id === trip.id);
    return current && current.updatedAt > trip.updatedAt ? current : trip;
  });
}

const signedIn = { status: 'signedIn', isExpired: false, fromPhone: null } as const;

function next(current: Session, loaded: Loaded): Session {
  if (current.status === 'signedIn') {
    // A reload that fails must not throw away a screen with typed text behind the sign-in.
    if (loaded.status === 'failed') return { ...current, isUnreachable: true };
    if (loaded.status === 'signedOut') return { ...current, isExpired: true };
    const trips = keepNewer(current.trips, loaded.trips);
    return { ...current, trips, isExpired: false, isUnreachable: false, loads: current.loads + 1 };
  }
  if (loaded.status === 'signedOut') return loaded;
  if (loaded.status === 'loaded') {
    return { ...signedIn, trips: loaded.trips, isUnreachable: false, loads: 1 };
  }
  if (!loaded.saved) return { status: 'failed', error: loaded.error };
  return { ...signedIn, trips: loaded.saved, fromPhone: loaded.saved, isUnreachable: true, loads: 0 };
}

export function useSession() {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  const load = useCallback(
    () =>
      loadSession().then((loaded) => {
        if (loaded.status === 'loaded') openTodayOnLaunch(loaded.trips);
        if (loaded.status === 'failed' && loaded.saved) openTodayOnLaunch(loaded.saved);
        setSession((current) => next(current, loaded));
      }),
    [],
  );

  useEffect(() => void load(), [load]);

  // A session that ends while the app is open keeps the screens mounted, so nothing typed is lost.
  useEffect(
    () =>
      onSignedOut(() =>
        setSession((current) =>
          current.status === 'signedIn' ? { ...current, isExpired: true } : { status: 'signedOut' },
        ),
      ),
    [],
  );
  useEffect(
    () =>
      onOtherTab((message) => {
        if (message.type === 'signedOut') setSession({ status: 'signedOut' });
      }),
    [],
  );

  const updateTrips = useCallback((update: (trips: Trip[]) => Trip[]) => {
    setSession((current) =>
      current.status === 'signedIn' ? { ...current, trips: update(current.trips) } : current,
    );
  }, []);
  const replaceTrip = useCallback(
    (trip: Trip) => updateTrips((trips) => withTrip(trips, trip)),
    [updateTrips],
  );
  const removeTrip = useCallback(
    (tripId: string) => updateTrips((trips) => trips.filter((trip) => trip.id !== tripId)),
    [updateTrips],
  );
  const endSession = useCallback(() => setSession({ status: 'signedOut' }), []);

  return { session, load, replaceTrip, removeTrip, endSession };
}
