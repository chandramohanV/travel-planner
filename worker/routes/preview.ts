// The trip as a change will leave it, used to recalculate reminders in the same write.
import type { Instruction, StopChanges, Trip, TripChanges } from '../../shared/trip';

/** Absent means unchanged, as in the database write. */
function merged<T extends object>(value: T, changes: object): T {
  const given = Object.entries(changes).filter(([, change]) => change !== undefined);
  return { ...value, ...Object.fromEntries(given) };
}

export function withTripChanges(trip: Trip, changes: TripChanges): Trip {
  return merged(trip, changes);
}

export function withStopChanges(trip: Trip, stopId: string, changes: StopChanges): Trip {
  return { ...trip, stops: trip.stops.map((stop) => (stop.id === stopId ? merged(stop, changes) : stop)) };
}

export function withoutStop(trip: Trip, stopId: string): Trip {
  if (trip.stops.length === 1) return trip;
  return { ...trip, stops: trip.stops.filter((stop) => stop.id !== stopId) };
}

export function withStopOrder(trip: Trip, stopIds: string[]): Trip {
  const stops = [...trip.stops].sort((a, b) => stopIds.indexOf(a.id) - stopIds.indexOf(b.id));
  return { ...trip, stops };
}

export function withInstructionChanges(
  trip: Trip,
  instructionId: string,
  changes: Partial<Instruction>,
): Trip {
  return {
    ...trip,
    stops: trip.stops.map((stop) => ({
      ...stop,
      instructions: stop.instructions.map((instruction) =>
        instruction.id === instructionId ? merged(instruction, changes) : instruction,
      ),
    })),
  };
}
