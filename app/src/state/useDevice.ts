// What the device itself knows: the time, the connection, and whether the trips are stored on it.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Trip } from '../../../shared/trip';
import { saveTrips } from '../offline/store';

const CLOCK_TICK_MS = 30_000;

/** The current time, fresh enough for Today and renewed when the app comes back to the front. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = setInterval(update, CLOCK_TICK_MS);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return now;
}

function subscribeToConnection(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

export function useIsOnline(): boolean {
  return useSyncExternalStore(subscribeToConnection, () => navigator.onLine);
}

/** An active service worker means every file of the app has been stored. */
function useIsAppStored(): boolean {
  const [isStored, setIsStored] = useState(false);
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then(() => setIsStored(true));
    }
  }, []);
  return isStored;
}

/** Stores the trips whenever they change. `alreadyStored` is the list that was read from storage. */
export function useSavedCopy(trips: Trip[] | null, alreadyStored: Trip[] | null): boolean {
  const [stored, setStored] = useState<Trip[] | null>(null);
  const isAppStored = useIsAppStored();

  useEffect(() => {
    if (!trips || trips === alreadyStored) return;
    saveTrips(trips).then(
      () => {
        setStored(trips);
        // Asks the browser not to clear this when space runs low.
        void navigator.storage?.persist?.();
      },
      () => setStored(null),
    );
  }, [trips, alreadyStored]);

  return isAppStored && trips !== null && (trips === stored || trips === alreadyStored);
}
