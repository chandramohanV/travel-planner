// The list of trips: what is happening now, what comes next, later and past.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatMonth, formatRange, plural } from '../../../shared/format';
import { lastDay } from '../../../shared/dates';
import type { Trip } from '../../../shared/trip';
import { groupTrips, timeUntil } from '../../../shared/tripView';
import { stillToDo } from '../../../shared/onTheRoad';
import { exportUrl } from '../api/endpoints';
import { BottomBar } from '../components/BottomBar';
import { DestinationBoard } from '../components/DestinationBoard';
import { DeviceReminders } from '../components/DeviceReminders';
import { Search } from '../components/Search';
import { Page, PageTitle } from '../components/Page';
import { SignOutButton } from '../components/SignOutButton';
import { useTrips } from '../state/trips';

function totalNights(trip: Trip): number {
  return trip.stops.reduce((sum, stop) => sum + stop.nights, 0);
}

/** "10 to 18 April, 3 stops, 8 nights". A one-stop trip has no stop count. */
function summarise(trip: Trip, weekday: boolean): string {
  const dates = formatRange(trip.startDate, lastDay(trip.startDate, trip.stops), { weekday });
  const stops = trip.stops.length > 1 ? `${plural(trip.stops.length, 'stop')}, ` : '';
  return `${dates}, ${stops}${plural(totalNights(trip), 'night')}`;
}

function FeaturedTrip({ trip }: { trip: Trip }) {
  const isOneStop = trip.stops.length === 1;
  return (
    <Link className="board-link" to={`/trips/${trip.id}`}>
      <DestinationBoard
        name={trip.name}
        detail={summarise(trip, isOneStop)}
        size={isOneStop ? 'only' : 'page'}
        heading="span"
      />
    </Link>
  );
}

function ToDoNote({ trip }: { trip: Trip }) {
  const count = stillToDo(trip);
  if (count === 0) return null;
  return <p className="quiet">{plural(count, 'thing')} still to do before you go</p>;
}

function TripCard({ trip }: { trip: Trip }) {
  return (
    <Link className="card trip-card" to={`/trips/${trip.id}`}>
      <span className="trip-card__name">{trip.name}</span>
      <span className="quiet">{summarise(trip, false)}</span>
      {trip.stops.length > 1 && (
        <span className="mini-route">
          {trip.stops.map((stop) => (
            <span key={stop.id} className="mini-route__stop">
              <span className="mini-route__dot" />
              {stop.name}
            </span>
          ))}
        </span>
      )}
    </Link>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="group">
      <h2 className="group__title">{title}</h2>
      {children}
    </section>
  );
}

export function TripsScreen() {
  const { access, trips, isOffline } = useTrips();
  const isOwner = access === 'owner';
  const now = new Date();
  const { current, next, later, past } = groupTrips(trips, now);

  return (
    <Page title="Trips" footer={<BottomBar />}>
      <PageTitle isLarge>Trips</PageTitle>
      {trips.length === 0 && (
        <div className="group">
          <p>No trips yet. Add the first place you are going to.</p>
          <Link className="button" to="/new">
            New trip
          </Link>
        </div>
      )}
      {isOwner && trips.length > 0 && <Search trips={trips} label="Search all trips" />}
      {current.length > 0 && (
        <Group title="Now">
          {current.map((trip) => (
            <FeaturedTrip key={trip.id} trip={trip} />
          ))}
        </Group>
      )}
      {next && (
        <Group title={`Next, ${timeUntil(next.startDate, now, next.stops[0]?.timeZone)}`}>
          <FeaturedTrip trip={next} />
          <ToDoNote trip={next} />
        </Group>
      )}
      {later.length > 0 && (
        <Group title="Later">
          {later.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
        </Group>
      )}
      {past.length > 0 && (
        <Group title="Past">
          <ul className="list">
            {past.map((trip) => (
              <li key={trip.id}>
                <Link className="past-row" to={`/trips/${trip.id}`}>
                  <span className="row__title">{trip.name}</span>
                  <span className="quiet">{formatMonth(trip.startDate)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Group>
      )}
      <Group title="Plan faster">
        <Link className="text-link" to="/lists">
          Saved lists
        </Link>
        <DeviceReminders />
      </Group>
      <Group title="Your data">
        <div className="account">
          {!isOffline && (
            <>
              <a className="text-link" href={exportUrl('text')} download>
                Export as text
              </a>
              <a className="text-link" href={exportUrl('json')} download>
                Export as JSON
              </a>
            </>
          )}
          <SignOutButton />
        </div>
        {isOffline && <p className="quiet">Exporting needs a connection.</p>}
      </Group>
    </Page>
  );
}
