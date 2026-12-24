// Planning a trip again: the same stops and instructions from a new start date.
import { useState, type FormEvent } from 'react';
import { isDate } from '../../../shared/dates';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { Field } from '../components/Field';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { SpeechInput } from '../components/SpeechField';
import { useSave } from '../state/useSave';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';

export function CopyTripScreen({ trip }: { trip: Trip }) {
  const navigate = useScreenNavigate();
  const { replaceTrip } = useTrips();
  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState('');
  const { busy, error, setError, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isDate(startDate)) {
      return setError({ code: 'invalid', message: 'Choose the day you are leaving.' });
    }
    void save(
      () => api.copyTrip(trip.id, { startDate, name: name.trim() || undefined }),
      (copy) => {
        replaceTrip(copy);
        navigate(`/trips/${copy.id}`);
      },
    );
  }

  return (
    <Page title={`Copy ${trip.name}`} header={<BackLink to={`/trips/${trip.id}`} label={trip.name} />}>
      <PageTitle>Copy trip</PageTitle>
      <p>
        The stops, instructions and transport are copied and move to the new dates. Not copied: ticks,
        attached files, ticket links and shared links. Transport is marked as not booked.
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Trip name">
          {(props) => (
            <SpeechInput {...props} maxLength={200} speechLabel="trip name" value={name} onValue={setName} />
          )}
        </Field>
        <Field label="Leaving on">
          {(props) => (
            <input
              {...props}
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Copy trip
        </button>
      </form>
    </Page>
  );
}
