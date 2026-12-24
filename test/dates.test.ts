// Calendar rules.
import { describe, expect, it } from 'vitest';
import {
  addDays,
  isDate,
  isLocalDateTime,
  lastDay,
  localDateTimeAt,
  localToInstant,
  scheduleStops,
} from '../shared/dates';

describe('addDays', () => {
  it.each([
    ['2027-01-31', 1, '2027-02-01'],
    ['2027-02-28', 1, '2027-03-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2027-03-27', 2, '2027-03-29'],
  ])('%s plus %i day(s) is %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});

describe('scheduleStops', () => {
  it('starts each stop on the day the previous one ends, across a new year', () => {
    expect(scheduleStops('2026-12-30', [{ nights: 2 }, { nights: 3 }])).toEqual([
      { arrival: '2026-12-30', departure: '2027-01-01' },
      { arrival: '2027-01-01', departure: '2027-01-04' },
    ]);
    expect(lastDay('2026-12-30', [{ nights: 2 }, { nights: 3 }])).toBe('2027-01-04');
  });

  it('ends a trip without stops on its start date', () => {
    expect(lastDay('2027-05-01', [])).toBe('2027-05-01');
  });
});

describe('isDate', () => {
  it('rejects days that do not exist', () => {
    expect(isDate('2027-02-29')).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2027-04-31')).toBe(false);
  });
});

describe('localToInstant', () => {
  it.each([
    ['2027-01-15T12:00', 'Europe/Rome', '2027-01-15T11:00'],
    ['2027-07-15T12:00', 'Europe/Rome', '2027-07-15T10:00'],
    ['2027-07-15T12:00', 'Asia/Kathmandu', '2027-07-15T06:15'],
    ['2027-07-15T00:30', 'Pacific/Auckland', '2027-07-14T12:30'],
    // Clocks jump from 02:00 to 03:00: 02:30 does not exist and moves on an hour.
    ['2027-03-28T01:59', 'Europe/Rome', '2027-03-28T00:59'],
    ['2027-03-28T02:30', 'Europe/Rome', '2027-03-28T01:30'],
    ['2027-03-28T03:00', 'Europe/Rome', '2027-03-28T01:00'],
    // Clocks go back from 03:00 to 02:00: 02:30 happens twice and the first is meant.
    ['2027-10-31T02:30', 'Europe/Rome', '2027-10-31T00:30'],
    ['2027-10-31T03:00', 'Europe/Rome', '2027-10-31T02:00'],
    ['2027-11-07T01:30', 'America/New_York', '2027-11-07T05:30'],
    ['2027-03-14T02:30', 'America/New_York', '2027-03-14T07:30'],
  ])('%s in %s is %s UTC', (local, timeZone, utc) => {
    expect(localToInstant(local, timeZone).toISOString()).toBe(`${utc}:00.000Z`);
  });
});

describe('the years a trip can have', () => {
  it.each([
    ['1899-12-31', false],
    ['1900-01-01', true],
    ['2200-12-31', true],
    ['2201-01-01', false],
  ])('%s is allowed: %s', (date, allowed) => {
    expect(isDate(date)).toBe(allowed);
    expect(isLocalDateTime(`${date}T10:00`)).toBe(allowed);
  });
});

describe('localDateTimeAt', () => {
  it('gives the wall-clock time of the zone', () => {
    expect(localDateTimeAt(new Date('2026-12-31T23:30:00Z'), 'Europe/Rome')).toBe('2027-01-01T00:30');
  });
});
