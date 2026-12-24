// What to do now, what comes next and what you must know, on the day itself.
import { Link } from 'react-router';
import { formatLongWeekday } from '../../../shared/onTheRoad';
import { todayView, type TodayItem, type TodayView } from '../../../shared/today';
import { groupTrips, timeUntil } from '../../../shared/tripView';
import { BottomBar } from '../components/BottomBar';
import { Icon } from '../components/Icon';
import { MapButton } from '../components/MapButton';
import { TypedText } from '../components/TypedText';
import { EmergencyLink, SavedNote } from '../components/OnTheRoad';
import { Page, PageTitle } from '../components/Page';
import { TicketLink } from '../components/TransportLink';
import { timeOf, todayKey, todayTitle } from '../components/todayWords';
import { useNow } from '../state/useDevice';
import { useTrips } from '../state/trips';

function ItemNotes({ item }: { item: TodayItem }) {
  if (item.kind === 'instruction') {
    const { detail, mapUrl, text } = item.instruction;
    return (
      <>
        {detail && (
          <span className="today__note">
            <TypedText text={detail} />
          </span>
        )}
        <MapButton url={mapUrl} place={text} />
      </>
    );
  }
  const { booked, note, ticketUrl } = item.transport;
  return (
    <>
      {!booked && <strong className="today__note not-booked">Not booked yet</strong>}
      {note && (
        <span className="today__note">
          <TypedText text={note} />
        </span>
      )}
      <TicketLink url={ticketUrl} />
    </>
  );
}

function NowPanel({ items }: { items: TodayItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="now-card now-card--today" aria-labelledby="now">
      <h2 id="now" className="now-card__label">
        Now
      </h2>
      {items.map((item) => (
        <div key={todayKey(item)} className="today__item">
          <span className="now-card__title">
            <TypedText text={todayTitle(item)} />
          </span>
          {item.at && <span>At {timeOf(item.at)}</span>}
          <ItemNotes item={item} />
        </div>
      ))}
    </section>
  );
}

function NextList({ items }: { items: TodayItem[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="section-heading">Next</h2>
      <ol className="list">
        {items.map((item) => (
          <li key={todayKey(item)} className="row next-row">
            <span className="next-row__time">{timeOf(item.at)}</span>
            <div className="today__item">
              <span className="row__title">
                <TypedText text={todayTitle(item)} />
              </span>
              <ItemNotes item={item} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MustKnow({ view }: { view: TodayView }) {
  return view.mustKnow.map(({ stop, instructions }) => (
    <section key={stop.id}>
      <h2 className="section-heading">Must know in {stop.name}</h2>
      <ul className="list">
        {instructions.map(({ id, text, detail }) => (
          <li key={id} className="row must-row">
            <span className="must-know">
              <Icon name="flag" size={20} />
            </span>
            <div>
              <span className="row__title">
                <TypedText text={text} />
              </span>
              {detail && (
                <span className="row__note">
                  <TypedText text={detail} />
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  ));
}

function EmergencyNumbers({ view }: { view: TodayView }) {
  const { stop, movingTo } = view;
  const isDifferent = movingTo?.emergencyNumber !== stop.emergencyNumber;
  return (
    <>
      <EmergencyLink number={stop.emergencyNumber} />
      {movingTo && isDifferent && <EmergencyLink number={movingTo.emergencyNumber} place={movingTo.name} />}
    </>
  );
}

function Day({ view }: { view: TodayView }) {
  const { trip, date, stop, movingTo, now, next } = view;
  const title = movingTo ? `${stop.name} to ${movingTo.name}` : stop.name;
  return (
    <Page
      title="Today"
      headerClass="page__header--board"
      header={
        <>
          <p className="today__date">Today, {formatLongWeekday(date)}</p>
          <h1 className="today__title" tabIndex={-1}>
            {title}
          </h1>
          <NowPanel items={now} />
        </>
      }
      footer={<BottomBar isTripsSection={false} />}
    >
      {now.length === 0 && <p>Nothing else to do today.</p>}
      <NextList items={next} />
      <MustKnow view={view} />
      <EmergencyNumbers view={view} />
      <SavedNote />
      <Link className="text-link" to={`/trips/${trip.id}`}>
        Open {trip.name}
      </Link>
    </Page>
  );
}

function NoTripToday() {
  const { trips } = useTrips();
  const now = useNow();
  const { next } = groupTrips(trips, now);
  return (
    <Page title="Today" footer={<BottomBar isTripsSection={false} />}>
      <PageTitle isLarge>Today</PageTitle>
      <p>No trip is happening today.</p>
      {next && (
        <p>
          <Link className="text-link" to={`/trips/${next.id}`}>
            {next.name} starts {timeUntil(next.startDate, now, next.stops[0]?.timeZone)}
          </Link>
        </p>
      )}
    </Page>
  );
}

export function TodayScreen() {
  const view = todayView(useTrips().trips, useNow());
  return view ? <Day view={view} /> : <NoTripToday />;
}
