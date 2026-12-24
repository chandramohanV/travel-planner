// Says when there is no connection, and what is still waiting to be sent.
import { plural } from '../../../shared/format';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';

export function ConnectionNotice({ tickError }: { tickError: string | null }) {
  const { isOffline, unsentTicks } = useTrips();
  return (
    <>
      <div role="status">
        {isOffline && (
          <p className="notice">
            No connection. You can read and tick off; other changes need a connection.
            {unsentTicks > 0 && ` ${plural(unsentTicks, 'tick')} waiting to be sent.`}
          </p>
        )}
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
