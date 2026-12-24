// The queue of ticks: order, what is kept after a failure, and how waiting ticks show.
import { describe, expect, it } from 'vitest';
import { formatLongWeekday, stillToDo, telHref } from '../shared/onTheRoad';
import { overlayTicks, sendTicks, withTick, type PendingTick, type SendAnswer } from '../shared/tickQueue';
import type { Trip } from '../shared/trip';

const tick = (instructionId: string, changedAt: string, done = true): PendingTick => ({
  tripId: 't',
  instructionId,
  done,
  changedAt,
});

const trip = {
  id: 't',
  stops: [
    {
      instructions: [
        { id: 'a', moment: 'before', done: false },
        { id: 'b', moment: 'before', done: true },
        { id: 'c', moment: 'arrival', done: false },
      ],
    },
  ],
} as unknown as Trip;

function queue(initial: PendingTick[], answer: (tick: PendingTick) => SendAnswer) {
  let held = initial;
  const sent: string[] = [];
  const run = () =>
    sendTicks({
      read: async () => held,
      remove: async (done) => {
        held = held.filter((other) => other !== done);
      },
      send: async (next) => {
        sent.push(next.instructionId);
        return answer(next);
      },
      onSent: () => undefined,
    });
  return { run, sent, left: () => held.map((item) => item.instructionId) };
}

const accepted: SendAnswer = { ok: true, data: trip };
const refused = (code: string): SendAnswer => ({ ok: false, error: { code } });

describe('sending ticks', () => {
  it('sends the oldest first and empties the queue', async () => {
    const { run, sent, left } = queue([tick('b', '2027-01-02'), tick('a', '2027-01-01')], () => accepted);
    await run();
    expect(sent).toEqual(['a', 'b']);
    expect(left()).toEqual([]);
  });

  it.each(['not_signed_in', 'too_many_attempts', 'unreachable', 'internal', 'unexpected'])(
    'keeps everything after %s',
    async (code) => {
      const { run, sent, left } = queue([tick('a', '1'), tick('b', '2')], () => refused(code));
      await run();
      expect(sent).toEqual(['a']);
      expect(left()).toEqual(['a', 'b']);
    },
  );

  it('drops a tick for something that was deleted and goes on', async () => {
    const { run, left } = queue([tick('a', '1'), tick('b', '2')], (next) =>
      next.instructionId === 'a' ? refused('not_found') : accepted,
    );
    await run();
    expect(left()).toEqual([]);
  });
});

describe('waiting ticks', () => {
  it('replaces an earlier tick of the same instruction', () => {
    expect(withTick([tick('a', '1')], tick('a', '2', false))).toEqual([tick('a', '2', false)]);
  });

  it('shows on top of what the server sent', () => {
    const [shown] = overlayTicks([trip], [tick('a', '1'), tick('b', '1', false)]);
    expect(shown?.stops[0]?.instructions.map((item) => item.done)).toEqual([true, false, false]);
    expect(trip.stops[0]?.instructions[0]?.done).toBe(false);
  });
});

describe('on the road', () => {
  it('counts unticked instructions for before leaving', () => {
    expect(stillToDo(trip)).toBe(1);
  });

  it.each([
    ['112', 'tel:112'],
    ['+39 06 (112).45-6', 'tel:+3906112456'],
  ])('links the single number %s', (typed, href) => {
    expect(telHref(typed)).toBe(href);
  });

  it.each([
    '112 / 113',
    '112 113',
    '112 - 118',
    '112 or 113',
    'ask the host',
    '1',
    '1234567890123456',
    '39+06',
  ])('leaves %s as plain text', (typed) => {
    expect(telHref(typed)).toBeNull();
  });

  it('names the day in full', () => {
    expect(formatLongWeekday('2027-04-13')).toBe('Tuesday 13 April');
  });
});
