// Adding, editing or removing the transport from one stop to another.
import { SpeechTextarea } from '../components/SpeechField';
import { useRef, useState, type FormEvent } from 'react';
import { TRANSPORT_MODES, type Stop, type TransportMode, type Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { DeleteButton } from '../components/DeleteButton';
import { Field } from '../components/Field';
import { MODE_LABELS } from '../components/labels';
import { BackLink, Page, PageTitle } from '../components/Page';
import { isPartlyFilled, PARTIAL_DATE_TIME } from '../components/partialDateTime';
import { SaveError } from '../components/SaveError';
import { useScreenNavigate } from '../state/useScreenNavigate';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';

const TICKET_NEEDS_HTTPS = 'Use a link that starts with https.';

export function TransportScreen({ trip, from, to }: { trip: Trip; from: Stop; to: Stop }) {
  const navigate = useScreenNavigate();
  const { access, replaceTrip } = useTrips();
  const transport = trip.transports.find((t) => t.fromStopId === from.id && t.toStopId === to.id);
  const [values, setValues] = useState({
    mode: transport?.mode ?? ('train' as TransportMode),
    departsAt: transport?.departsAt ?? '',
    booked: transport?.booked ?? false,
    note: transport?.note ?? '',
    ticketUrl: transport?.ticketUrl ?? '',
  });
  const [ticketError, setTicketError] = useState<string>();
  const [departsError, setDepartsError] = useState<string>();
  const departsInput = useRef<HTMLInputElement>(null);
  const { busy, error, save } = useSave();
  const tripPath = `/trips/${trip.id}`;
  const title = `${from.name} to ${to.name}`;

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function done(changed: Trip) {
    replaceTrip(changed);
    navigate(tripPath);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const ticketUrl = values.ticketUrl.trim();
    const isBadTicket = ticketUrl !== '' && !(URL.canParse(ticketUrl) && ticketUrl.startsWith('https://'));
    setTicketError(isBadTicket ? TICKET_NEEDS_HTTPS : undefined);
    const isPartial = isPartlyFilled(departsInput.current);
    setDepartsError(isPartial ? PARTIAL_DATE_TIME : undefined);
    if (isBadTicket || isPartial) return;
    const input = {
      mode: values.mode,
      departsAt: values.departsAt || null,
      booked: values.booked,
      note: values.note.trim() || null,
      ticketUrl: ticketUrl || null,
    };
    void save(() => api.saveTransport(trip.id, from.id, to.id, input), done);
  }

  return (
    <Page title={title} header={<BackLink to={tripPath} label={trip.name} />}>
      <PageTitle>{title}</PageTitle>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="How you travel">
          {(props) => (
            <select
              {...props}
              value={values.mode}
              onChange={(e) => set('mode', e.target.value as TransportMode)}
            >
              {TRANSPORT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Leaves on (optional)" error={departsError}>
          {(props) => (
            <input
              {...props}
              type="datetime-local"
              ref={departsInput}
              value={values.departsAt}
              onChange={(event) => set('departsAt', event.target.value)}
            />
          )}
        </Field>
        <label className="switch-field">
          <span className="row__title">Booked</span>
          <input type="checkbox" checked={values.booked} onChange={(e) => set('booked', e.target.checked)} />
        </label>
        <Field label="Note (optional)">
          {(props) => (
            <SpeechTextarea
              {...props}
              rows={2}
              maxLength={2000}
              value={values.note}
              speechLabel="transport note"
              onValue={(value) => set('note', value)}
            />
          )}
        </Field>
        <Field label="Ticket link (optional)" error={ticketError}>
          {(props) => (
            <input
              {...props}
              type="url"
              placeholder="Paste a link"
              maxLength={2000}
              value={values.ticketUrl}
              onChange={(event) => set('ticketUrl', event.target.value)}
            />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Save transport
        </button>
      </form>
      {access === 'owner' && transport && (
        <DeleteButton
          label="Delete transport"
          title="Delete this transport?"
          message={`The journey from ${from.name} to ${to.name} is removed from the trip.`}
          remove={() => api.deleteTransport(trip.id, from.id, to.id)}
          onRemoved={done}
        />
      )}
    </Page>
  );
}
