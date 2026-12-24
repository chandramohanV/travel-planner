// The plain-text export.
import { describe, expect, it } from 'vitest';
import type { Instruction, Stop, Trip } from '../shared/trip';
import { formatTripsAsText } from '../worker/exportText';

function instruction(position: number, extra: Partial<Instruction>): Instruction {
  const empty = { detail: null, at: null, mustKnow: false, mapUrl: null, done: false, addedBy: null };
  return { id: `i${position}`, stopId: 's1', position, text: '', moment: 'arrival', ...empty, ...extra };
}

function stop(id: string, name: string, extra: Partial<Stop> = {}): Stop {
  const empty = {
    stayName: null,
    stayNote: null,
    stayMapUrl: null,
    emergencyNumber: null,
    addedBy: null,
    instructions: [],
  };
  return { id, position: 0, name, nights: 1, timeZone: 'Europe/Rome', ...empty, ...extra };
}

const trip: Trip = {
  id: 't1',
  name: 'Italy',
  startDate: '2026-12-31',
  createdAt: '',
  updatedAt: '',
  stops: [
    stop('s1', 'Rome', {
      stayName: 'Hotel Sole',
      emergencyNumber: '112',
      instructions: [
        instruction(0, { text: 'Untimed', detail: 'Two\nlines', addedBy: 'Anna' }),
        instruction(1, { text: 'Later', at: '2026-12-31T18:00', mustKnow: true }),
        instruction(2, { text: 'Earlier', at: '2026-12-31T09:00', mapUrl: 'https://maps.app.goo.gl/x' }),
        instruction(3, { text: 'Pack', moment: 'before', done: true }),
      ],
    }),
    stop('s2', 'Florence', { nights: 2 }),
  ],
  transports: [
    {
      id: 'r1',
      fromStopId: 's1',
      toStopId: 's2',
      mode: 'train',
      departsAt: '2027-01-01T10:15',
      booked: true,
      note: 'Seat 4',
      ticketUrl: null,
    },
  ],
};

describe('formatTripsAsText', () => {
  it('lists dates, stay, instructions by moment, transport and map links', () => {
    expect(formatTripsAsText([trip])).toBe(
      `Italy
=====
2026-12-31 to 2027-01-03

Rome (2026-12-31 to 2027-01-01, 1 night, Europe/Rome)
Stay: Hotel Sole
Emergency number: 112

Before you go:
- Pack [Done]

On arrival:
- 2026-12-31 09:00  Earlier
  Map: https://maps.app.goo.gl/x
- 2026-12-31 18:00  Later [Must know]
- Untimed
  Two
  lines
  Added by: Anna

Florence (2027-01-01 to 2027-01-03, 2 nights, Europe/Rome)

Transport:
- Rome to Florence by train (booked)
  Departs: 2027-01-01 10:15
  Note: Seat 4
`,
    );
  });

  it('says so when there is nothing to export', () => {
    expect(formatTripsAsText([])).toBe('No trips yet.\n');
  });
});
