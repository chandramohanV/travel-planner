// Turns what the model answered into suggestions that fit this trip. Nothing from the model is trusted.
import { z } from 'zod';
import { MAX_SUGGESTIONS, type BookingSuggestion } from '../../shared/bookingImport';
import { isDate, scheduleStops, type StopDates } from '../../shared/dates';
import { TRANSPORT_MODES, type Moment, type Trip } from '../../shared/trip';

const MAX_TITLE_LENGTH = 200;
const MAX_DETAIL_LENGTH = 1000;
const MAX_PLACE_LENGTH = 60;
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

/**
 * The stops called this. Without an exact name, a name that holds the other as whole words counts, but
 * only when it can be one place: "New York" may not become the stop "York" when both are in the trip.
 */
function stopsNamed(stops: ScheduledStop[], place: string): ScheduledStop[] {
  const wanted = words(place);
  if (wanted.trim() === '') return [];
  const exact = stops.filter((stop) => words(stop.name) === wanted);
  if (exact.length > 0) return exact;
  const partial = stops.filter((stop) => {
    const name = words(stop.name);
    return name.trim() !== '' && (name.includes(wanted) || wanted.includes(name));
  });
  return new Set(partial.map((stop) => words(stop.name))).size === 1 ? partial : [];
}

/** The stop with this name. When the trip visits it more than once, the date has to decide. */
function matchStop(
  stops: ScheduledStop[],
  place: string | null | undefined,
  fitsDate: (stop: ScheduledStop) => boolean,
): ScheduledStop | null {
  const named = stopsNamed(stops, place ?? '');
  const matches = named.length > 1 ? named.filter(fitsDate) : named;
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

function momentOf(date: string | null, stop: ScheduledStop | undefined): Moment {
  if (!date || !stop || date === stop.arrival) return 'arrival';
  if (date < stop.arrival) return 'before';
  return date >= stop.departure ? 'leaving' : 'stay';
}

type Found = {
  text: string;
  detail: string | null;
  when: When;
  flags: { date: string | null; outsideTrip: boolean };
};

function instructionSuggestion(
  { text, detail, when, flags }: Found,
  stop: ScheduledStop | undefined,
  moment: Moment,
  checkTime: boolean,
): BookingSuggestion {
  return {
    kind: 'instruction',
    ...flags,
    checkTime,
    stopId: stop?.id ?? null,
    instruction: { text, detail, moment, at: when.at, mustKnow: false, mapUrl: null },
  };
}

/**
 * Transport goes from one stop to the next. Any other journey, such as a boat to the airport, becomes an
 * instruction at the stop it leaves from, or else the one it arrives at.
 */
function journeySuggestion(found: Found, answer: Answer, stops: ScheduledStop[]): BookingSuggestion {
  const { text, detail, when } = found;
  const from = matchStop(stops, answer.place, (stop) => stop.departure === when.date);
  const to = matchStop(stops, answer.toPlace, (stop) => stop.arrival === when.date);
  if (from && to && stops.indexOf(to) === stops.indexOf(from) + 1) {
    return {
      kind: 'transport',
      ...found.flags,
      checkTime: when.at === null,
      fromStopId: from.id,
      toStopId: to.id,
      transport: {
        mode: answer.mode,
        departsAt: when.at,
        booked: true,
        note: detail ? `${text}. ${detail}` : text,
        ticketUrl: null,
      },
    };
  }
  const origin = cleanText(answer.place, MAX_PLACE_LENGTH);
  const destination = cleanText(answer.toPlace, MAX_PLACE_LENGTH);
  const hasRoute = origin && destination && origin.toLowerCase() !== destination.toLowerCase();
  const title = hasRoute ? `${text} (${origin} → ${destination})`.slice(0, MAX_TITLE_LENGTH) : text;
  const moment = !from && to ? 'arrival' : 'leaving';
  return instructionSuggestion({ ...found, text: title }, from ?? to ?? undefined, moment, when.at === null);
}

function toSuggestion(answer: Answer, stops: ScheduledStop[]): BookingSuggestion | undefined {
  const text = cleanText(answer.text, MAX_TITLE_LENGTH);
  if (!text) return undefined;
  const detail = cleanText(answer.detail, MAX_DETAIL_LENGTH) || null;
  const when = whenOf(answer);
  const { date, at } = when;
  const first = stops[0];
  const last = stops.at(-1);
  const outsideTrip = Boolean(date && first && last && (date < first.arrival || date > last.departure));
  const found = { text, detail, when, flags: { date, outsideTrip } };
  if (answer.kind === 'transport') return journeySuggestion(found, answer, stops);
  const stop =
    matchStop(
      stops,
      answer.place,
      (stop) => date !== null && date >= stop.arrival && date <= stop.departure,
    ) ?? undefined;
  return instructionSuggestion(found, stop, momentOf(date, stop), at === null);
}

function titleOf(suggestion: BookingSuggestion): string {
  return suggestion.kind === 'instruction' ? suggestion.instruction.text : (suggestion.transport.note ?? '');
}

function retitled(suggestion: BookingSuggestion, title: string): BookingSuggestion {
  return suggestion.kind === 'instruction'
    ? { ...suggestion, instruction: { ...suggestion.instruction, text: title } }
    : { ...suggestion, transport: { ...suggestion.transport, note: title } };
}

/** What sets one of two equal titles apart: its time, or else when at the stop it happens. */
function distinction(suggestion: BookingSuggestion): string {
  const isInstruction = suggestion.kind === 'instruction';
  const at = isInstruction ? suggestion.instruction.at : suggestion.transport.departsAt;
  return at?.slice(11) ?? (isInstruction ? (suggestion.instruction.moment ?? '') : suggestion.transport.mode);
}

/** The owner has to be able to tell the suggestions apart, also when the model titled two alike. */
function withDistinctTitles(suggestions: BookingSuggestion[]): BookingSuggestion[] {
  const titles = suggestions.map(titleOf);
  const taken = new Set<string>();
  return suggestions.map((suggestion, i) => {
    const title = titleOf(suggestion);
    const isShared = titles.indexOf(title) !== titles.lastIndexOf(title);
    const base = isShared ? `${title} (${distinction(suggestion)})` : title;
    const unique = taken.has(base) ? `${base} ${i + 1}` : base;
    taken.add(unique);
    return retitled(suggestion, unique);
  });
}

/** At most five; an answer that is not a suggestion is left out. */
export function suggestionsFor(trip: Trip, answers: unknown[]): BookingSuggestion[] {
  const dates = scheduleStops(trip.startDate, trip.stops);
  const stops = trip.stops.map(({ id, name }, i) => ({ id, name, ...(dates[i] as StopDates) }));
  const suggestions = answers
    .flatMap((answer) => {
      const parsed = answerSchema.safeParse(answer);
      const suggestion = parsed.success ? toSuggestion(parsed.data, stops) : undefined;
      return suggestion ? [suggestion] : [];
    })
    .slice(0, MAX_SUGGESTIONS);
  return withDistinctTitles(suggestions);
}
