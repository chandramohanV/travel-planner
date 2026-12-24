// Turns what the model answered into suggestions that fit this trip. Nothing from the model is trusted.
import { z } from 'zod';
import { MAX_SUGGESTIONS, type BookingSuggestion } from '../../shared/bookingImport';
import { isDate, scheduleStops, type StopDates } from '../../shared/dates';
import { TRANSPORT_MODES, type Moment, type Trip } from '../../shared/trip';

const MAX_TITLE_LENGTH = 200;
const MAX_DETAIL_LENGTH = 1000;
const URLS = /(?:\b(?:https?:\/\/|www\.|mailto:)|\b[\w-]+(?:\.[\w-]+)+\/)\S*/gi;

const optionalText = z.string().nullish().catch(null);
const answerSchema = z.object({
  kind: z.enum(['transport', 'instruction']),
  text: z.string(),
  detail: optionalText,
  date: optionalText,
  time: optionalText,
  mode: z.enum(TRANSPORT_MODES).catch('other'),
  place: optionalText,
  toPlace: optionalText,
});
type Answer = z.infer<typeof answerSchema>;

type ScheduledStop = StopDates & { id: string; name: string };
type When = { date: string | null; time: string | null; at: string | null };

function cleanText(text: string | null | undefined, maxLength: number): string {
  return (text ?? '').replace(URLS, '').replace(/\s+/g, ' ').trim().slice(0, maxLength).trim();
}

function whenOf(answer: Answer): When {
  const date = answer.date && isDate(answer.date) ? answer.date : null;
  const time = answer.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(answer.time) ? answer.time : null;
  return { date, time, at: date && time ? `${date}T${time}` : null };
}

/** Lower case without accents or punctuation, with a space at both ends to match whole words. */
function words(name: string): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return ` ${plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/** The stop with this name. When the trip visits it more than once, the date has to decide. */
function matchStop(
  stops: ScheduledStop[],
  place: string | null | undefined,
  fitsDate: (stop: ScheduledStop) => boolean,
): string | null {
  const wanted = words(place ?? '');
  if (wanted.trim() === '') return null;
  const named = stops.filter((stop) => {
    const name = words(stop.name);
    return name.trim() !== '' && (name.includes(wanted) || wanted.includes(name));
  });
  const matches = named.length > 1 ? named.filter(fitsDate) : named;
  return matches.length === 1 ? (matches[0]?.id ?? null) : null;
}

function momentOf(date: string | null, stop: ScheduledStop | undefined): Moment {
  if (!date || !stop || date === stop.arrival) return 'arrival';
  if (date < stop.arrival) return 'before';
  return date >= stop.departure ? 'leaving' : 'stay';
}

function toSuggestion(answer: Answer, stops: ScheduledStop[]): BookingSuggestion | undefined {
  const text = cleanText(answer.text, MAX_TITLE_LENGTH);
  if (!text) return undefined;
  const detail = cleanText(answer.detail, MAX_DETAIL_LENGTH) || null;
  const { date, time, at } = whenOf(answer);
  const first = stops[0];
  const last = stops.at(-1);
  const flags = {
    date,
    outsideTrip: Boolean(date && first && last && (date < first.arrival || date > last.departure)),
  };
  if (answer.kind === 'transport') {
    const fromStopId = matchStop(stops, answer.place, (stop) => stop.departure === date);
    const toStopId = matchStop(stops, answer.toPlace, (stop) => stop.arrival === date);
    return {
      kind: 'transport',
      ...flags,
      checkTime: at === null,
      fromStopId,
      toStopId: toStopId === fromStopId ? null : toStopId,
      transport: {
        mode: answer.mode,
        departsAt: at,
        booked: true,
        note: detail ? `${text}. ${detail}` : text,
        ticketUrl: null,
      },
    };
  }
  const stopId = matchStop(
    stops,
    answer.place,
    (stop) => date !== null && date >= stop.arrival && date <= stop.departure,
  );
  return {
    kind: 'instruction',
    ...flags,
    checkTime: at === null && (date !== null || time !== null),
    stopId,
    instruction: {
      text,
      detail,
      moment: momentOf(
        date,
        stops.find((stop) => stop.id === stopId),
      ),
      at,
      mustKnow: false,
      mapUrl: null,
    },
  };
}

/** At most five; an answer that is not a suggestion is left out. */
export function suggestionsFor(trip: Trip, answers: unknown[]): BookingSuggestion[] {
  const dates = scheduleStops(trip.startDate, trip.stops);
  const stops = trip.stops.map(({ id, name }, i) => ({ id, name, ...(dates[i] as StopDates) }));
  return answers
    .flatMap((answer) => {
      const parsed = answerSchema.safeParse(answer);
      const suggestion = parsed.success ? toSuggestion(parsed.data, stops) : undefined;
      return suggestion ? [suggestion] : [];
    })
    .slice(0, MAX_SUGGESTIONS);
}
