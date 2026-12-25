// Adding or editing one instruction. Only the text is required.
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { isGoogleMapsUrl, NOT_A_MAPS_LINK } from '../../../shared/mapsLink';
import type { ReminderKind } from '../../../shared/reminders';
import type { Instruction, Moment, Stop, Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { saveInstruction } from '../state/saveInstruction';
import { Attachments, type Upload } from '../components/Attachments';
import { ActionBar } from '../components/BottomBar';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { DeleteButton } from '../components/DeleteButton';
import { Field } from '../components/Field';
import { MOMENT_LABELS } from '../components/labels';
import { Page, PageTitle } from '../components/Page';
import { isPartlyFilled, PARTIAL_DATE_TIME } from '../components/partialDateTime';
import { reminderProblem, ReminderFields } from '../components/ReminderFields';
import { SaveError } from '../components/SaveError';
import { SpeechTextarea } from '../components/SpeechField';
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
    remindKind: instruction?.reminder?.kind ?? ('none' as ReminderKind),
    remindAt: instruction?.reminder?.at ?? '',
  };
}

type Errors = { text?: string; at?: string; mapUrl?: string; remindAt?: string };

type InstructionScreenProps = { trip: Trip; stop: Stop; instruction?: Instruction };

export function InstructionScreen({ trip, stop, instruction: opened }: InstructionScreenProps) {
  /** A new instruction that was saved while a later step failed is edited from then on. */
  const [addedId, setAddedId] = useState<string | null>(null);
  const instruction = opened ?? stop.instructions.find((item) => item.id === addedId);
  const instructionId = opened?.id ?? addedId;
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState<Upload | null>(null);
  const navigate = useScreenNavigate();
  const { access, replaceTrip } = useTrips();
  const mayDelete = access === 'owner' || instruction?.isMine === true;
  const [values, setValues] = useState(() => initialValues(opened));
  const [errors, setErrors] = useState<Errors>({});
  const remindInput = useRef<HTMLInputElement>(null);
  const atInput = useRef<HTMLInputElement>(null);
  const { busy, error, save } = useSave();
  const stopPath = `/trips/${trip.id}/stops/${stop.id}`;
  const title = opened ? 'Edit instruction' : `New instruction for ${stop.name}`;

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
      remindAt: reminderProblem(values.remindKind, values.remindAt, remindInput.current),
    };
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) return;
    const fields = {
      text,
      detail: values.detail.trim() || null,
      moment: values.moment,
      at: values.at || null,
      mustKnow: values.mustKnow,
      mapUrl: mapUrl || null,
    };
    const reminder = { kind: values.remindKind, at: values.remindKind === 'at' ? values.remindAt : null };
    const before = instruction?.reminder ?? { kind: 'none', at: null };
    const isReminderChanged = reminder.kind !== before.kind || reminder.at !== before.at;
    const job = {
      tripId: trip.id,
      stopId: stop.id,
      instructionId,
      knownIds: stop.instructions.map((item) => item.id),
      fields,
      reminder: access === 'owner' && isReminderChanged ? reminder : null,
      files,
    };
    const progress = {
      onSaved: (changed: Trip, id: string) => {
        replaceTrip(changed);
        setAddedId(id);
      },
      onSending: (file: File, share: number) => setSending({ name: file.name, share }),
      onSent: (file: File, changed: Trip) => {
        replaceTrip(changed);
        setFiles((current) => current.filter((other) => other !== file));
      },
    };
    void save(() => saveInstruction(job, progress).finally(() => setSending(null)), done);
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
            <SpeechTextarea
              {...props}
              className="textarea--main"
              rows={3}
              maxLength={500}
              required
              speechLabel="instruction"
              value={values.text}
              onValue={(value) => set('text', value)}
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
            <SpeechTextarea
              {...props}
              rows={2}
              maxLength={2000}
              speechLabel="detail"
              value={values.detail}
              onValue={(value) => set('detail', value)}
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
        {access === 'owner' && (
          <ReminderFields
            kind={values.remindKind}
            at={values.remindAt}
            error={errors.remindAt}
            input={remindInput}
            onKind={(kind) => set('remindKind', kind)}
            onAt={(at) => set('remindAt', at)}
          />
        )}
      </form>
      <Attachments
        tripId={trip.id}
        title={instruction?.text ?? ''}
        saved={instruction?.attachments ?? []}
        chosen={files}
        onChoose={setFiles}
        onDeleted={replaceTrip}
        sending={sending}
      />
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
