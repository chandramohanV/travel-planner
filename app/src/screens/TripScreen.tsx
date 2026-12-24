// The front page of one trip: the route, the only stop, or the finished trip.
import { Link } from 'react-router';
import { lastDay } from '../../../shared/dates';
import { formatRange, plural } from '../../../shared/format';
import type { Trip } from '../../../shared/trip';
import { tripTiming } from '../../../shared/tripView';
import { BookingImportLink } from '../components/BookingImportLink';
import { BottomBar } from '../components/BottomBar';
import { Icon } from '../components/Icon';
import { NowCard, SavedNote } from '../components/OnTheRoad';
import { BackLink, Page, PageTitle } from '../components/Page';
import { RouteLine } from '../components/RouteLine';
import { Search } from '../components/Search';
import { TripMap } from '../components/TripMap';
import { FinishedSummary, SharingSummary } from '../components/SharingStatus';
import { fitsNeighbours } from '../components/transportFit';
import { TransportProblem } from '../components/TransportProblem';
import { StopScreen } from './StopScreen';

function TripHeader({ tripId, isShareable }: { tripId: string; isShareable?: boolean }) {
  return (
    <>
      <BackLink to="/" label="Trips" />
      <div className="header-actions">
        {isShareable && (
          <Link className="header-link" to={`/trips/${tripId}/share`}>
            Share
          </Link>
        )}
        <Link className="header-link" to={`/trips/${tripId}/edit`}>
          Edit trip
        </Link>
      </div>
    </>
  );
}

/** Bookings between stops that are no longer next to each other have no place on the route line. */
function LooseBookings({ trip }: { trip: Trip }) {
  const loose = trip.transports.filter((t) => !fitsNeighbours(trip, t));
  return loose.map((transport) => <TransportProblem key={transport.id} trip={trip} transport={transport} />);
}

function RouteView({ trip }: { trip: Trip }) {
  const end = lastDay(trip.startDate, trip.stops);
  const nights = trip.stops.reduce((sum, stop) => sum + stop.nights, 0);

  return (
    <Page title={trip.name} header={<TripHeader tripId={trip.id} isShareable />} footer={<BottomBar />}>
      <div>
        <PageTitle>{trip.name}</PageTitle>
        <p className="subtitle">
          {formatRange(trip.startDate, end, { weekday: true })}, {plural(trip.stops.length, 'stop')},{' '}
          {plural(nights, 'night')}
        </p>
      </div>
      <Search trips={[trip]} label="Search this trip" />
      <NowCard trip={trip} />
      <SavedNote />
      <SharingSummary trip={trip} />
      <TripMap trip={trip} />
      <RouteLine trip={trip}>
        <LooseBookings trip={trip} />
        <Link className="add-stop" to={`/trips/${trip.id}/add-stop`}>
          <Icon name="plus" size={20} />
          <span>Add a stop</span>
        </Link>
      </RouteLine>
      <BookingImportLink trip={trip} />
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
      <Search trips={[trip]} label="Search this trip" />
      <FinishedSummary trip={trip} />
      <Link className="text-link" to={`/trips/${trip.id}/copy`}>
        Copy trip
      </Link>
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
