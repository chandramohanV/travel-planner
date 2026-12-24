// One stop: its board, place to stay and instructions. A one-stop trip shows only this.
import { Link, NavLink } from 'react-router';
import { scheduleStops } from '../../../shared/dates';
import { formatRange, plural } from '../../../shared/format';
import type { Stop, Trip } from '../../../shared/trip';
import { tripTiming } from '../../../shared/tripView';
import { BookingImportLink } from '../components/BookingImportLink';
import { ActionBar } from '../components/BottomBar';
import { DestinationBoard } from '../components/DestinationBoard';
import { Icon } from '../components/Icon';
import { InstructionList } from '../components/InstructionList';
import { EmergencyLink, NowCard, SavedNote } from '../components/OnTheRoad';
import { Search } from '../components/Search';
import { TripMap } from '../components/TripMap';
import { BackLink, Page } from '../components/Page';
import { SharingSummary } from '../components/SharingStatus';
import { StayRow, StopAddedBy } from '../components/StopDetails';
import { useTrips } from '../state/trips';

function StopHeader({ trip, stop }: { trip: Trip; stop: Stop }) {
  const isFinished = tripTiming(trip, new Date()) === 'finished';
  const isOneStop = trip.stops.length === 1;
  const { access } = useTrips();
  const isOwner = access === 'owner';
  const editStop = `/trips/${trip.id}/stops/${stop.id}/edit`;

  return (
    <>
      {isOwner && isOneStop && !isFinished ? (
        <BackLink to="/" label="Trips" />
      ) : (
        <BackLink to={`/trips/${trip.id}`} label={trip.name} />
      )}
      <div className="header-actions">
        {access !== 'view' && isOneStop && (
          <Link className="header-link" to={`/trips/${trip.id}/add-stop`}>
            Add a stop
          </Link>
        )}
        {isOwner && isOneStop && !isFinished && (
          <Link className="header-link" to={`/trips/${trip.id}/share`}>
            Share
          </Link>
        )}
        {access !== 'view' && (
          <Link className="header-link" to={editStop}>
            {isOneStop ? 'Edit' : 'Edit stop'}
          </Link>
        )}
      </div>
    </>
  );
}

function StopTabs({ trip }: { trip: Trip }) {
  return (
    <nav className="tabs" aria-label="Stops">
      {trip.stops.map((stop) => (
        <NavLink key={stop.id} className="tabs__tab" to={`/trips/${trip.id}/stops/${stop.id}`} replace>
          {stop.name}
        </NavLink>
      ))}
    </nav>
  );
}

export function StopScreen({ trip, stop }: { trip: Trip; stop: Stop }) {
  const isOneStop = trip.stops.length === 1;
  const { access } = useTrips();
  const dates = scheduleStops(trip.startDate, trip.stops)[trip.stops.findIndex((s) => s.id === stop.id)];
  const detail = dates
    ? `${formatRange(dates.arrival, dates.departure, { weekday: true })}, ${plural(stop.nights, 'night')}`
    : '';
  const basePath = `/trips/${trip.id}/stops/${stop.id}`;

  return (
    <Page
      title={isOneStop ? stop.name : `${stop.name}, ${trip.name}`}
      header={<StopHeader trip={trip} stop={stop} />}
      footer={
        access !== 'view' && (
          <ActionBar>
            <Link className="button" to={`${basePath}/instructions/new`}>
              <Icon name="plus" size={20} />
              <span>Add instruction</span>
            </Link>
          </ActionBar>
        )
      }
    >
      {!isOneStop && <StopTabs trip={trip} />}
      {access === 'owner' && isOneStop && <Search trips={[trip]} label="Search this trip" />}
      <DestinationBoard name={stop.name} detail={detail} size={isOneStop ? 'only' : 'page'} heading="h1" />
      {isOneStop && <NowCard trip={trip} />}
      <StopAddedBy stop={stop} />
      <SavedNote />
      {access === 'owner' && isOneStop && tripTiming(trip, new Date()) !== 'finished' && (
        <SharingSummary trip={trip} />
      )}
      <EmergencyLink number={stop.emergencyNumber} />
      {access === 'owner' && isOneStop && <TripMap trip={trip} />}
      <StayRow stop={stop} />
      <InstructionList instructions={stop.instructions} tripId={trip.id} basePath={basePath} />
      {isOneStop && <BookingImportLink trip={trip} />}
      {access === 'owner' && (
        <Link className="text-link" to={`${basePath}/lists`}>
          Lists: add one or save these instructions
        </Link>
      )}
    </Page>
  );
}
