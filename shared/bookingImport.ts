// Import from a pasted booking email: the request, the answer and the limits, shared by server and app.
import { z } from 'zod';
import type { NewInstruction, TransportInput } from './trip';

export const MAX_EMAIL_LENGTH = 15_000;
export const DAILY_IMPORT_LIMIT = 20;
export const MAX_SUGGESTIONS = 5;

/** Line breaks are kept, because they help to read an email; all other runs of space become one. */
function collapseWhitespace(text: string): string {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
}

export const bookingEmailSchema = z.object({
  emailText: z
    .string()
    .transform(collapseWhitespace)
    .pipe(
      z
        .string()
        .min(1, 'Paste the text of the booking email.')
        .max(MAX_EMAIL_LENGTH, 'The email is too long. Paste only the part about the booking.'),
    ),
});

type Flags = {
  /** The day found, as YYYY-MM-DD, also when no time was found. */
  date: string | null;
  /** The date or the time is unsure and was left empty: ask the owner to fill it in. */
  checkTime: boolean;
  /** The date is before or after the trip. */
  outsideTrip: boolean;
};

/**
 * Nothing is saved until the owner adds it, with the instruction or transport route. A stop id is null
 * when the owner has to choose the stop.
 */
export type BookingSuggestion = Flags &
  (
    | { kind: 'instruction'; stopId: string | null; instruction: NewInstruction }
    /** Always from one stop to the next; any other journey comes as an instruction. */
    | { kind: 'transport'; fromStopId: string; toStopId: string; transport: TransportInput }
  );

export type BookingSuggestions = { suggestions: BookingSuggestion[] };
