// What the Today screen shows at a given moment.
import { describe, expect, it } from 'vitest';
import { todayView, type TodayItem, type TodayView } from '../shared/today';
import type { Instruction, Stop, Transport, Trip } from '../shared/trip';

let position = 0;
function note(text: string, extra: Partial<Instruction> = {}): Instruction {
  const empty = { detail: null, at: null, mustKnow: false, mapUrl: null, done: false, addedBy: null };
  position += 1;
  return { id: text, stopId: '', position, text, moment: 'arrival', ...empty, ...extra };
}

function stop(name: string, timeZone: string, instructions: Instruction[]): Stop {
  const empty = { stayName: null, stayNote: null, stayMapUrl: null, emergencyNumber: null, addedBy: null };
  return { id: name, position: 0, name, nights: 2, timeZone, instructions, ...empty };
}

function transport(from: string, to: string, departsAt: string | null): Transport {
  const empty = { booked: true, note: null, ticketUrl: null };
  return { id: from, fromStopId: from, toStopId: to, mode: 'train', departsAt, ...empty };
}

function trip(stops: Stop[], transports: Transport[] = [], startDate = '2027-04-10'): Trip {
  return { id: startDate, name: 'Trip', startDate, createdAt: '', updatedAt: '', stops, transports };
}

/** London on 10 to 12 April (UTC+1), then Rome until 14 April (UTC+2). */
function twoZones(): Trip {
  const london = stop('London', 'Europe/London', [
    note('Collect the card'),
    note('Buy a ticket', { moment: 'before' }),
    note('Museum', { moment: 'stay', at: '2027-04-11T14:00' }),
    note('Leave the hotel', { moment: 'leaving', at: '2027-04-12T09:15', mustKnow: true }),
    note('Return the key', { moment: 'leaving' }),
  ]);
  const rome = stop('Rome', 'Europe/Rome', [
    note('Buy a city card'),
    note('Meet the host', { at: '2027-04-12T15:00' }),
    note('Cash for tax', { moment: 'stay', mustKnow: true }),
    note('Dinner', { moment: 'stay', at: '2027-04-12T20:00' }),
  ]);
  return trip([london, rome], [transport('London', 'Rome', '2027-04-12T10:10')]);
}

const label = (item: TodayItem) => (item.kind === 'transport' ? `to ${item.to.name}` : item.instruction.text);

function viewAt(instant: string, trips = [twoZones()]): TodayView {
  const view = todayView(trips, new Date(instant));
  if (!view) throw new Error('No trip is under way.');
  return view;
}

const shown = (view: TodayView) => ({ now: view.now.map(label), next: view.next.map(label) });

describe('todayView', () => {
  it.each([
    ['before the first stop has its first day', '2027-04-09T22:59:00Z'],
    ['after the last day in the last zone', '2027-04-14T22:00:00Z'],
  ])('shows nothing %s', (_case, instant) => {
    expect(todayView([twoZones()], new Date(instant))).toBeNull();
  });

  it('starts at midnight in the first zone and lasts through the last day in the last zone', () => {
    expect(viewAt('2027-04-09T23:00:00Z')).toMatchObject({ date: '2027-04-10', stop: { name: 'London' } });
    expect(viewAt('2027-04-14T21:59:00Z')).toMatchObject({ date: '2027-04-14', stop: { name: 'Rome' } });
  });

  it('shows arrival items on the first day, not the things for before the trip', () => {
    expect(shown(viewAt('2027-04-10T12:00:00Z'))).toEqual({ now: ['Collect the card'], next: [] });
  });

  it('shows only what has a time today in the middle of a stay', () => {
    expect(shown(viewAt('2027-04-11T08:00:00Z'))).toEqual({ now: ['Museum'], next: [] });
  });

  it('keeps an overdue item for an hour', () => {
    expect(shown(viewAt('2027-04-11T14:00:00Z')).now).toEqual(['Museum']);
    expect(shown(viewAt('2027-04-11T14:01:00Z')).now).toEqual([]);
  });

  it('runs a moving day from leaving, over the journey, to arriving', () => {
    const view = viewAt('2027-04-12T06:00:00Z');
    expect(view).toMatchObject({ stop: { name: 'London' }, movingTo: { name: 'Rome' } });
    expect(shown(view)).toEqual({
      now: ['Leave the hotel'],
      next: ['Return the key', 'to Rome', 'Buy a city card', 'Meet the host', 'Dinner'],
    });
  });

  it('shows the must-know items of both stops on a moving day', () => {
    const { mustKnow } = viewAt('2027-04-12T06:00:00Z');
    expect(mustKnow.map((g) => [g.stop.name, g.instructions.map((i) => i.text)])).toEqual([
      ['London', ['Leave the hotel']],
      ['Rome', ['Cash for tax']],
    ]);
    expect(viewAt('2027-04-11T06:00:00Z').mustKnow.map((g) => g.stop.name)).toEqual(['London']);
  });

  it('compares times as instants after crossing a time zone', () => {
    // The train leaves at 10:10 in London, 09:10 UTC. Rome's 15:00 is 13:00 UTC and 20:00 is 18:00 UTC.
    expect(shown(viewAt('2027-04-12T09:10:00Z')).next).toContain('to Rome');
    expect(shown(viewAt('2027-04-12T09:11:00Z'))).toEqual({
      now: ['Buy a city card'],
      next: ['Meet the host', 'Dinner'],
    });
    const later = twoZones();
    for (const item of later.stops.flatMap((s) => s.instructions))
      item.done = item.text === 'Buy a city card';
    expect(shown(viewAt('2027-04-12T13:59:00Z', [later])).now).toEqual(['Meet the host']);
    expect(shown(viewAt('2027-04-12T14:01:00Z', [later])).now).toEqual(['Dinner']);
  });

  it('leaves out ticked items but keeps ticked must-know items', () => {
    const ticked = twoZones();
    for (const item of ticked.stops.flatMap((s) => s.instructions)) item.done = true;
    const view = viewAt('2027-04-12T06:00:00Z', [ticked]);
    expect(shown(view)).toEqual({ now: ['to Rome'], next: [] });
    expect(view.mustKnow).toHaveLength(2);
  });

  it('shows the trip that started last when two are under way', () => {
    const newer = trip([stop('Oslo', 'Europe/Oslo', [])], [], '2027-04-11');
    expect(viewAt('2027-04-11T12:00:00Z', [twoZones(), newer]).trip.id).toBe('2027-04-11');
  });
});
