// How the entries of Today are worded.
import type { TodayItem } from '../../../shared/today';
import { MODE_LABELS } from './labels';

export const timeOf = (at: string | null) => at?.slice(11) ?? '';

function journeyWord(item: Extract<TodayItem, { kind: 'transport' }>): string {
  return item.transport.mode === 'other' ? 'Journey' : MODE_LABELS[item.transport.mode];
}

export function todayTitle(item: TodayItem): string {
  return item.kind === 'instruction' ? item.instruction.text : `${journeyWord(item)} to ${item.to.name}`;
}

export function todayKey(item: TodayItem): string {
  return item.kind === 'instruction' ? item.instruction.id : item.transport.id;
}

export function thenLine(item: TodayItem): string {
  const at = item.at ? ` at ${timeOf(item.at)}` : '';
  if (item.kind === 'instruction') return `Then: ${item.instruction.text}${at}`;
  return `Then the ${journeyWord(item).toLowerCase()} to ${item.to.name}${at}`;
}
