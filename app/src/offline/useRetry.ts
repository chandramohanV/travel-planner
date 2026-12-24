// Tries again, less and less often, while ticks are waiting and the app is on screen.
import { useEffect } from 'react';

const FIRST_WAIT_MS = 5_000;
const LONGEST_WAIT_MS = 5 * 60_000;

export function useRetry(send: () => Promise<void>, isWaiting: boolean): void {
  useEffect(() => {
    if (!isWaiting) return;
    let wait = FIRST_WAIT_MS;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        if (document.visibilityState === 'visible') void send();
        wait = Math.min(wait * 2, LONGEST_WAIT_MS);
        schedule();
      }, wait);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [send, isWaiting]);
}
