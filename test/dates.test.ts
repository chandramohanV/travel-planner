// Calendar rules.
import { describe, expect, it } from 'vitest';
import { addDays, isDate, isLocalDateTime, lastDay, localDateTimeAt, scheduleStops } from '../shared/dates';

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
