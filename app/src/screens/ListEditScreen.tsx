// Changing a saved list: its name and the instructions in it.
import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { listSchema, type InstructionList, type ListItem } from '../../../shared/lists';
import { MOMENTS } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { Field } from '../components/Field';
import { MOMENT_LABELS } from '../components/labels';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { SpeechInput, SpeechTextarea } from '../components/SpeechField';
import { useLists } from '../state/useLists';
import { useSave } from '../state/useSave';
import { useScreenNavigate } from '../state/useScreenNavigate';

type DraftItem = ListItem & { key: string };

const draft = (item: ListItem): DraftItem => ({ ...item, key: crypto.randomUUID() });
const EMPTY_ITEM: ListItem = { text: '', detail: null, moment: 'arrival', mustKnow: false, mapUrl: null };

type ItemFieldsProps = {
  item: DraftItem;
  number: number;
  onChange: (changes: Partial<ListItem>) => void;
  onRemove: () => void;
};

function ItemFields({ item, number, onChange, onRemove }: ItemFieldsProps) {
  return (
    <fieldset className="card list-item">
      <legend className="visually-hidden">Instruction {number}</legend>
      <Field label="What to remember">
        {(props) => (
          <SpeechTextarea
            {...props}
            rows={2}
            maxLength={500}
            speechLabel={`instruction ${number}`}
            value={item.text}
            onValue={(text) => onChange({ text })}
          />
        )}
      </Field>
      <Field label="Detail (optional)">
        {(props) => (
          <SpeechTextarea
            {...props}
            rows={1}
            maxLength={2000}
            speechLabel={`detail ${number}`}
            value={item.detail ?? ''}
            onValue={(detail) => onChange({ detail: detail || null })}
          />
        )}
      </Field>
      <Field label="When">
        {(props) => (
          <select
            {...props}
            value={item.moment}
            onChange={(event) =>
              onChange({ moment: MOMENTS.find((moment) => moment === event.target.value) ?? 'arrival' })
            }
          >
            {MOMENTS.map((moment) => (
              <option key={moment} value={moment}>
                {MOMENT_LABELS[moment]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <label className="switch-field">
        <span className="row__title">Must know</span>
        <input
          type="checkbox"
          checked={item.mustKnow}
          onChange={(event) => onChange({ mustKnow: event.target.checked })}
        />
      </label>
      <button type="button" className="text-link" onClick={onRemove}>
        Remove<span className="visually-hidden"> instruction {number}</span>
      </button>
    </fieldset>
  );
}

function ListForm({ list }: { list: InstructionList }) {
  const navigate = useScreenNavigate();
  const [name, setName] = useState(list.name);
  const [items, setItems] = useState(() => list.items.map(draft));
  const { busy, error, setError, save } = useSave();

  function change(key: string, changes: Partial<ListItem>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...changes } : item)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = listSchema.safeParse({ name, items });
    if (!input.success) {
      const message = input.error.issues[0]?.message ?? 'Check the list.';
      return setError({ code: 'invalid', message });
    }
    void save(
      () => api.changeList(list.id, input.data),
      () => navigate('/lists'),
    );
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <Field label="List name">
        {(props) => (
          <SpeechInput {...props} maxLength={200} speechLabel="list name" value={name} onValue={setName} />
        )}
      </Field>
      {items.map((item, index) => (
        <ItemFields
          key={item.key}
          item={item}
          number={index + 1}
          onChange={(changes) => change(item.key, changes)}
          onRemove={() => setItems(items.filter((other) => other.key !== item.key))}
        />
      ))}
      <button
        type="button"
        className="button button--secondary"
        onClick={() => setItems([...items, draft(EMPTY_ITEM)])}
      >
        Add to the list
      </button>
      <SaveError error={error} />
      <button type="submit" className="button" disabled={busy}>
        Save list
      </button>
    </form>
  );
}

export function ListEditScreen() {
  const { listId } = useParams();
  const { lists, error } = useLists();
  const list = lists?.find((candidate) => candidate.id === listId);
  return (
    <Page title="Edit list" header={<BackLink to="/lists" label="Saved lists" />}>
      <PageTitle>Edit list</PageTitle>
      <SaveError error={error} />
      {lists && !list && <p>This list no longer exists.</p>}
      {list && <ListForm list={list} />}
    </Page>
  );
}
