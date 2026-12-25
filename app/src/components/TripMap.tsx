// The stops of a trip on a map, a route link to Google Maps, and the stops that still need a location.
import { Component, lazy, Suspense, useCallback, useState, type ReactNode } from 'react';
import { directions, locationOf } from '../../../shared/directions';
import { plural } from '../../../shared/format';
import type { Trip } from '../../../shared/trip';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';
import type { MapPoint } from './MapCanvas';
import { SetLocation } from './SetLocation';

const MapCanvas = lazy(() => import('./MapCanvas'));

/** A map that cannot be loaded leaves the rest of the screen working. */
class MapBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function PlaceList({ points }: { points: MapPoint[] }) {
  return (
    <ol className="map-list">
      {points.map((point) => (
        <li key={point.number} value={point.number}>
          {point.name}
        </li>
      ))}
    </ol>
  );
}

function LocatedStops({ points }: { points: MapPoint[] }) {
  const { isOffline } = useTrips();
  const [hasNoTiles, setHasNoTiles] = useState(false);
  const onTileError = useCallback(() => setHasNoTiles(true), []);
  const noMap = (
    <>
      <p className="quiet">The map needs a connection.</p>
      <PlaceList points={points} />
    </>
  );
  if (isOffline) return noMap;
  return (
    <>
      <MapBoundary fallback={noMap}>
        <Suspense fallback={<p className="quiet">Loading the map.</p>}>
          <MapCanvas points={points} onTileError={onTileError} />
        </Suspense>
      </MapBoundary>
      {hasNoTiles && <p className="quiet">Parts of the map did not load. It needs a connection.</p>}
    </>
  );
}

export function TripMap({ trip }: { trip: Trip }) {
  const { access, isOffline } = useTrips();
  const points = trip.stops.flatMap((stop, index) => {
    const location = locationOf(stop);
    return location ? [{ number: index + 1, name: stop.name, ...location }] : [];
  });
  const missing = trip.stops.filter((stop) => !locationOf(stop));
  const route = directions(trip.stops);

  return (
    <section className="card trip-map" aria-label="Map">
      {points.length > 0 && <LocatedStops points={points} />}
      {route && (
        <a className="text-link trip-map__route" href={route.url} target="_blank" rel="noopener noreferrer">
          <Icon name="pin" size={20} />
          <span>
            {route.searchedName === null
              ? 'Open in Google Maps'
              : `Search for "${route.searchedName}" in Google Maps`}
          </span>
        </a>
      )}
      {route && route.leftOut > 0 && (
        <p className="quiet">
          The Google Maps route leaves out {plural(route.leftOut, 'stop')}: it takes a limited number of
          places.
        </p>
      )}
      {access !== 'view' && !isOffline && missing.length > 0 && (
        <ul className="list trip-map__missing">
          {missing.map((stop) => (
            <li key={stop.id}>
              <span className="quiet">{stop.name} is not on the map.</span>
              <SetLocation trip={trip} stop={stop} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
