// Formats trips as a plain-text document that is readable without the app.
import { lastDay, scheduleStops, type StopDates } from '../shared/dates';
import { plural } from '../shared/format';
import type { ReminderKind } from '../shared/reminders';
import type { InstructionList } from '../shared/lists';
import type { Instruction, Moment, Stop, Transport, Trip } from '../shared/trip';
import { groupByMoment } from '../shared/tripView';

const MOMENT_TITLES: Record<Moment, string> = {
  before: 'Before you go',
  arrival: 'On arrival',
  stay: 'During your stay',
  leaving: 'Before you leave',
};

const REMINDER_TITLES: Record<ReminderKind, string | null> = {
  none: null,
  arrival: 'when I arrive',
  day_before: 'the day before',
  at: null,
};

function readableTime(localDateTime: string): string {
  return localDateTime.replace('T', ' ');
}

function labelled(label: string, value: string | null): string[] {
  return value ? [`${label}: ${value}`] : [];
}

function indent(lines: string[]): string[] {
  return lines.flatMap((line) => line.split('\n')).map((line) => `  ${line}`);
}

function reminderText({ reminder }: Instruction): string | null {
  if (!reminder || reminder.kind === 'none') return null;
  return reminder.at ? readableTime(reminder.at) : REMINDER_TITLES[reminder.kind];
}

function instructionLines(instruction: Instruction): string[] {
  const { text, at, detail, mustKnow, mapUrl, done, addedBy, attachments = [] } = instruction;
  const time = at ? `${readableTime(at)}  ` : '';
  const flags = `${mustKnow ? ' [Must know]' : ''}${done ? ' [Done]' : ''}`;
  return [
    `- ${time}${text}${flags}`,
    ...indent([
      ...(detail ? [detail] : []),
      ...labelled('Map', mapUrl),
      ...labelled('Reminder', reminderText(instruction)),
      ...labelled('Files', attachments.map(({ name }) => name).join(', ')),
      ...labelled('Added by', addedBy),
    ]),
  ];
}

function momentLines(instructions: Instruction[]): string[] {
  return groupByMoment(instructions).flatMap(({ moment, items }) => [
    '',
    `${MOMENT_TITLES[moment]}:`,
    ...items.flatMap(instructionLines),
  ]);
}

function transportLines(transport: Transport, stops: Stop[]): string[] {
  const { mode, fromStopId, toStopId, departsAt, booked, note, ticketUrl } = transport;
  const nameOf = (stopId: string) => stops.find(({ id }) => id === stopId)?.name ?? 'unknown stop';
  return [
    `- ${nameOf(fromStopId)} to ${nameOf(toStopId)} by ${mode} (${booked ? 'booked' : 'not booked'})`,
    ...indent([
      ...labelled('Departs', departsAt && readableTime(departsAt)),
      ...labelled('Note', note),
      ...labelled('Ticket', ticketUrl),
    ]),
  ];
}

function stopLines(stop: Stop, dates: StopDates | undefined): string[] {
  return [
    '',
    `${stop.name} (${dates?.arrival} to ${dates?.departure}, ${plural(stop.nights, 'night')}, ${stop.timeZone})`,
    ...labelled('Added by', stop.addedBy),
    ...labelled('Stay', stop.stayName),
    ...labelled('Stay note', stop.stayNote),
    ...labelled('Stay map', stop.stayMapUrl),
    ...labelled('Emergency number', stop.emergencyNumber),
    ...labelled('Location', stop.latitude != null ? `${stop.latitude}, ${stop.longitude}` : null),
    ...momentLines(stop.instructions),
  ];
}

function tripLines({ name, startDate, stops, transports }: Trip): string[] {
  const schedule = scheduleStops(startDate, stops);
  return [
    name,
    '='.repeat(name.length),
    `${startDate} to ${lastDay(startDate, stops)}`,
    ...stops.flatMap((stop, i) => stopLines(stop, schedule[i])),
    ...(transports.length > 0
      ? ['', 'Transport:', ...transports.flatMap((t) => transportLines(t, stops))]
      : []),
  ];
}

function listLines({ name, items }: InstructionList): string[] {
  return ['', `${name}:`, ...items.map(({ text }) => `- ${text}`)];
}

export function formatTripsAsText(trips: readonly Trip[], lists: readonly InstructionList[] = []): string {
  const tripsText =
    trips.length === 0 ? 'No trips yet.' : trips.map((trip) => tripLines(trip).join('\n')).join('\n\n\n');
  const listsText = lists.length === 0 ? '' : `\n\n\nSaved lists\n${lists.flatMap(listLines).join('\n')}`;
  return `${tripsText}${listsText}\n`;
}
