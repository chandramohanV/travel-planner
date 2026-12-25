// What is said under a place lookup: where the matches come from, or that there are none.
const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/** OpenStreetMap's licence asks for this wherever its places are shown. */
export function PlaceCredit() {
  return (
    <p className="quiet">
      <a href={COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">
        Places: © OpenStreetMap contributors, Open-Meteo
      </a>
    </p>
  );
}

/** Stays in the page while empty, so that screen readers announce the text when it arrives. */
export function NoPlaceFound({ isShown }: { isShown: boolean }) {
  return (
    <div role="status">
      {isShown && (
        <p className="quiet">
          No place found. You can still use this name, and add a Google Maps link to the stay.
        </p>
      )}
    </div>
  );
}
