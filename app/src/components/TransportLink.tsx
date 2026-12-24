// What sits on the route line between two neighbouring stops.
import { Link } from 'react-router';
import { formatDateTime, formatWeekday } from '../../../shared/format';
import type { Stop, Transport, Trip } from '../../../shared/trip';
import { fitsRoute } from '../../../shared/tripView';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';
import { MODE_LABELS } from './labels';
import { TransportProblem } from './TransportProblem';

export const transportPath = (tripId: string, fromStopId: string, toStopId: string) =>
  `/trips/${tripId}/transport/${fromStopId}/${toStopId}`;

function TransportSummary({ transport, departure }: { transport: Transport; departure: string }) {
  const when = transport.departsAt ? formatDateTime(transport.departsAt) : formatWeekday(departure);
  return (
    <>
      <span className="row__title">
        {MODE_LABELS[transport.mode]}, {when}
      </span>
      <span className="row__note">
        {!transport.booked && <strong className="not-booked">Not booked yet</strong>}
        {transport.booked && (transport.ticketUrl ? 'Booked, ticket saved' : 'Booked')}
      </span>
    </>
  );
}

export function TicketLink({ url }: { url: string | null }) {
  if (!url?.startsWith('https://')) return null;
  return (
    <a className="text-link" href={url} target="_blank" rel="noopener noreferrer">
      Ticket
    </a>
  );
}

type TransportLinkProps = { trip: Trip; from: Stop; to: Stop; departure: string };

export function TransportLink({ trip, from, to, departure }: TransportLinkProps) {
  const transport = trip.transports.find((t) => t.fromStopId === from.id && t.toStopId === to.id);
  const path = transportPath(trip.id, from.id, to.id);
  const canEdit = useTrips().access !== 'view';
  const summary = transport && <TransportSummary transport={transport} departure={departure} />;

  return (
    <div className="connector">
      <span className="connector__icon">{transport && <Icon name={transport.mode} size={22} />}</span>
      {!transport && canEdit && (
        <Link className="text-link" to={path}>
          Add transport<span className="visually-hidden">{` from ${from.name} to ${to.name}`}</span>
        </Link>
      )}
      {transport && fitsRoute(trip, transport) && (
        <>
          {canEdit ? (
            <Link className="connector__text" to={path}>
              {summary}
            </Link>
          ) : (
            <div className="connector__text">{summary}</div>
          )}
          <TicketLink url={transport.ticketUrl} />
        </>
      )}
      {transport && !fitsRoute(trip, transport) && <TransportProblem trip={trip} transport={transport} />}
    </div>
  );
}
