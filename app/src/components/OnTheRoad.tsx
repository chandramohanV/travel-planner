// The parts of a trip that matter on the way: what is happening now, who to call, and what is stored.
import { Link } from 'react-router';
import { formatShortWeekday } from '../../../shared/format';
import { telHref } from '../../../shared/onTheRoad';
import { todayView } from '../../../shared/today';
import type { Trip } from '../../../shared/trip';
import { useNow } from '../state/useDevice';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';
import { TypedText } from './TypedText';
import { thenLine, todayTitle } from './todayWords';

/** Keeps its space while the trip is still being saved, so that nothing moves under a finger when it appears. */
export function SavedNote() {
  const { isSavedOnPhone } = useTrips();
  return (
    <p className={`side-note quiet${isSavedOnPhone ? '' : ' side-note--waiting'}`}>
      <Icon name="phoneSaved" size={20} />
      <span>Saved on this phone, works without signal</span>
    </p>
  );
}

export function EmergencyLink({ number, place }: { number: string | null; place?: string }) {
  if (!number) return null;
  const href = telHref(number);
  const label = place ? `Emergency in ${place}` : 'Emergency';
  return (
    <p className="side-note">
      <Icon name="flag" size={20} />
      {href ? (
        <a className="text-link" href={href}>
          {label}: call {number}
        </a>
      ) : (
        <span>
          {label}: {number}
        </span>
      )}
    </p>
  );
}

/** A short look at Today, on the page of the trip that is under way. */
export function NowCard({ trip }: { trip: Trip }) {
  const view = todayView([trip], useNow());
  const [first, then] = view ? [...view.now, ...view.next] : [];
  if (!view || !first) return null;
  return (
    <Link className="now-card" to="/today">
      <span className="now-card__label">Now, {formatShortWeekday(view.date)}</span>
      <span className="now-card__title">
        <TypedText text={todayTitle(first)} />
      </span>
      {then && <span>{thenLine(then)}</span>}
    </Link>
  );
}
