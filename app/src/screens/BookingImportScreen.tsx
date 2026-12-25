// Paste the text of a booking email, then add or ignore what was found in it.
import { useState, type FormEvent } from 'react';
import { bookingEmailSchema, type BookingSuggestion } from '../../../shared/bookingImport';
import { plural } from '../../../shared/format';
import type { Trip } from '../../../shared/trip';
import { findBookings } from '../api/bookingImport';
import { BookingSuggestionCard } from '../components/BookingSuggestionCard';
import { Field } from '../components/Field';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { SpeechTextarea } from '../components/SpeechField';
import { useTrips } from '../state/trips';
import { useSave } from '../state/useSave';
import '../styles/bookingImport.css';

/** `search` counts the answers, so that the cards of a new one start fresh. */
type Found = { search: number; suggestions: BookingSuggestion[] };

function statusLine(busy: boolean, found: Found | null): string {
  if (busy) return 'Looking for bookings. This can take half a minute.';
  if (!found) return '';
  const count = found.suggestions.length;
  if (count > 0) return `Found ${plural(count, 'booking')}. Nothing is saved until you add it.`;
  return 'No bookings found. Paste the part with the dates and places, or add it to a stop yourself.';
}

export function BookingImportScreen({ trip }: { trip: Trip }) {
  const { isOffline } = useTrips();
  const [emailText, setEmailText] = useState('');
  const [textError, setTextError] = useState<string>();
  const [found, setFound] = useState<Found | null>(null);
  const { busy, error, save } = useSave();
  const title = 'Add from a booking email';

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = bookingEmailSchema.safeParse({ emailText });
    setTextError(parsed.error?.issues[0]?.message);
    if (!parsed.success) return;
    void save(
      () => findBookings(trip.id, emailText),
      ({ suggestions }) => setFound((last) => ({ search: (last?.search ?? 0) + 1, suggestions })),
    );
  }

  return (
    <Page title={title} header={<BackLink to={`/trips/${trip.id}`} label={trip.name} />}>
      <PageTitle>{title}</PageTitle>
      <p>
        Paste the text of the email. An AI model at Cloudflare reads it, after card and passport numbers are
        removed. The email is not kept.
      </p>
      {isOffline && <p className="quiet">Finding bookings needs a connection.</p>}
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Text of the booking email" error={textError}>
          {(props) => (
            <SpeechTextarea
              {...props}
              className="booking-email"
              rows={10}
              maxLength={null}
              value={emailText}
              speechLabel="booking email"
              onValue={setEmailText}
            />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Find bookings
        </button>
      </form>
      <p role="status">{statusLine(busy, found)}</p>
      {found && found.suggestions.length > 0 && (
        <section className="group">
          <h2 className="group__title">Found in your booking email</h2>
          <ul className="list booking-list">
            {found.suggestions.map((suggestion, index) => (
              <BookingSuggestionCard key={`${found.search}-${index}`} trip={trip} suggestion={suggestion} />
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
