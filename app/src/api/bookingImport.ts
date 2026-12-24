// The route that reads a pasted booking email and answers with suggestions. It saves nothing.
import type { BookingSuggestions } from '../../../shared/bookingImport';
import { request } from './client';

export const findBookings = (tripId: string, emailText: string) =>
  request<BookingSuggestions>('POST', `/api/trips/${encodeURIComponent(tripId)}/booking-suggestions`, {
    emailText,
  });
