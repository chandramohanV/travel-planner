// The sentences that tell the owner who a trip is shared with. Pure.
import { formatDay } from './format';
import type { ShareLink, ShareRole } from './share';
import type { Trip } from './trip';

const CAN: Record<ShareRole, string> = { view: 'can view', edit: 'can edit' };

/** "Anna", "Anna and Tom", "Anna, Tom and Bo" */
export function listInWords(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "Anna can edit, Tom can view, until 18 April", or null while nobody can open the trip. */
export function sharingSummary(links: readonly ShareLink[], lastDay: string): string | null {
  const open = links.filter((link) => link.status === 'open');
  if (open.length === 0) return null;
  const people = open.map((link) => `${link.guestName} ${CAN[link.role]}`);
  return `${people.join(', ')}, until ${formatDay(lastDay)}`;
}

/** What became of the links of a finished trip, or null when there never were any. */
export function closedLinksSummary(links: readonly ShareLink[]) {
  if (links.length === 0) return null;
  const names = listInWords([...new Set(links.map((link) => link.guestName))]);
  const titles = ['The link is closed', 'Both links are closed'];
  return {
    title: titles[links.length - 1] ?? 'All links are closed',
    detail: `${names} can no longer open it`,
  };
}

/** The guests whose additions are part of the trip. */
export function guestsWhoAdded(trip: Pick<Trip, 'stops'>): string[] {
  const names = trip.stops.flatMap((stop) => [stop.addedBy, ...stop.instructions.map((i) => i.addedBy)]);
  return [...new Set(names.filter((name) => name !== null))];
}
