// Reminders: their settings, the instant each one is due, and what the reminder API takes and returns.
import { z } from 'zod';
import { addDays, isLocalDateTime, localToInstant } from './dates';

export const REMINDER_KINDS = ['none', 'arrival', 'day_before', 'at'] as const;
export const ARRIVAL_REMINDER_TIME = '09:00';
export const DAY_BEFORE_REMINDER_TIME = '18:00';
/** A reminder that could not be sent within this time is dropped. */
export const REMINDER_WINDOW_MS = 12 * 60 * 60 * 1000;

export const reminderSchema = z
  .object({
    kind: z.enum(REMINDER_KINDS),
    /** Local to the stop, as YYYY-MM-DDTHH:mm. Only for `at`. */
    at: z.string().refine(isLocalDateTime, 'Use a real date and time.').nullable().default(null),
  })
  .refine(({ kind, at }) => (kind === 'at') === (at !== null), {
    message: 'Choose a date and time only for a reminder at a set time.',
    path: ['at'],
  });

export const dueQuerySchema = z.object({ since: z.iso.datetime().optional() });
export const pushEndpointSchema = z.object({ endpoint: z.string().max(2000) });
/** The shape of `PushSubscription.toJSON()`. */
export const pushSubscriptionSchema = pushEndpointSchema.extend({
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export type ReminderKind = (typeof REMINDER_KINDS)[number];
export type Reminder = z.infer<typeof reminderSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export type ReminderConfig =
  { enabled: true; publicKey: string } | { enabled: false; publicKey: null; message: string };
export type DueReminder = {
  tripId: string;
  tripName: string;
  stopId: string;
  stopName: string;
  instructionId: string;
  text: string;
  detail: string | null;
  dueAt: string;
  /** When the push was sent; pass the newest one as `since` to ask only for later ones. */
  claimedAt: string;
};

type ReminderTarget = {
  reminder: Reminder;
  /** The instruction's own time, if it has one. */
  instructionAt: string | null;
  arrival: string;
  timeZone: string;
};

/** The local time a reminder is meant for; null when there is none. */
function reminderLocalTime({ reminder, instructionAt, arrival }: ReminderTarget): string | null {
  switch (reminder.kind) {
    case 'none':
      return null;
    case 'arrival':
      return `${arrival}T${ARRIVAL_REMINDER_TIME}`;
    case 'day_before': {
      const day = instructionAt?.slice(0, 10) ?? arrival;
      return `${addDays(day, -1)}T${DAY_BEFORE_REMINDER_TIME}`;
    }
    case 'at':
      return reminder.at;
  }
}

export function reminderInstant(target: ReminderTarget): Date | null {
  const local = reminderLocalTime(target);
  return local ? localToInstant(local, target.timeZone) : null;
}
