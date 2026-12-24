// The Leaflet map itself, loaded only when a trip has something to show on it.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export type MapPoint = { number: number; name: string; latitude: number; longitude: number };

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ONE_PLACE_ZOOM = 12;
const MARKER_SIZE = 30;

function draw(element: HTMLElement, points: readonly MapPoint[], onTileError: () => void): L.Map {
  // Dragging with one finger would trap a phone's scrolling inside the map.
  const map = L.map(element, { scrollWheelZoom: false, dragging: !L.Browser.mobile });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer(TILES, {
    attribution: ATTRIBUTION,
    maxZoom: 19,
    // The tile servers refuse requests without a referrer; the rest of the app sends none.
    referrerPolicy: 'strict-origin-when-cross-origin',
  })
    .on('tileerror', onTileError)
    .addTo(map);
  const places = points.map(({ latitude, longitude }) => L.latLng(latitude, longitude));
  L.polyline(places, { color: '#1b1d22', weight: 4 }).addTo(map);
  points.forEach(({ number, name }, index) => {
    const icon = L.divIcon({
      className: 'map__marker',
      html: String(number),
      iconSize: [MARKER_SIZE, MARKER_SIZE],
    });
    const place = places[index];
    if (place) L.marker(place, { icon, title: name, keyboard: false }).addTo(map);
  });
  map.fitBounds(L.latLngBounds(places), { padding: [32, 32], maxZoom: ONE_PLACE_ZOOM });
  return map;
}

export default function MapCanvas({
  points,
  onTileError,
}: {
  points: readonly MapPoint[];
  onTileError: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  // Redrawn only when the places change, not on every reload of the trip.
  const drawn = JSON.stringify(points);

  useEffect(() => {
    if (!element.current) return;
    const map = draw(element.current, JSON.parse(drawn) as MapPoint[], onTileError);
    return () => void map.remove();
  }, [drawn, onTileError]);

  return <div ref={element} className="map" role="region" aria-label="Map of the places on this trip" />;
}
