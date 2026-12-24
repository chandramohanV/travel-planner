// During a trip the app opens on Today: only when it is started at "/", never when Trips is tapped later.
import { todayView } from '../../../shared/today';
import type { Trip } from '../../../shared/trip';

let hasLaunched = false;

/** Call with the first trips of this launch, before the router reads the address. */
export function openTodayOnLaunch(trips: Trip[]): void {
  if (hasLaunched) return;
  hasLaunched = true;
  if (window.location.pathname === '/' && todayView(trips, new Date())) {
    window.history.replaceState(null, '', '/today');
  }
}
