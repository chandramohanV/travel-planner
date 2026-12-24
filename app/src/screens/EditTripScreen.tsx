// Renaming a trip, moving its start date, or deleting it.
import { SpeechInput } from '../components/SpeechField';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { isDate } from '../../../shared/dates';
import { plural } from '../../../shared/format';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { DeleteButton } from '../components/DeleteButton';
import { Field } from '../components/Field';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';

function deletionWarning(trip: Trip): string {
  const instructions = trip.stops.reduce((sum, stop) => sum + stop.instructions.length, 0);
  return `This deletes ${plural(trip.stops.length, 'stop')} and ${plural(instructions, 'instruction')}. You cannot undo this.`;
}

export function EditTripScreen({ trip }: { trip: Trip }) {
  const navigate = useScreenNavigate();
  const { replaceTrip, removeTrip } = useTrips();
  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [errors, setErrors] = useState<{ name?: string; startDate?: string }>({});
  const { busy, error, save } = useSave();
  const tripPath = `/trips/${trip.id}`;

  function submit(event: FormEvent) {
    event.preventDefault();
    const problems = {
      name: name.trim() ? undefined : 'Fill in this field.',
      startDate: isDate(startDate) ? undefined : 'Use a real date.',
    };
    setErrors(problems);
    if (problems.name || problems.startDate) return;
    void save(
      () => api.changeTrip(trip.id, { name: name.trim(), startDate }),
      (changed) => {
        replaceTrip(changed);
        navigate(tripPath);
      },
    );
  }

  return (
    <Page title={`Edit ${trip.name}`} header={<BackLink to={tripPath} label={trip.name} />}>
      <PageTitle>Edit trip</PageTitle>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Trip name" error={errors.name}>
          {(props) => (
            <SpeechInput
              {...props}
              type="text"
              maxLength={200}
              value={name}
              speechLabel="trip name"
              onValue={setName}
            />
          )}
        </Field>
        <Field label="Leaving on" error={errors.startDate}>
          {(props) => (
            <input {...props} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Save trip
        </button>
      </form>
      <Link className="text-link" to={`${tripPath}/copy`}>
        Copy trip
      </Link>
      <DeleteButton
        label="Delete trip"
        title={`Delete ${trip.name}?`}
        message={deletionWarning(trip)}
        remove={() => api.deleteTrip(trip.id)}
        onRemoved={() => {
          navigate('/');
          removeTrip(trip.id);
        }}
      />
    </Page>
  );
}
