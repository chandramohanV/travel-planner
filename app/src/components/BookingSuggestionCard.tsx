// One thing found in a booking email, to add to the trip or ignore. Nothing is saved before "Add".
import { useEffect, useId, useRef, useState } from 'react';
import type { BookingSuggestion } from '../../../shared/bookingImport';
import type { Transport, Trip } from '../../../shared/trip';
import type { Result } from '../api/client';
import { api } from '../api/endpoints';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';
import { modeWord, transportLine, whenLine } from './bookingWords';
import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './Field';
import { isPartlyFilled, PARTIAL_DATE_TIME } from './partialDateTime';
import { SaveError } from './SaveError';

type TransportSuggestion = Extract<BookingSuggestion, { kind: 'transport' }>;

const findTransport = (trip: Trip | undefined, { fromStopId, toStopId }: TransportSuggestion) =>
  trip?.transports.find((t) => t.fromStopId === fromStopId && t.toStopId === toStopId);

/** Searching the same email again finds what was added before. */
function isInTrip(trip: Trip, suggestion: BookingSuggestion, stopId: string): boolean {
  if (suggestion.kind === 'transport') {
    const found = findTransport(trip, suggestion);
    const { note, departsAt } = suggestion.transport;
    return found?.note === note && found.departsAt === departsAt;
  }
  const { text, at = null } = suggestion.instruction;
  const stop = trip.stops.find((other) => other.id === stopId);
  return stop?.instructions.some((item) => item.text === text && item.at === at) ?? false;
}

export function BookingSuggestionCard({ trip, suggestion }: { trip: Trip; suggestion: BookingSuggestion }) {
  const { replaceTrip } = useTrips();
  const headingId = useId();
  const [chosenStopId, setChosenStopId] = useState(() => {
    if (suggestion.kind !== 'instruction') return '';
    return suggestion.stopId ?? (trip.stops.length === 1 ? (trip.stops[0]?.id ?? '') : '');
  });
  const [time, setTime] = useState('');
  const [stopError, setStopError] = useState<string>();
  const [timeError, setTimeError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [replaced, setReplaced] = useState<Transport>();
  const timeInput = useRef<HTMLInputElement>(null);
  const outcomeNote = useRef<HTMLParagraphElement>(null);
  const { busy, error, setError, save } = useSave();

  useEffect(() => outcomeNote.current?.focus(), [outcome]);

  const stopName = (id: string) => trip.stops.find((stop) => stop.id === id)?.name ?? 'a removed stop';
  const isInstruction = suggestion.kind === 'instruction';
  const stopId = isInstruction ? chosenStopId : suggestion.toStopId;
  const title = isInstruction
    ? suggestion.instruction.text
    : `Journey from ${stopName(suggestion.fromStopId)} to ${stopName(suggestion.toStopId)}`;
  const detail = isInstruction ? suggestion.instruction.detail : suggestion.transport.note;
  const addLabel = isInstruction
    ? `Add to ${stopId ? stopName(stopId) : 'a stop'}`
    : `Add ${modeWord(suggestion.transport.mode)} to ${stopName(stopId)}`;
  const addedNote = isInstruction
    ? `Added to ${stopName(stopId)}.`
    : `Added ${modeWord(suggestion.transport.mode)} to ${stopName(stopId)}.`;
  const isAlreadyThere = isInTrip(trip, suggestion, stopId);
  const hasOtherTransport =
    !isAlreadyThere && !isInstruction && findTransport(trip, suggestion) !== undefined;

  function added(changed: Trip) {
    replaceTrip(changed);
    setReplaced(undefined);
    setOutcome(addedNote);
  }

  function saveTransport(found: TransportSuggestion) {
    const transport = { ...found.transport, departsAt: time || found.transport.departsAt };
    return api.saveTransport(trip.id, found.fromStopId, found.toStopId, transport);
  }

  /** Asks the server first, so that transport added elsewhere is never replaced without asking. */
  async function saveUnlessTaken(found: TransportSuggestion): Promise<Result<Trip | null>> {
    const latest = await api.trips();
    if (!latest.ok) return latest;
    const fresh = latest.data.trips.find((other) => other.id === trip.id);
    if (fresh) replaceTrip(fresh);
    const existing = findTransport(fresh, found);
    if (!existing) return saveTransport(found);
    setReplaced(existing);
    return { ok: true, data: null };
  }

  function add() {
    const isMissingStop = stopId === '';
    const isPartial = isPartlyFilled(timeInput.current);
    setStopError(isMissingStop ? 'Choose a stop first.' : undefined);
    setTimeError(isPartial ? PARTIAL_DATE_TIME : undefined);
    if (isMissingStop || isPartial) return;
    if (suggestion.kind === 'transport') {
      void save(
        () => saveUnlessTaken(suggestion),
        (changed) => {
          if (changed) added(changed);
        },
      );
      return;
    }
    const instruction = { ...suggestion.instruction, at: time || suggestion.instruction.at };
    void save(() => api.addInstruction(trip.id, stopId, instruction), added);
  }

  function cancelReplace() {
    setError(null);
    setReplaced(undefined);
  }

  return (
    <li className="card booking-card">
      <h3 id={headingId} className="booking-card__title">
        {title}
      </h3>
      <p>{whenLine(suggestion)}</p>
      {detail && <p className="quiet">{detail}</p>}
      {outcome ? (
        <p className="booking-card__outcome" role="status" tabIndex={-1} ref={outcomeNote}>
          {outcome}
        </p>
      ) : (
        <>
          {suggestion.outsideTrip && <p className="booking-card__warning">This date is outside your trip.</p>}
          {isAlreadyThere && <p className="booking-card__warning">Already in this trip.</p>}
          {hasOtherTransport && (
            <p className="booking-card__warning">
              There is already transport here. You are asked before it is replaced.
            </p>
          )}
          {suggestion.kind === 'instruction' && suggestion.stopId === null && trip.stops.length > 1 && (
            <Field label="Which stop?" error={stopError}>
              {(props) => (
                <select {...props} value={chosenStopId} onChange={(e) => setChosenStopId(e.target.value)}>
                  <option value="">Choose a stop</option>
                  {trip.stops.map((stop) => (
                    <option key={stop.id} value={stop.id}>
                      {stop.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {suggestion.checkTime && (
            <Field label="Date and time (optional)" hint="Check the time in your email." error={timeError}>
              {(props) => (
                <input
                  {...props}
                  type="datetime-local"
                  ref={timeInput}
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                />
              )}
            </Field>
          )}
          {!replaced && <SaveError error={error} />}
          <div className="button-pair">
            <button
              type="button"
              className="button"
              aria-describedby={headingId}
              disabled={busy}
              onClick={add}
            >
              {addLabel}
            </button>
            <button
              type="button"
              className="button button--secondary"
              aria-describedby={headingId}
              disabled={busy}
              onClick={() => setOutcome('Ignored.')}
            >
              Ignore
            </button>
          </div>
        </>
      )}
      {replaced && suggestion.kind === 'transport' && (
        <ConfirmDialog
          title="Replace the transport?"
          message={`Now: ${transportLine(replaced)}. It is replaced as a whole, with its note and ticket link.`}
          confirmLabel="Replace transport"
          busy={busy}
          error={error}
          onConfirm={() => void save(() => saveTransport(suggestion), added)}
          onCancel={cancelReplace}
        />
      )}
    </li>
  );
}
