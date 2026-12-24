// Whether a booking still has a place on the route line: between two stops that are next to each other.
import type { Transport, Trip } from '../../../shared/trip';

export function fitsNeighbours(trip: Trip, { fromStopId, toStopId }: Transport): boolean {
  const from = trip.stops.findIndex((stop) => stop.id === fromStopId);
  return from >= 0 && trip.stops[from + 1]?.id === toStopId;
}
