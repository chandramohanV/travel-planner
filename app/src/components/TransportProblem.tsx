// A booking that the route has moved away from. It stays until the owner edits or deletes it.
import { Link } from 'react-router';
import { formatDateTime } from '../../../shared/format';
import type { Transport, Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { useTrips } from '../state/trips';
import { DeleteButton } from './DeleteButton';
import { Icon } from './Icon';
import { MODE_LABELS } from './labels';
import { TicketLink, transportPath } from './TransportLink';

export function TransportProblem({ trip, transport }: { trip: Trip; transport: Transport }) {
  const { access, replaceTrip } = useTrips();
  const nameOf = (stopId: string) => trip.stops.find((stop) => stop.id === stopId)?.name ?? 'a removed stop';
  const { fromStopId, toStopId, mode, departsAt, booked, ticketUrl } = transport;
  const journey = `${MODE_LABELS[mode]} from ${nameOf(fromStopId)} to ${nameOf(toStopId)}`;

  return (
    <div className="problem">
      <p className="alert">
        <Icon name="alert" size={20} />
        <span>
          {journey} no longer fits.
          {departsAt && ` It leaves ${formatDateTime(departsAt)}.`}
          {booked ? ' It is booked.' : ' It is not booked yet.'}
        </span>
      </p>
      <div className="problem__actions">
        {access !== 'view' && (
          <Link className="text-link" to={transportPath(trip.id, fromStopId, toStopId)}>
            Edit booking
          </Link>
        )}
        <TicketLink url={ticketUrl} />
        {access === 'owner' && (
          <DeleteButton
            label="Delete booking"
            title="Delete this booking?"
            message={`${journey} is removed from the trip.`}
            remove={() => api.deleteTransport(trip.id, fromStopId, toStopId)}
            onRemoved={replaceTrip}
          />
        )}
      </div>
    </div>
  );
}
