// Lists at one stop: adding a saved one, or saving the stop's instructions as a new one.
import { useState, type FormEvent } from 'react';
import { plural } from '../../../shared/format';
import type { Stop, Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { Field } from '../components/Field';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { SpeechInput } from '../components/SpeechField';
import { useLists } from '../state/useLists';
import { useSave } from '../state/useSave';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';

type Saved = ReturnType<typeof useLists>;

function AddList({ trip, stop, saved }: { trip: Trip; stop: Stop; saved: Saved }) {
  const navigate = useScreenNavigate();
  const { replaceTrip } = useTrips();
  const { lists, error } = saved;
  const adding = useSave();

  function add(listId: string) {
    void adding.save(
      () => api.addList(trip.id, stop.id, listId),
      (changed) => {
        replaceTrip(changed);
        navigate(`/trips/${trip.id}/stops/${stop.id}`);
      },
    );
  }

  return (
    <section className="group">
      <h2 className="section-heading">Add a saved list</h2>
      <SaveError error={error ?? adding.error} />
      {lists?.length === 0 && <p className="quiet">You have no saved lists yet.</p>}
      {lists?.map((list) => (
        <button
          key={list.id}
          type="button"
          className="button button--secondary"
          disabled={adding.busy}
          onClick={() => add(list.id)}
        >
          Add {list.name}, {plural(list.items.length, 'instruction')}
        </button>
      ))}
    </section>
  );
}

function SaveAsList({ stop, onSaved }: { stop: Stop; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const { busy, error, setError, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError({ code: 'invalid', message: 'Give the list a name.' });
    const items = stop.instructions.map(({ text, detail, moment, mustKnow, mapUrl }) => ({
      text,
      detail,
      moment,
      mustKnow,
      mapUrl,
    }));
    void save(
      () => api.createList({ name: name.trim(), items }),
      (list) => {
        setSavedName(list.name);
        setName('');
        onSaved();
      },
    );
  }

  return (
    <section className="group">
      <h2 className="section-heading">Save as a list</h2>
      {stop.instructions.length === 0 ? (
        <p className="quiet">Add an instruction first.</p>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <Field label="List name">
            {(props) => (
              <SpeechInput
                {...props}
                maxLength={200}
                speechLabel="list name"
                value={name}
                onValue={setName}
              />
            )}
          </Field>
          <SaveError error={error} />
          <button type="submit" className="button" disabled={busy}>
            Save {plural(stop.instructions.length, 'instruction')} as a list
          </button>
          <p role="status">{savedName && `Saved as ${savedName}.`}</p>
        </form>
      )}
    </section>
  );
}

export function StopListsScreen({ trip, stop }: { trip: Trip; stop: Stop }) {
  const saved = useLists();
  return (
    <Page
      title={`Lists for ${stop.name}`}
      header={<BackLink to={`/trips/${trip.id}/stops/${stop.id}`} label={stop.name} />}
    >
      <PageTitle>Lists for {stop.name}</PageTitle>
      <AddList trip={trip} stop={stop} saved={saved} />
      <SaveAsList stop={stop} onSaved={() => void saved.load()} />
    </Page>
  );
}
