// Reminder settings, the stored instant of each one, and claiming the due ones.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types/index';
import { scheduleStops } from '../../shared/dates';
import { REMINDER_WINDOW_MS, reminderInstant, type DueReminder, type Reminder } from '../../shared/reminders';
import type { Instruction, Trip } from '../../shared/trip';

/** The most one run or one answer handles; the rest follow a minute later. */
const MAX_DUE = 50;

export function setReminder(db: D1Database, instructionId: string, { kind, at }: Reminder) {
  return db
    .prepare('UPDATE instructions SET remind_kind = ?, remind_at = ? WHERE id = ?')
    .bind(kind, at, instructionId);
}

function hasReminder({ reminder }: Instruction): boolean {
  return reminder !== undefined && reminder.kind !== 'none';
}

/** When each instruction of the trip is to be reminded of, by instruction id. */
export function reminderInstants(trip: Trip): Map<string, string> {
  const schedule = scheduleStops(trip.startDate, trip.stops);
  const instants = new Map<string, string>();
  trip.stops.forEach((stop, index) => {
    const arrival = schedule[index]?.arrival ?? trip.startDate;
    for (const { id, at, reminder } of stop.instructions) {
      if (!reminder) continue;
      const instant = reminderInstant({ reminder, instructionAt: at, arrival, timeZone: stop.timeZone });
      if (instant) instants.set(id, instant.toISOString());
    }
  });
  return instants;
}

/** Stores the instants of the trip as it will be, clearing the ones of reminders that were switched off. */
export function reminderStatements(db: D1Database, before: Trip, after: Trip): D1PreparedStatement[] {
  const instants = reminderInstants(after);
  const had = before.stops.flatMap((stop) => stop.instructions.filter(hasReminder));
  const ids = new Set([...had.map(({ id }) => id), ...instants.keys()]);
  if (ids.size === 0) return [];
  const rows = [...ids].map((id) => ({ id, utc: instants.get(id) ?? null }));
  return [
    db
      .prepare(
        `UPDATE instructions SET remind_at_utc = j.value ->> 'utc' FROM json_each(?) AS j
         WHERE instructions.id = j.value ->> 'id'`,
      )
      .bind(JSON.stringify(rows)),
  ];
}

function windowStart(now: Date): string {
  return new Date(now.getTime() - REMINDER_WINDOW_MS).toISOString();
}

export const CLAIM_DUE_SQL = `UPDATE instructions SET reminder_sent_for = remind_at_utc, reminder_claimed_at = ?1
  WHERE id IN (
    SELECT id FROM instructions
    WHERE remind_at_utc IS NOT NULL AND remind_at_utc > ?2 AND remind_at_utc <= ?1
      AND done = 0 AND reminder_sent_for IS NOT remind_at_utc
    ORDER BY remind_at_utc LIMIT ?3
  ) RETURNING id`;

/** Marks due reminders as sent in one statement, so that overlapping runs never take the same one. */
export async function claimDue(db: D1Database, now: Date): Promise<string[]> {
  const { results } = await db
    .prepare(CLAIM_DUE_SQL)
    .bind(now.toISOString(), windowStart(now), MAX_DUE)
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}

/** Gives back what was claimed at `claimedAt`, so that a later run tries again. */
export async function releaseClaims(db: D1Database, ids: string[], claimedAt: Date): Promise<void> {
  await db
    .prepare(
      `UPDATE instructions SET reminder_sent_for = NULL, reminder_claimed_at = NULL
       WHERE reminder_claimed_at = ? AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(claimedAt.toISOString(), JSON.stringify(ids))
    .run();
}

/** Reminders claimed for sending that are still recent and not ticked off, newest first. */
export async function findDue(db: D1Database, now: Date): Promise<DueReminder[]> {
  const { results } = await db
    .prepare(
      `SELECT t.id AS "tripId", t.name AS "tripName", s.id AS "stopId", s.name AS "stopName",
         i.id AS "instructionId", i.text, i.detail, i.remind_at_utc AS "dueAt"
       FROM instructions i JOIN stops s ON s.id = i.stop_id JOIN trips t ON t.id = s.trip_id
       WHERE i.remind_at_utc IS NOT NULL AND i.remind_at_utc > ?2 AND i.remind_at_utc <= ?1
         AND i.done = 0 AND i.reminder_sent_for IS i.remind_at_utc
       ORDER BY i.remind_at_utc DESC LIMIT ?3`,
    )
    .bind(now.toISOString(), windowStart(now), MAX_DUE)
    .all<DueReminder>();
  return results;
}
