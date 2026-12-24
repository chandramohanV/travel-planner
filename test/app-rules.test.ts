// Tests of the wording of dates and the rules about how a trip is shown.
import { describe, expect, it } from 'vitest';
import { formatDateTime, formatRange, plural } from '../shared/format';
import type { Instruction, Trip } from '../shared/trip';
import {
  fitsRoute,
  groupByMoment,
  groupTrips,
  moveItem,
  withTrip,
  stopLosses,
  timeUntil,
} from '../shared/tripView';

const instruction = (id: string, position: number, at: string | null = null): Instruction => ({
  id,
  stopId: 'a',
  position,
  text: id,
  detail: null,
  moment: 'arrival',
  at,
  mustKnow: false,
  mapUrl: null,
  done: false,
  addedBy: null,
});

const stop = (id: string) => ({
  id,
  position: 0,
  name: id,
  nights: 2,
  timeZone: 'Europe/Rome',
  stayName: null,
  stayNote: null,
  stayMapUrl: null,
  emergencyNumber: null,
  addedBy: null,
  instructions: [],
});

const trip = (id: string, startDate: string): Trip => ({
  id,
  name: id,
  startDate,
  createdAt: '',
  updatedAt: '',
  stops: [stop('a'), stop('b')],
  transports: [],
});

const transport = (fromStopId: string, toStopId: string, departsAt: string | null) => ({
  id: 't',
  fromStopId,
  toStopId,
  departsAt,
  mode: 'train' as const,
  booked: true,
  note: null,
  ticketUrl: null,
});

describe('formatRange', () => {
  it('names the month once within a month', () => {
    expect(formatRange('2027-04-10', '2027-04-18', { weekday: true })).toBe('Sat 10 to Sun 18 April');
  });

  it('names both months and both years when they differ', () => {
    expect(formatRange('2027-04-30', '2027-05-03')).toBe('30 April to 3 May');
    expect(formatRange('2027-12-30', '2028-01-02')).toBe('30 December 2027 to 2 January 2028');
  });

  it('can add the year', () => {
    expect(formatRange('2027-04-10', '2027-04-18', { year: true })).toBe('10 to 18 April 2027');
  });

  it('words times and counts', () => {
    expect(formatDateTime('2027-04-13T10:10')).toBe('Tue 13 April at 10:10');
    expect(plural(1, 'night')).toBe('1 night');
    expect(plural(0, 'stop')).toBe('0 stops');
  });
});

describe('groupByMoment', () => {
  it('puts timed instructions first in time order, then the rest as added', () => {
    const items = [
      instruction('second', 1),
      instruction('late', 2, '2027-04-10T18:00'),
      instruction('first', 0),
      instruction('early', 3, '2027-04-10T09:00'),
    ];
    expect(groupByMoment(items)[0]?.items.map((item) => item.id)).toEqual([
      'early',
      'late',
      'first',
      'second',
    ]);
  });
});

describe('fitsRoute', () => {
  const base = trip('t', '2027-04-10');

  it('accepts neighbours leaving on the departure day or with no time', () => {
    expect(fitsRoute(base, transport('a', 'b', '2027-04-12T10:00'))).toBe(true);
    expect(fitsRoute(base, transport('a', 'b', null))).toBe(true);
  });

  it('rejects another day, another order and a missing stop', () => {
    expect(fitsRoute(base, transport('a', 'b', '2027-04-13T10:00'))).toBe(false);
    expect(fitsRoute(base, transport('b', 'a', null))).toBe(false);
    expect(fitsRoute(base, transport('gone', 'a', null))).toBe(false);
  });
});

describe('trip grouping', () => {
  it('splits past, current, next and later', () => {
    const trips = [
      trip('later', '2027-09-01'),
      trip('past', '2027-01-01'),
      trip('current', '2027-03-30'),
      trip('next', '2027-05-01'),
    ];
    const groups = groupTrips(trips, new Date('2027-04-01T12:00:00Z'));
    expect(groups.past.map((t) => t.id)).toEqual(['past']);
    expect(groups.current.map((t) => t.id)).toEqual(['current']);
    expect(groups.next?.id).toBe('next');
    expect(groups.later.map((t) => t.id)).toEqual(['later']);
  });

  it('says how long until a trip starts', () => {
    const now = new Date('2027-04-01T12:00:00Z');
    expect(timeUntil('2027-04-02', now, 'UTC')).toBe('tomorrow');
    expect(timeUntil('2027-05-13', now, 'UTC')).toBe('in 6 weeks');
  });
});

describe('stop order and losses', () => {
  it('moves one item', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  });

  it('counts what a deleted stop takes with it', () => {
    const withBooking = { ...trip('t', '2027-04-10'), transports: [transport('a', 'b', null)] };
    expect(stopLosses(withBooking, 'b')).toEqual({ instructions: 0, transports: 1 });
  });
});

describe('withTrip', () => {
  const held = { ...trip('t', '2027-04-10'), name: 'held', updatedAt: '2027-01-01T10:00:00.500Z' };
  const answer = (updatedAt: string) => ({ ...held, name: 'answer', updatedAt });

  it('ignores an answer older than the trip already shown', () => {
    expect(withTrip([held], answer('2027-01-01T10:00:00.499Z'))).toEqual([held]);
  });

  it('takes a newer answer and keeps the trips ordered by start date', () => {
    const earlier = trip('earlier', '2027-03-01');
    const result = withTrip([held, earlier], answer('2027-01-01T10:00:00.501Z'));
    expect(result.map((t) => t.name)).toEqual(['earlier', 'answer']);
  });
});
