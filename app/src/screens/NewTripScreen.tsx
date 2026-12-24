// Creating a trip: a start date and one or more destinations with their nights.
import { useState, type FormEvent } from 'react';
import { addDays, isDate, localDateTimeAt, scheduleStops } from '../../../shared/dates';
import { formatShortDay, formatShortWeekday, plural } from '../../../shared/format';
import type { InstructionList } from '../../../shared/lists';
import { MAX_LISTS_PER_STOP, MAX_STOPS } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { Icon } from '../components/Icon';
import { NightsStepper } from '../components/NightsStepper';
import { BackLink, Page, PageTitle } from '../components/Page';
import { PlaceInput, type Destination } from '../components/PlaceInput';
import { SaveError } from '../components/SaveError';
import { deviceTimeZone } from '../state/timeZones';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';
import { useLists } from '../state/useLists';

type DraftStop = {
  key: string;
  name: string;
  nights: number;
  timeZone: string;
  latitude: number | null;
  longitude: number | null;
  listIds: string[];
};

function asStop(destination: Destination, previous: DraftStop | undefined): DraftStop {
  const { name, timeZone, latitude = null, longitude = null } = destination;
  return {
    key: crypto.randomUUID(),
    name: name.trim(),
    nights: 1,
    timeZone: timeZone ?? previous?.timeZone ?? deviceTimeZone(),
    latitude,
    longitude,
    listIds: [],
  };
}

function summarise(startDate: string, stops: readonly DraftStop[]): string {
  const [first] = stops;
  if (!first) return 'Add your first destination';
  const nights = stops.reduce((sum, stop) => sum + stop.nights, 0);
  const place = stops.length === 1 ? first.name : plural(stops.length, 'stop');
  const home = isDate(startDate) ? `, home on ${formatShortWeekday(addDays(startDate, nights))}` : '';
  return `${place}, ${plural(nights, 'night')}${home}`;
}

type ListChoiceProps = {
  lists: InstructionList[] | null;
  place: string;
  chosen: string[];
  onChange: (listIds: string[]) => void;
};

function ListChoice({ lists, place, chosen, onChange }: ListChoiceProps) {
  if (!lists?.length) return null;
  return (
    <fieldset className="draft-stop__lists">
      <legend>
        Add saved lists<span className="visually-hidden"> to {place}</span>
      </legend>
      {lists.map((list) => (
        <label key={list.id}>
          <input
            type="checkbox"
            checked={chosen.includes(list.id)}
            disabled={!chosen.includes(list.id) && chosen.length >= MAX_LISTS_PER_STOP}
            onChange={(event) =>
              onChange(event.target.checked ? [...chosen, list.id] : chosen.filter((id) => id !== list.id))
            }
          />
          <span>{list.name}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function NewTripScreen() {
  const navigate = useScreenNavigate();
  const { replaceTrip } = useTrips();
  const [startDate, setStartDate] = useState(() =>
    localDateTimeAt(new Date(), deviceTimeZone()).slice(0, 10),
  );
  const [stops, setStops] = useState<DraftStop[]>([]);
  const [draft, setDraft] = useState('');
  const { busy, error, setError, save } = useSave();
  const { lists } = useLists();
  const schedule = isDate(startDate) ? scheduleStops(startDate, stops) : [];
  // A name that was typed but not added yet still counts, so it is never silently lost.
  const allStops =
    draft.trim() && stops.length < MAX_STOPS ? [...stops, asStop({ name: draft }, stops.at(-1))] : stops;

  function add(destination: Destination) {
    if (!destination.name.trim() || stops.length >= MAX_STOPS) return;
    setStops([...stops, asStop(destination, stops.at(-1))]);
    setDraft('');
    setError(null);
  }

  function change(key: string, changes: Partial<DraftStop>) {
    setStops((current) => current.map((stop) => (stop.key === key ? { ...stop, ...changes } : stop)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = (message: string) => setError({ code: 'invalid', message });
    if (!isDate(startDate)) return invalid('Choose the day you are leaving.');
    if (allStops.length === 0) return invalid('Add at least one destination.');
    const trip = {
      startDate,
      stops: allStops.map(({ name, nights, timeZone, latitude, longitude, listIds }) => ({
        name,
        nights,
        timeZone,
        latitude,
        longitude,
        listIds,
      })),
    };
    void save(
      () => api.createTrip(trip),
      (created) => {
        replaceTrip(created);
        navigate(`/trips/${created.id}`);
      },
    );
  }

  const footer = (
    <footer className="bar bar--summary">
      <p className="bar__summary">{summarise(startDate, allStops)}</p>
      <SaveError error={error} />
      <button type="submit" form="new-trip" className="button" disabled={busy}>
        Create trip
      </button>
    </footer>
  );

  return (
    <Page title="New trip" header={<BackLink to="/" label="Trips" />} footer={footer}>
      <PageTitle>Where are you going?</PageTitle>
      <form id="new-trip" className="form" onSubmit={submit} noValidate>
        <label className="inline-field">
          Leaving on
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <div className="group">
          <ul className="list group">
            {stops.map((stop, index) => {
              const dates = schedule[index];
              return (
                <li key={stop.key} className="card draft-stop">
                  <div className="draft-stop__text">
                    <h2 className="draft-stop__name">{stop.name}</h2>
                    {dates && (
                      <p className="quiet">
                        {formatShortDay(dates.arrival)} to {formatShortDay(dates.departure)}
                      </p>
                    )}
                  </div>
                  <NightsStepper
                    place={stop.name}
                    nights={stop.nights}
                    onChange={(nights) => change(stop.key, { nights })}
                  />
                  <ListChoice
                    lists={lists}
                    place={stop.name}
                    chosen={stop.listIds}
                    onChange={(listIds) => change(stop.key, { listIds })}
                  />
                  <button
                    type="button"
                    className="icon-button quiet"
                    aria-label={`Remove ${stop.name}`}
                    onClick={() => setStops(stops.filter((other) => other.key !== stop.key))}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
          <PlaceInput
            label="Destination"
            placeholder="Add a destination"
            value={draft}
            onChange={setDraft}
            onPick={add}
            onAdd={() => add({ name: draft })}
          />
          <p className="quiet">One place is enough. You can add more stops at any time.</p>
        </div>
      </form>
    </Page>
  );
}
