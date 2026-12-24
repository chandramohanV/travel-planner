// The front page of one trip: the route, the only stop, or the finished trip.
import { Link } from 'react-router';
import { lastDay } from '../../../shared/dates';
import { formatRange, plural } from '../../../shared/format';
import type { Trip } from '../../../shared/trip';
import { tripTiming } from '../../../shared/tripView';
import { BottomBar } from '../components/BottomBar';
import { Icon } from '../components/Icon';
import { NowCard, SavedNote } from '../components/OnTheRoad';
import { BackLink, Page, PageTitle } from '../components/Page';
import { RouteLine } from '../components/RouteLine';
import { TransportProblem } from '../components/TransportProblem';
import { StopScreen } from './StopScreen';

function TripHeader({ tripId }: { tripId: string }) {
  return (
    <>
      <BackLink to="/" label="Trips" />
      <Link className="header-link" to={`/trips/${tripId}/edit`}>
        Edit trip
      </Link>
    </>
  );
}

function neighbours(trip: Trip, fromStopId: string, toStopId: string): boolean {
  const from = trip.stops.findIndex((stop) => stop.id === fromStopId);
  return from >= 0 && trip.stops[from + 1]?.id === toStopId;
}

/** Bookings between stops that are no longer next to each other have no place on the route line. */
function LooseBookings({ trip }: { trip: Trip }) {
  const loose = trip.transports.filter((t) => !neighbours(trip, t.fromStopId, t.toStopId));
  return loose.map((transport) => <TransportProblem key={transport.id} trip={trip} transport={transport} />);
}

function RouteView({ trip }: { trip: Trip }) {
  const end = lastDay(trip.startDate, trip.stops);
  const nights = trip.stops.reduce((sum, stop) => sum + stop.nights, 0);

  return (
    <Page title={trip.name} header={<TripHeader tripId={trip.id} />} footer={<BottomBar />}>
      <div>
        <PageTitle>{trip.name}</PageTitle>
        <p className="subtitle">
          {formatRange(trip.startDate, end, { weekday: true })}, {plural(trip.stops.length, 'stop')},{' '}
          {plural(nights, 'night')}
        </p>
      </div>
      <NowCard trip={trip} />
      <SavedNote />
      <RouteLine trip={trip}>
        <LooseBookings trip={trip} />
        <Link className="add-stop" to={`/trips/${trip.id}/add-stop`}>
          <Icon name="plus" size={20} />
          <span>Add a stop</span>
        </Link>
      </RouteLine>
    </Page>
  );
}

function FinishedView({ trip }: { trip: Trip }) {
  const end = lastDay(trip.startDate, trip.stops);

  return (
    <Page title={trip.name} header={<TripHeader tripId={trip.id} />} footer={<BottomBar />}>
      <div>
        <PageTitle>{trip.name}</PageTitle>
        <p className="subtitle">Finished, {formatRange(trip.startDate, end, { year: true })}</p>
      </div>
      <div className="card saved">
        <Icon name="check" />
        <p className="row__title">Everything is saved for you</p>
      </div>
      <section>
        <h2 className="section-heading">Stops</h2>
        <ul className="list">
          {trip.stops.map((stop) => (
            <li key={stop.id}>
              <Link className="finished-row" to={`/trips/${trip.id}/stops/${stop.id}`}>
                <span>
                  <span className="finished-row__name">{stop.name}</span>
                  <span className="row__note">{plural(stop.nights, 'night')}</span>
                </span>
                <span className="finished-row__count">{plural(stop.instructions.length, 'instruction')}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}

export function TripScreen({ trip }: { trip: Trip }) {
  if (tripTiming(trip, new Date()) === 'finished') return <FinishedView trip={trip} />;
  const [only, second] = trip.stops;
  if (only && !second) return <StopScreen trip={trip} stop={only} />;
  return <RouteView trip={trip} />;
}
