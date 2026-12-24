// On a trip's own page: who can open it, or that its links are closed. Only the owner is told.
import { lastDay } from '../../../shared/dates';
import {
  closedLinksSummary,
  guestsWhoAdded,
  listInWords,
  sharingSummary,
} from '../../../shared/shareSummary';
import type { Trip } from '../../../shared/trip';
import { useShareLinks } from '../state/useShareLinks';
import { Icon } from './Icon';

export function SharingSummary({ trip }: { trip: Trip }) {
  const { links } = useShareLinks(trip.id);
  const summary = links && sharingSummary(links, lastDay(trip.startDate, trip.stops));
  if (!summary) return null;
  return (
    <p className="side-note">
      <Icon name="lock" size={20} />
      <span>{summary}</span>
    </p>
  );
}

export function FinishedSummary({ trip }: { trip: Trip }) {
  const { links } = useShareLinks(trip.id);
  const closed = links && closedLinksSummary(links);
  const guests = guestsWhoAdded(trip);
  return (
    <div className="card">
      <div className="saved">
        <Icon name="check" />
        <p>
          <span className="row__title">Everything is saved for you</span>
          {guests.length > 0 && <span className="row__note">Including what {listInWords(guests)} added</span>}
        </p>
      </div>
      {closed && (
        <div className="saved saved--divided">
          <Icon name="lock" />
          <p>
            <span className="row__title">{closed.title}</span>
            <span className="row__note">{closed.detail}</span>
          </p>
        </div>
      )}
    </div>
  );
}
