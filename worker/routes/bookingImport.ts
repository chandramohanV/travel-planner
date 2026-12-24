// Suggestions from a pasted booking email. Owner only, and nothing of the trip or the email is saved.
import { Hono } from 'hono';
import { bookingEmailSchema, DAILY_IMPORT_LIMIT } from '../../shared/bookingImport';
import { redactSensitive } from '../../shared/redact';
import { accessTrip } from '../access';
import { askModel } from '../booking/model';
import { suggestionsFor } from '../booking/suggestions';
import { countImport } from '../db/importCounts';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { parseBody } from '../validate';

export function bookingImportRoutes() {
  return new Hono<AppEnv>().post('/:tripId/booking-suggestions', async (c) => {
    const trip = await accessTrip(c);
    const { emailText } = await parseBody(c, bookingEmailSchema);
    // Counted before the call: a call that fails has used the allowance too.
    if (!(await countImport(c.env.DB, c.get('clock')()))) {
      throw new ApiError(
        'too_many_attempts',
        `You can import ${DAILY_IMPORT_LIMIT} emails a day. Try again after midnight UTC.`,
      );
    }
    const places = trip.stops.map((stop) => stop.name);
    const answers = await askModel(c.env.AI, redactSensitive(emailText), places);
    return c.json({ suggestions: suggestionsFor(trip, answers) });
  });
}
