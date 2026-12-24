// Adding or editing one instruction. Only the text is required.
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { isGoogleMapsUrl, NOT_A_MAPS_LINK } from '../../../shared/mapsLink';
import type { Instruction, Moment, Stop, Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { ActionBar } from '../components/BottomBar';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { DeleteButton } from '../components/DeleteButton';
import { Field } from '../components/Field';
import { MOMENT_LABELS } from '../components/labels';
import { Page, PageTitle } from '../components/Page';
import { isPartlyFilled, PARTIAL_DATE_TIME } from '../components/partialDateTime';
import { SaveError } from '../components/SaveError';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';

const TEXT_REQUIRED = 'Write what you need to remember.';

function initialValues(instruction: Instruction | undefined) {
  return {
    text: instruction?.text ?? '',
    detail: instruction?.detail ?? '',
    moment: instruction?.moment ?? ('arrival' as Moment),
    at: instruction?.at ?? '',
    mapUrl: instruction?.mapUrl ?? '',
    mustKnow: instruction?.mustKnow ?? false,
  };
}

type InstructionScreenProps = { trip: Trip; stop: Stop; instruction?: Instruction };

export function InstructionScreen({ trip, stop, instruction }: InstructionScreenProps) {
  const navigate = useScreenNavigate();
  const { access, replaceTrip } = useTrips();
  const mayDelete = access === 'owner' || instruction?.isMine === true;
  const [values, setValues] = useState(() => initialValues(instruction));
  const [errors, setErrors] = useState<{ text?: string; at?: string; mapUrl?: string }>({});
  const atInput = useRef<HTMLInputElement>(null);
  const { busy, error, save } = useSave();
  const stopPath = `/trips/${trip.id}/stops/${stop.id}`;
  const title = instruction ? 'Edit instruction' : `New instruction for ${stop.name}`;

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function done(changed: Trip) {
    replaceTrip(changed);
    navigate(stopPath);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = values.text.trim();
    const mapUrl = values.mapUrl.trim();
    const problems = {
      text: text ? undefined : TEXT_REQUIRED,
      at: isPartlyFilled(atInput.current) ? PARTIAL_DATE_TIME : undefined,
      mapUrl: mapUrl && !isGoogleMapsUrl(mapUrl) ? NOT_A_MAPS_LINK : undefined,
    };
    setErrors(problems);
    if (problems.text || problems.at || problems.mapUrl) return;
    const fields = {
      text,
      detail: values.detail.trim() || null,
      moment: values.moment,
      at: values.at || null,
      mustKnow: values.mustKnow,
      mapUrl: mapUrl || null,
    };
    void save(
      () =>
        instruction
          ? api.changeInstruction(trip.id, instruction.id, fields)
          : api.addInstruction(trip.id, stop.id, fields),
      done,
    );
  }

  return (
    <Page
      title={title}
      header={
        <Link className="header-link" to={stopPath}>
          Cancel
        </Link>
      }
      footer={
        <ActionBar>
          <SaveError error={error} />
          <button type="submit" form="instruction" className="button" disabled={busy}>
            Save instruction
          </button>
        </ActionBar>
      }
    >
      <PageTitle>{title}</PageTitle>
      <form id="instruction" className="form" onSubmit={submit} noValidate>
        <Field label="What do you need to remember?" error={errors.text}>
          {(props) => (
            <textarea
              {...props}
              className="textarea--main"
              rows={3}
              maxLength={500}
              required
              value={values.text}
              onChange={(event) => set('text', event.target.value)}
            />
          )}
        </Field>
        <ChoiceGroup
          legend="When do you need it?"
          choices={MOMENT_LABELS}
          value={values.moment}
          onChange={(moment) => set('moment', moment)}
        />
        <Field
          label="Google Maps link"
          hint="Shows as a Map button on this instruction"
          error={errors.mapUrl}
        >
          {(props) => (
            <input
              {...props}
              type="url"
              placeholder="Paste a link"
              maxLength={2000}
              value={values.mapUrl}
              onChange={(event) => set('mapUrl', event.target.value)}
            />
          )}
        </Field>
        <label className="switch-field">
          <span className="row__title">
            Must know
            <span className="row__note">Marked in red so you do not miss it</span>
          </span>
          <input
            type="checkbox"
            checked={values.mustKnow}
            onChange={(event) => set('mustKnow', event.target.checked)}
          />
        </label>
        <Field label="Detail (optional)">
          {(props) => (
            <textarea
              {...props}
              rows={2}
              maxLength={2000}
              value={values.detail}
              onChange={(event) => set('detail', event.target.value)}
            />
          )}
        </Field>
        <Field label="Date and time (optional)" error={errors.at}>
          {(props) => (
            <input
              {...props}
              type="datetime-local"
              ref={atInput}
              value={values.at}
              onChange={(event) => set('at', event.target.value)}
            />
          )}
        </Field>
      </form>
      {instruction && mayDelete && (
        <DeleteButton
          label="Delete instruction"
          title="Delete this instruction?"
          message={instruction.text}
          remove={() => api.deleteInstruction(trip.id, instruction.id)}
          onRemoved={done}
        />
      )}
    </Page>
  );
}
