// Signing out removes the saved trips, so it asks first when ticks would be lost with them.
import { useState } from 'react';
import { plural } from '../../../shared/format';
import { useTrips } from '../state/trips';
import { useCloseOnSignOut } from '../state/useCloseOnSignOut';
import { useSave } from '../state/useSave';
import { ConfirmDialog } from './ConfirmDialog';
import { SaveError } from './SaveError';

export function SignOutButton() {
  const { signOut, unsentTicks } = useTrips();
  const [isAsking, setIsAsking] = useState(false);
  const { busy, error, setError, save } = useSave();

  function close() {
    setIsAsking(false);
    setError(null);
  }
  useCloseOnSignOut(close);
  if (!signOut) return null;
  const leave = () => void save(signOut, close);

  return (
    <>
      <button
        type="button"
        className="text-link"
        onClick={() => (unsentTicks > 0 ? setIsAsking(true) : leave())}
      >
        Sign out
      </button>
      {!isAsking && <SaveError error={error} />}
      {isAsking && (
        <ConfirmDialog
          title="Sign out and lose ticks?"
          message={`Not yet sent to the server: ${plural(unsentTicks, 'tick')}. Signing out removes what was not sent.`}
          confirmLabel="Sign out anyway"
          busy={busy}
          error={error}
          onConfirm={leave}
          onCancel={close}
        />
      )}
    </>
  );
}
