// Links that open the stops of a trip in Google Maps.
import type { Stop } from './trip';

/** Google Maps takes at most this many places between the first and the last. */
const MAX_WAYPOINTS = 9;

export type Location = { latitude: number; longitude: number };

export function locationOf({ latitude, longitude }: Stop): Location | null {
  return latitude == null || longitude == null ? null : { latitude, longitude };
}

function placeOf(stop: Stop): string {
  const location = locationOf(stop);
  return location ? `${location.latitude},${location.longitude}` : stop.name;
}

/** A route through the stops in order, or the one place when there is only one. */
export function directions(stops: readonly Stop[]): { url: string; leftOut: number } | null {
  const places = stops.map(placeOf);
  const origin = places[0];
  const destination = places.at(-1);
  if (origin === undefined || destination === undefined) return null;
  if (places.length === 1) {
    const search = new URLSearchParams({ api: '1', query: origin });
    return { url: `https://www.google.com/maps/search/?${search}`, leftOut: 0 };
  }
  const middle = places.slice(1, -1);
  const between = middle.slice(0, MAX_WAYPOINTS);
  const query = new URLSearchParams({ api: '1', origin, destination });
  if (between.length > 0) query.set('waypoints', between.join('|'));
  return { url: `https://www.google.com/maps/dir/?${query}`, leftOut: middle.length - between.length };
}
