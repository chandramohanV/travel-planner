// Adding a stop at the end of a trip.
import { useState, type FormEvent } from 'react';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { NightsStepper } from '../components/NightsStepper';
import { BackLink, Page, PageTitle } from '../components/Page';
import { PlaceInput, type Destination } from '../components/PlaceInput';
import { SaveError } from '../components/SaveError';
import { deviceTimeZone } from '../state/timeZones';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';

export function AddStopScreen({ trip }: { trip: Trip }) {
  const navigate = useScreenNavigate();
  const { replaceTrip } = useTrips();
  const [destination, setDestination] = useState<Destination>({ name: '' });
  const [nights, setNights] = useState(1);
  const { busy, error, setError, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = destination.name.trim();
    if (!name) return setError({ code: 'invalid', message: 'Add at least one destination.' });
    const timeZone = destination.timeZone ?? trip.stops.at(-1)?.timeZone ?? deviceTimeZone();
    const { latitude = null, longitude = null } = destination;
    void save(
      () => api.addStop(trip.id, { name, nights, timeZone, latitude, longitude }),
      (changed) => {
        replaceTrip(changed);
        navigate(`/trips/${trip.id}`);
      },
    );
  }

  return (
    <Page title="Add a stop" header={<BackLink to={`/trips/${trip.id}`} label={trip.name} />}>
      <PageTitle>Add a stop</PageTitle>
      <form className="form" onSubmit={submit} noValidate>
        <PlaceInput
          label="Destination"
          placeholder="Add a destination"
          value={destination.name}
          onChange={(name) => setDestination({ name })}
          onPick={setDestination}
        />
        {destination.timeZone && <p className="quiet">Time zone: {destination.timeZone}</p>}
        <div className="inline-field">
          <span aria-hidden="true">Nights</span>
          <NightsStepper place={destination.name || 'the new stop'} nights={nights} onChange={setNights} />
        </div>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Add stop
        </button>
      </form>
    </Page>
  );
}
