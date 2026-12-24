// The trip data model and API input schemas, shared by the server and the app.
import { z } from 'zod';
import { isDate, isLocalDateTime, isTimeZone } from './dates';
import { isGoogleMapsUrl, NOT_A_MAPS_LINK } from './mapsLink';

export const MOMENTS = ['before', 'arrival', 'stay', 'leaving'] as const;
export const TRANSPORT_MODES = ['train', 'plane', 'car', 'bus', 'boat', 'other'] as const;
export const MAX_NIGHTS = 365;
export const MAX_STOPS = 50;
export const MAX_INSTRUCTIONS_PER_STOP = 200;
export const MAX_EMERGENCY_NUMBER_LENGTH = 30;

const shortText = z.string().trim().max(200);
const requiredText = shortText.min(1, 'Fill in this field.');
const longText = z.string().trim().max(2000);
const date = z.string().refine(isDate, 'Use a real date.');
const localDateTime = z.string().refine(isLocalDateTime, 'Use a real date and time.');
const mapUrl = z.string().trim().max(2000).refine(isGoogleMapsUrl, NOT_A_MAPS_LINK);
const httpsUrl = z.url({ protocol: /^https$/, error: 'Use a link that starts with https.' }).max(2000);

export const newStopSchema = z.object({
  name: requiredText,
  nights: z.number().int().min(1).max(MAX_NIGHTS),
  timeZone: z.string().refine(isTimeZone, 'Choose a time zone.'),
  stayName: shortText.nullable().optional(),
  stayNote: longText.nullable().optional(),
  stayMapUrl: mapUrl.nullable().optional(),
  /** Typed by the owner; the app never guesses it. */
  emergencyNumber: z.string().trim().max(MAX_EMERGENCY_NUMBER_LENGTH).nullable().optional(),
});
export const stopChangesSchema = newStopSchema.partial();

export const newTripSchema = z.object({
  /** When left out, the server names the trip after its first stop. */
  name: requiredText.optional(),
  startDate: date,
  stops: z.array(newStopSchema).min(1, 'Add at least one destination.').max(MAX_STOPS),
});
export const tripChangesSchema = z.object({ name: requiredText, startDate: date }).partial();
export const stopOrderSchema = z.object({ stopIds: z.array(z.string()).min(1).max(MAX_STOPS) });

export const transportSchema = z.object({
  mode: z.enum(TRANSPORT_MODES),
  /** Local to the stop it leaves from, as YYYY-MM-DDTHH:mm. */
  departsAt: localDateTime.nullable(),
  booked: z.boolean(),
  note: longText.nullable(),
  ticketUrl: httpsUrl.nullable(),
});

const instructionFields = z.object({
  text: z.string().trim().min(1, 'Write what you need to remember.').max(500),
  detail: longText.nullable(),
  moment: z.enum(MOMENTS),
  /** Local to the stop, as YYYY-MM-DDTHH:mm. */
  at: localDateTime.nullable(),
  mustKnow: z.boolean(),
  mapUrl: mapUrl.nullable(),
});
export const newInstructionSchema = instructionFields.partial().required({ text: true });
export const instructionChangesSchema = instructionFields.partial();

/** Ticking has its own request, so that the latest tick wins even when it was made without a connection. */
export const doneSchema = z.object({
  done: z.boolean(),
  /** When the box was ticked, as an ISO time in UTC. */
  changedAt: z.iso.datetime(),
});

export type DoneChange = z.infer<typeof doneSchema>;
export type Moment = (typeof MOMENTS)[number];
export type TransportMode = (typeof TRANSPORT_MODES)[number];
export type NewTrip = z.infer<typeof newTripSchema>;
export type TripChanges = z.infer<typeof tripChangesSchema>;
export type NewStop = z.infer<typeof newStopSchema>;
export type StopChanges = z.infer<typeof stopChangesSchema>;
export type TransportInput = z.infer<typeof transportSchema>;
export type NewInstruction = z.infer<typeof newInstructionSchema>;
export type InstructionChanges = z.infer<typeof instructionChangesSchema>;

export type Instruction = z.infer<typeof instructionFields> & {
  id: string;
  stopId: string;
  position: number;
  done: boolean;
  /** The name of the guest who added it; null for the owner. */
  addedBy: string | null;
  /** Only in answers to a guest: whether their own link added it, so that they may delete it. */
  isMine?: boolean;
};
export type Transport = TransportInput & { id: string; fromStopId: string; toStopId: string };
export type Stop = {
  id: string;
  position: number;
  name: string;
  nights: number;
  timeZone: string;
  stayName: string | null;
  stayNote: string | null;
  stayMapUrl: string | null;
  emergencyNumber: string | null;
  /** The name of the guest who added it; null for the owner. */
  addedBy: string | null;
  instructions: Instruction[];
};
/** Stop dates are never part of the stored trip: calculate them with `scheduleStops`. */
export type Trip = {
  id: string;
  name: string;
  startDate: string;
  createdAt: string;
  updatedAt: string;
  stops: Stop[];
  transports: Transport[];
};
