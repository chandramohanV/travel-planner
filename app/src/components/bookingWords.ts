// How a suggestion from a booking email is worded.
import type { BookingSuggestion } from '../../../shared/bookingImport';
import { formatDateTime, formatWeekday } from '../../../shared/format';
import type { Transport } from '../../../shared/trip';
import { MODE_LABELS } from './labels';

export function modeWord(mode: Transport['mode']): string {
  return mode === 'other' ? 'transport' : MODE_LABELS[mode].toLowerCase();
}

export function whenLine(suggestion: BookingSuggestion): string {
  const at = suggestion.kind === 'instruction' ? suggestion.instruction.at : suggestion.transport.departsAt;
  if (at) return formatDateTime(at);
  return suggestion.date ? `${formatWeekday(suggestion.date)}, no time` : 'No date found';
}

export function transportLine({ mode, departsAt, note }: Transport): string {
  return [MODE_LABELS[mode], departsAt && formatDateTime(departsAt), note].filter(Boolean).join(', ');
}
