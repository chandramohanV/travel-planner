// Moves a stop to another place in the route and says so to screen readers.
import { useState } from 'react';
import type { Trip } from '../../../shared/trip';
import { moveItem } from '../../../shared/tripView';
import { api } from '../api/endpoints';
import { useTrips } from './trips';
import { useSave } from './useSave';

export function useMoveStop(trip: Trip) {
  const { replaceTrip } = useTrips();
  const { busy, error, save } = useSave();
  const [announcement, setAnnouncement] = useState('');

  function moveStop(from: number, to: number) {
    const name = trip.stops[from]?.name;
    if (!name || from === to || to < 0 || to >= trip.stops.length) return;
    const stopIds = moveItem(
      trip.stops.map((stop) => stop.id),
      from,
      to,
    );
    void save(
      () => api.orderStops(trip.id, stopIds),
      (changed) => {
        replaceTrip(changed);
        setAnnouncement(`${name} moved to position ${to + 1} of ${stopIds.length}.`);
      },
    );
  }

  return { moveStop, busy, error, announcement };
}
