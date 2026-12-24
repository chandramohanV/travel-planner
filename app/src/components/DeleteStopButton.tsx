// Deletes a stop. The server says what would be lost, so the warning is never out of date.
import { useState } from 'react';
import type { Stop, Trip } from '../../../shared/trip';
import { stopLosses } from '../../../shared/tripView';
import type { Result } from '../api/client';
import { api } from '../api/endpoints';
import { useCloseOnSignOut } from '../state/useCloseOnSignOut';
import { useSave } from '../state/useSave';
import { ConfirmDialog } from './ConfirmDialog';
import { SaveError } from './SaveError';

type Outcome = { deleted: Trip } | { warning: string };
/** `warning` is the server's account of what goes with the stop; without one the stop looks empty. */
type Question = { warning: string | null };

async function attemptDelete(tripId: string, stopId: string, isConfirmed: boolean): Promise<Result<Outcome>> {
  const result = await api.deleteStop(tripId, stopId, isConfirmed);
  if (result.ok) return { ok: true, data: { deleted: result.data } };
  if (result.error.code !== 'needs_confirmation') return result;
  return { ok: true, data: { warning: result.error.message } };
}

type DeleteStopButtonProps = { trip: Trip; stop: Stop; onDeleted: (trip: Trip) => void };

export function DeleteStopButton({ trip, stop, onDeleted }: DeleteStopButtonProps) {
  const [question, setQuestion] = useState<Question | null>(null);
  const { busy, error, setError, save } = useSave();

  function close() {
    setQuestion(null);
    setError(null);
  }
  useCloseOnSignOut(close);

  function remove(isConfirmed: boolean) {
    void save(
      () => attemptDelete(trip.id, stop.id, isConfirmed),
      (outcome) => {
        if ('deleted' in outcome) onDeleted(outcome.deleted);
        else setQuestion({ warning: outcome.warning });
      },
    );
  }

  function start() {
    const { instructions, transports } = stopLosses(trip, stop.id);
    if (instructions + transports === 0) setQuestion({ warning: null });
    else remove(false);
  }

  return (
    <>
      <button type="button" className="button button--quiet-danger" onClick={start}>
        Delete stop
      </button>
      {!question && <SaveError error={error} />}
      {question && (
        <ConfirmDialog
          title={`Delete ${stop.name}?`}
          message={question.warning ?? `${stop.name} is removed from the route.`}
          confirmLabel="Delete stop"
          busy={busy}
          error={error}
          onConfirm={() => remove(question.warning !== null)}
          onCancel={close}
        />
      )}
    </>
  );
}
