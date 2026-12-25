// Changing one stop: name, nights, time zone, place to stay, its place in the route, or removing it.
import { SpeechInput, SpeechTextarea } from '../components/SpeechField';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { isGoogleMapsUrl, NOT_A_MAPS_LINK } from '../../../shared/mapsLink';
import { spokenNumber } from '../../../shared/onTheRoad';
import { MAX_EMERGENCY_NUMBER_LENGTH, type Stop, type Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { DeleteStopButton } from '../components/DeleteStopButton';
import { Field } from '../components/Field';
import { NightsStepper } from '../components/NightsStepper';
import { PlaceInput, type Destination } from '../components/PlaceInput';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { SetLocation } from '../components/SetLocation';
import { timeZoneChoices } from '../state/timeZones';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useMoveStop } from '../state/useMoveStop';
import { useSave } from '../state/useSave';

const SPOKEN_NUMBER = {
  read: spokenNumber,
  refusal: 'That did not sound like a telephone number. Nothing was changed.',
};

function MoveButtons({ trip, stop }: { trip: Trip; stop: Stop }) {
  const { moveStop, busy, error, announcement } = useMoveStop(trip);
  const index = trip.stops.findIndex((s) => s.id === stop.id);

  return (
    <section className="group">
      <h2 className="group__title">
        Stop {index + 1} of {trip.stops.length}
      </h2>
      <div className="button-pair">
        <button
          type="button"
          className="button button--secondary"
          aria-disabled={busy || index === 0}
          onClick={() => moveStop(index, index - 1)}
        >
          Move up
        </button>
        <button
          type="button"
          className="button button--secondary"
          aria-disabled={busy || index === trip.stops.length - 1}
          onClick={() => moveStop(index, index + 1)}
        >
          Move down
        </button>
      </div>
      <SaveError error={error} />
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

/** A new name is another town: without a place picked for it, the old location would be wrong. */
function locationChange(name: string, stop: Stop, picked: Destination | null) {
  if (picked) return { latitude: picked.latitude ?? null, longitude: picked.longitude ?? null };
  return name === stop.name ? {} : { latitude: null, longitude: null };
}

export function EditStopScreen({ trip, stop }: { trip: Trip; stop: Stop }) {
  const navigate = useScreenNavigate();
  const { access, replaceTrip } = useTrips();
  const isOwner = access === 'owner';
  const [values, setValues] = useState({
    name: stop.name,
    nights: stop.nights,
    timeZone: stop.timeZone,
    stayName: stop.stayName ?? '',
    stayNote: stop.stayNote ?? '',
    stayMapUrl: stop.stayMapUrl ?? '',
    emergencyNumber: stop.emergencyNumber ?? '',
  });
  const [errors, setErrors] = useState<{ name?: string; stayMapUrl?: string }>({});
  const { busy, error, save } = useSave();
  const [picked, setPicked] = useState<Destination | null>(null);
  const isOneStop = trip.stops.length === 1;
  const stopPath = isOneStop ? `/trips/${trip.id}` : `/trips/${trip.id}/stops/${stop.id}`;

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = values.name.trim();
    const stayMapUrl = values.stayMapUrl.trim();
    const problems = {
      name: name ? undefined : 'Fill in this field.',
      stayMapUrl: stayMapUrl && !isGoogleMapsUrl(stayMapUrl) ? NOT_A_MAPS_LINK : undefined,
    };
    setErrors(problems);
    if (problems.name || problems.stayMapUrl) return;
    const changes = {
      name,
      ...locationChange(name, stop, picked),
      nights: values.nights,
      timeZone: values.timeZone,
      stayName: values.stayName.trim() || null,
      stayNote: values.stayNote.trim() || null,
      stayMapUrl: stayMapUrl || null,
      emergencyNumber: values.emergencyNumber.trim() || null,
    };
    void save(
      () => api.changeStop(trip.id, stop.id, changes),
      (changed) => {
        replaceTrip(changed);
        navigate(stopPath);
      },
    );
  }

  return (
    <Page title={`Edit ${stop.name}`} header={<BackLink to={stopPath} label={stop.name} />}>
      <PageTitle>Edit {stop.name}</PageTitle>
      <form className="form" onSubmit={submit} noValidate>
        <div className="field">
          <span aria-hidden="true">Destination</span>
          <PlaceInput
            label="Destination"
            placeholder="Destination"
            value={values.name}
            isLookingUp={values.name !== stop.name && !picked}
            onChange={(name) => {
              setPicked(null);
              set('name', name);
            }}
            onPick={(place) => {
              setPicked(place);
              setValues((current) => ({
                ...current,
                name: place.name,
                timeZone: place.timeZone ?? current.timeZone,
              }));
            }}
          />
          {errors.name && (
            <p className="field__error" role="alert">
              {errors.name}
            </p>
          )}
        </div>
        <SetLocation trip={trip} stop={stop} />
        <div className="inline-field">
          <span aria-hidden="true">Nights</span>
          <NightsStepper place={stop.name} nights={values.nights} onChange={(n) => set('nights', n)} />
        </div>
        <Field label="Time zone">
          {(props) => (
            <select {...props} value={values.timeZone} onChange={(e) => set('timeZone', e.target.value)}>
              {timeZoneChoices(values.timeZone).map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Place to stay (optional)">
          {(props) => (
            <SpeechInput
              {...props}
              type="text"
              maxLength={200}
              value={values.stayName}
              speechLabel="place to stay"
              onValue={(value) => set('stayName', value)}
            />
          )}
        </Field>
        <Field label="Note about the stay (optional)">
          {(props) => (
            <SpeechTextarea
              {...props}
              rows={2}
              maxLength={2000}
              value={values.stayNote}
              speechLabel="note about the stay"
              onValue={(value) => set('stayNote', value)}
            />
          )}
        </Field>
        <Field label="Google Maps link of the stay (optional)" error={errors.stayMapUrl}>
          {(props) => (
            <input
              {...props}
              type="url"
              placeholder="Paste a link"
              maxLength={2000}
              value={values.stayMapUrl}
              onChange={(event) => set('stayMapUrl', event.target.value)}
            />
          )}
        </Field>
        <Field label="Emergency number (optional)">
          {(props) => (
            <SpeechInput
              {...props}
              type="tel"
              placeholder="For example 112"
              maxLength={MAX_EMERGENCY_NUMBER_LENGTH}
              value={values.emergencyNumber}
              speechLabel="emergency number"
              heardAs={SPOKEN_NUMBER}
              replaces
              onValue={(value) => set('emergencyNumber', value)}
            />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Save stop
        </button>
      </form>
      {!isOneStop && <MoveButtons trip={trip} stop={stop} />}
      {isOwner && isOneStop && (
        <Link className="text-link" to={`/trips/${trip.id}/edit`}>
          Edit or delete the trip
        </Link>
      )}
      {isOwner && !isOneStop && (
        <DeleteStopButton
          trip={trip}
          stop={stop}
          onDeleted={(changed) => {
            navigate(`/trips/${trip.id}`);
            replaceTrip(changed);
          }}
        />
      )}
    </Page>
  );
}
