// Opens a saved Google Maps link. Anything else is never turned into a link.
import { isGoogleMapsUrl } from '../../../shared/mapsLink';
import { Icon } from './Icon';

export function MapButton({ url, place }: { url: string | null; place: string }) {
  if (!url || !isGoogleMapsUrl(url)) return null;
  return (
    <a
      className="map-button"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Map: open ${place} in Google Maps`}
    >
      <Icon name="pin" size={20} />
      <span>Map</span>
    </a>
  );
}
