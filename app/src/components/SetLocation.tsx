// Puts a stop on the map by picking it from the place lookup.
import { useState } from 'react';
import { locationOf } from '../../../shared/directions';
import type { Stop, Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { usePlaces } from '../state/usePlaces';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';
import { NoPlaceFound, PlaceCredit } from './PlaceNotes';
import { SaveError } from './SaveError';

function Matches({ trip, stop, onSaved }: { trip: Trip; stop: Stop; onSaved: () => void }) {
  const { replaceTrip } = useTrips();
  const found = usePlaces(stop.name);
  const places = (found ?? []).filter((place) => place.latitude !== null);
  const { busy, error, save } = useSave();
  return (
    <>
      {found === null && (
        <p className="quiet" role="status">
          Looking for {stop.name}. If nothing appears, check the name of the stop.
        </p>
      )}
      <NoPlaceFound isShown={found !== null && places.length === 0} />
      <ul className="list matches" aria-label={`Places called ${stop.name}`}>
        {places.map(({ name, region, country, latitude, longitude }) => (
          <li key={`${latitude},${longitude}`}>
            <button
              type="button"
              className="match"
              disabled={busy}
              onClick={() =>
                void save(
                  () => api.changeStop(trip.id, stop.id, { latitude, longitude }),
                  (changed) => {
                    replaceTrip(changed);
                    onSaved();
                  },
                )
              }
            >
              <span className="row__title">{name}</span>
              <span className="row__note">{[region, country].filter(Boolean).join(', ')}</span>
            </button>
          </li>
        ))}
      </ul>
      {places.length > 0 && <PlaceCredit />}
      <SaveError error={error} />
    </>
  );
}

export function SetLocation({ trip, stop }: { trip: Trip; stop: Stop }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className="text-link"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        {locationOf(stop) ? 'Change location' : 'Set location'}
        <span className="visually-hidden"> of {stop.name}</span>
      </button>
      {isOpen && <Matches trip={trip} stop={stop} onSaved={() => setIsOpen(false)} />}
    </div>
  );
}
