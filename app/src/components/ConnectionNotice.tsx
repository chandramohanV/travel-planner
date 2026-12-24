// Says when there is no connection, and what is still waiting to be sent.
import { useEffect, useState } from 'react';
import { plural } from '../../../shared/format';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';

/** A tick on a good connection is sent within this, and a notice flashing by would move the boxes. */
const SENDING_TIME_MS = 1000;

/** True once something has been true for longer than sending normally takes. */
function useLasting(isWaiting: boolean): boolean {
  const [isLasting, setIsLasting] = useState(false);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsLasting(true), SENDING_TIME_MS);
    return () => {
      clearTimeout(timer);
      setIsLasting(false);
    };
  }, [isWaiting]);
  return isLasting;
}

export function ConnectionNotice({ tickError }: { tickError: string | null }) {
  const { access, isOffline, unsentTicks } = useTrips();
  const whatWorks =
    access === 'view'
      ? 'You can still read the trip.'
      : 'You can read and tick off; other changes need a connection.';
  const isLateToSend = useLasting(unsentTicks > 0);
  const waiting = `${plural(unsentTicks, 'tick')} waiting to be sent.`;
  return (
    <>
      <div role="status">
        {isOffline && (
          <p className="notice">
            No connection. {whatWorks}
            {unsentTicks > 0 && ` ${waiting}`}
          </p>
        )}
        {!isOffline && isLateToSend && <p className="notice">{waiting}</p>}
      </div>
      {tickError && (
        <p className="notice alert" role="alert">
          <Icon name="alert" size={20} />
          <span>{tickError}</span>
        </p>
      )}
    </>
  );
}
