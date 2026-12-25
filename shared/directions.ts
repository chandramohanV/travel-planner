// Links that open the stops of a trip in Google Maps.
import { isGoogleMapsUrl } from './mapsLink';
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

export type Directions = {
  url: string;
  /** Stops the route has no room for. */
  leftOut: number;
  /** Set when the link only searches this text, which need not be the place meant. */
  searchedName: string | null;
};

/** The one stop: its location, else the link saved for the stay, else a search for its name. */
function onePlace(stop: Stop): Directions {
  const isLocated = locationOf(stop) !== null;
  if (!isLocated && stop.stayMapUrl && isGoogleMapsUrl(stop.stayMapUrl)) {
    return { url: stop.stayMapUrl, leftOut: 0, searchedName: null };
  }
  const search = new URLSearchParams({ api: '1', query: placeOf(stop) });
  return {
    url: `https://www.google.com/maps/search/?${search}`,
    leftOut: 0,
    searchedName: isLocated ? null : stop.name,
  };
}

/** A route through the stops in order, or the one place when there is only one. */
export function directions(stops: readonly Stop[]): Directions | null {
  const [first] = stops;
  if (!first) return null;
  if (stops.length === 1) return onePlace(first);
  const places = stops.map(placeOf);
  const middle = places.slice(1, -1);
  const between = middle.slice(0, MAX_WAYPOINTS);
  const query = new URLSearchParams({
    api: '1',
    origin: placeOf(first),
    destination: places.at(-1) ?? '',
  });
  if (between.length > 0) query.set('waypoints', between.join('|'));
  return {
    url: `https://www.google.com/maps/dir/?${query}`,
    leftOut: middle.length - between.length,
    searchedName: null,
  };
}
