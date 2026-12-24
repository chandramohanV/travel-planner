// What the device itself knows: the time, the connection, and whether the trips are stored on it.
import { useEffect, useState, useSyncExternalStore } from 'react';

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

/**
 * Stores what is shown whenever it changes. `alreadyStored` is what was read from storage, and `save` must
 * stay the same function between renders.
 */
export function useSavedCopy<T>(
  value: T | null,
  alreadyStored: T | null,
  save: (value: T) => Promise<void>,
): boolean {
  const [stored, setStored] = useState<T | null>(null);
  const isAppStored = useIsAppStored();

  useEffect(() => {
    if (!value || value === alreadyStored) return;
    save(value).then(
      () => {
        setStored(() => value);
        // Asks the browser not to clear this when space runs low.
        void navigator.storage?.persist?.();
      },
      () => setStored(null),
    );
  }, [value, alreadyStored, save]);

  return isAppStored && value !== null && (value === stored || value === alreadyStored);
}
