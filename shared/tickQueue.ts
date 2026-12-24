// Ticks that the server has not confirmed yet: how they show and in which order they are sent. Pure.
import type { Trip } from './trip';

/** One entry per instruction: a newer tick replaces the older one. */
export type PendingTick = { tripId: string; instructionId: string; done: boolean; changedAt: string };

export type SendAnswer = { ok: true; data: Trip } | { ok: false; error: { code: string } };

export type TickSender = {
  read: () => Promise<PendingTick[]>;
  /** Removes the entry only if it was not replaced by a newer tick in the meantime. */
  remove: (tick: PendingTick) => Promise<void>;
  send: (tick: PendingTick) => Promise<SendAnswer>;
  onSent: (trip: Trip) => void;
};

/** What was ticked no longer exists, so there is nothing left to send it to. */
const GONE = 'not_found';

export function oldestFirst(ticks: readonly PendingTick[]): PendingTick[] {
  return [...ticks].sort((a, b) => a.changedAt.localeCompare(b.changedAt));
}

export function withTick(ticks: readonly PendingTick[], tick: PendingTick): PendingTick[] {
  return [...ticks.filter((other) => other.instructionId !== tick.instructionId), tick];
}

export function overlayTicks(trips: Trip[], ticks: readonly PendingTick[]): Trip[] {
  if (ticks.length === 0) return trips;
  const done = new Map(ticks.map((tick) => [tick.instructionId, tick.done]));
  return trips.map((trip) => ({
    ...trip,
    stops: trip.stops.map((stop) => ({
      ...stop,
      instructions: stop.instructions.map((item) => ({ ...item, done: done.get(item.id) ?? item.done })),
    })),
  }));
}

/** Sends the queue one by one. Any failure other than "gone" stops here and keeps what is left. */
export async function sendTicks({ read, remove, send, onSent }: TickSender): Promise<void> {
  for (;;) {
    const [next] = oldestFirst(await read());
    if (!next) return;
    const answer = await send(next);
    if (answer.ok) onSent(answer.data);
    else if (answer.error.code !== GONE) return;
    await remove(next);
  }
}
