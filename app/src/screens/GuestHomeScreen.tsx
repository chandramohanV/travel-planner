// The whole shared trip on one page: who it is shared with, then every stop with what to remember there.
import { Link } from 'react-router';
import { lastDay, scheduleStops, type StopDates } from '../../../shared/dates';
import { formatRange, formatWeekday, plural } from '../../../shared/format';
import type { GuestView, ShareRole } from '../../../shared/share';
import { todayView } from '../../../shared/today';
import type { Stop, Trip } from '../../../shared/trip';
import { tripTiming } from '../../../shared/tripView';
import { ActionBar } from '../components/BottomBar';
import { DestinationBoard } from '../components/DestinationBoard';
import { Icon } from '../components/Icon';
import { InstructionList } from '../components/InstructionList';
import { EmergencyLink, NowCard, SavedNote } from '../components/OnTheRoad';
import { Page, PageTitle } from '../components/Page';
import { StayRow, StopAddedBy } from '../components/StopDetails';
import { TransportLink } from '../components/TransportLink';
import { TransportProblem } from '../components/TransportProblem';
import { TripMap } from '../components/TripMap';
import { fitsNeighbours } from '../components/transportFit';
import { useTrips } from '../state/trips';

const CAN: Record<ShareRole, string> = { view: 'view', edit: 'edit' };

function SharedHeader({ view }: { view: GuestView }) {
  const { guestName, role, trip } = view;
  return (
    <div className="shared-with">
      <Icon name="lock" />
      <p>
        <span className="row__title">Shared with you, {guestName}</span>
        <span className="shared-with__until">
          You can {CAN[role]} this trip until {formatWeekday(lastDay(trip.startDate, trip.stops))}
        </span>
      </p>
    </div>
  );
}

type StopSectionProps = { trip: Trip; stop: Stop; dates: StopDates };

function StopSection({ trip, stop, dates }: StopSectionProps) {
  const isOneStop = trip.stops.length === 1;
  const basePath = `/trips/${trip.id}/stops/${stop.id}`;
  const detail = `${formatRange(dates.arrival, dates.departure)}, ${plural(stop.nights, 'night')}`;
  const board = <DestinationBoard name={stop.name} detail={detail} size="route" heading="h2" />;
  return (
    <div className="guest-stop">
      {isOneStop ? (
        board
      ) : (
        <Link className="board-link" to={basePath}>
          {board}
        </Link>
      )}
      <StopAddedBy stop={stop} />
      <StayRow stop={stop} />
      <EmergencyLink number={stop.emergencyNumber} />
      <InstructionList instructions={stop.instructions} tripId={trip.id} basePath={basePath} />
    </div>
  );
}

/** New instructions go to the stop the guest is at, or else to the first one. */
function AddInstructionBar({ trip }: { trip: Trip }) {
  const stop = todayView([trip], new Date())?.stop ?? trip.stops[0];
  if (!stop) return null;
  return (
    <ActionBar>
      <Link className="button" to={`/trips/${trip.id}/stops/${stop.id}/instructions/new`}>
        <Icon name="plus" size={20} />
        <span>{trip.stops.length === 1 ? 'Add instruction' : `Add instruction in ${stop.name}`}</span>
      </Link>
    </ActionBar>
  );
}

export function GuestHomeScreen({ view }: { view: GuestView }) {
  const { role } = view;
  // The store's trip, not the view's: it shows the ticks that are still on their way.
  const [trip = view.trip] = useTrips().trips;
  const canEdit = role === 'edit';
  const schedule = scheduleStops(trip.startDate, trip.stops);
  const nights = trip.stops.reduce((sum, stop) => sum + stop.nights, 0);
  const dates = formatRange(trip.startDate, lastDay(trip.startDate, trip.stops), { weekday: true });
  const loose = trip.transports.filter((transport) => !fitsNeighbours(trip, transport));

  return (
    <Page
      title={trip.name}
      header={<SharedHeader view={{ ...view, trip }} />}
      headerClass="page__header--shared"
      footer={canEdit && <AddInstructionBar trip={trip} />}
    >
      <div>
        <PageTitle>{trip.name}</PageTitle>
        <p className="subtitle">
          {dates}, {plural(nights, 'night')}
        </p>
      </div>
      <NowCard trip={trip} />
      {tripTiming(trip, new Date()) === 'current' && (
        <Link className="text-link" to="/today">
          Today
        </Link>
      )}
      <SavedNote />
      <TripMap trip={trip} />
      {trip.stops.map((stop, index) => {
        const next = trip.stops[index + 1];
        const stopDates = schedule[index];
        if (!stopDates) return null;
        return (
          <div key={stop.id}>
            <StopSection trip={trip} stop={stop} dates={stopDates} />
            {next && <TransportLink trip={trip} from={stop} to={next} departure={stopDates.departure} />}
          </div>
        );
      })}
      {loose.map((transport) => (
        <TransportProblem key={transport.id} trip={trip} transport={transport} />
      ))}
      {canEdit && (
        <Link className="add-stop" to={`/trips/${trip.id}/add-stop`}>
          <Icon name="plus" size={20} />
          <span>Add a stop</span>
        </Link>
      )}
    </Page>
  );
}
