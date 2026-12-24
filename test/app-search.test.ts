// Searching the trips on the device, and the route link of a trip.
import { describe, expect, it } from 'vitest';
import { directions } from '../shared/directions';
import { MAX_SEARCH_RESULTS, searchTrips } from '../shared/search';
import type { Instruction, Stop, Trip } from '../shared/trip';

const instruction = (id: string, text: string, detail: string | null = null) =>
  ({ id, text, detail }) as Instruction;
const stop = (id: string, name: string, instructions: Instruction[] = [], extra: Partial<Stop> = {}) =>
  ({ id, name, instructions, stayName: null, stayNote: null, ...extra }) as Stop;
const trip = {
  id: 't',
  name: 'Italy',
  stops: [stop('r', 'Rome', [instruction('1', 'Visit the Café', 'Bring cash')]), stop('v', 'Venice')],
} as Trip;
const found = (query: string) =>
  searchTrips([trip], query).results.map((result) => result.instruction?.id ?? result.stop.id);

describe('searchTrips', () => {
  it('finds an instruction by any word, whatever the case or accents', () => {
    expect(found('cafe')).toEqual(['1']);
    expect(found('CASH.')).toEqual(['1']);
    expect(found('rome café')).toEqual(['1']);
  });

  it('finds stops by their name and everything by the trip name', () => {
    expect(found('veni')).toEqual(['v']);
    expect(found('italy')).toEqual(['r', 'v']);
  });

  it('needs every word, and something typed', () => {
    expect(found('cafe venice')).toEqual([]);
    expect(found('  ')).toEqual([]);
  });
});

describe('the cap', () => {
  it('says when there were more results than are listed', () => {
    const many = Array.from({ length: MAX_SEARCH_RESULTS + 1 }, (_, i) => instruction(`${i}`, 'ticket'));
    const big = { ...trip, stops: [stop('r', 'Rome', many)] };
    expect(searchTrips([big], 'ticket')).toMatchObject({ isCapped: true });
    expect(searchTrips([big], 'ticket').results).toHaveLength(MAX_SEARCH_RESULTS);
    expect(searchTrips([trip], 'cash').isCapped).toBe(false);
  });
});

describe('directions', () => {
  it('goes through every stop, by location when known', () => {
    const stops = [
      stop('a', 'Rome', [], { latitude: 41.9, longitude: 12.5 }),
      stop('b', 'Florence'),
      stop('c', 'Venice'),
    ];
    const url = new URL(directions(stops)?.url ?? '');
    expect(url.pathname).toBe('/maps/dir/');
    expect(url.searchParams.get('origin')).toBe('41.9,12.5');
    expect(url.searchParams.get('waypoints')).toBe('Florence');
    expect(url.searchParams.get('destination')).toBe('Venice');
  });

  it('opens the one place of a one-stop trip', () => {
    expect(directions([stop('a', 'Lisbon')])?.url).toBe(
      'https://www.google.com/maps/search/?api=1&query=Lisbon',
    );
    expect(directions([])).toBeNull();
  });

  it('counts the stops that do not fit', () => {
    const stops = Array.from({ length: 13 }, (_, i) => stop(`${i}`, `Town ${i}`));
    expect(directions(stops)?.leftOut).toBe(2);
    expect(directions(stops.slice(0, 11))?.leftOut).toBe(0);
  });
});
