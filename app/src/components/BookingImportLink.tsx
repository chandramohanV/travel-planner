// The way to "Add from a booking email": only for the owner, and only while the trip is not finished.
import { Link } from 'react-router';
import type { Trip } from '../../../shared/trip';
import { tripTiming } from '../../../shared/tripView';
import { useTrips } from '../state/trips';

export function BookingImportLink({ trip }: { trip: Trip }) {
  const { access } = useTrips();
  if (access !== 'owner' || tripTiming(trip, new Date()) === 'finished') return null;
  return (
    <Link className="button button--secondary" to={`/trips/${trip.id}/booking-import`}>
      Add from a booking email
    </Link>
  );
}
