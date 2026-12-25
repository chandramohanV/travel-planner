// Saving an instruction with its reminder and files, so that a failed step can simply be saved again.
import { isPicture } from '../../../shared/attachments';
import type { Reminder } from '../../../shared/reminders';
import type { NewInstruction, Trip } from '../../../shared/trip';
import { upload, type Result } from '../api/client';
import { api, uploadPath } from '../api/endpoints';
import { makePreview } from './makePreview';

type Job = {
  tripId: string;
  stopId: string;
  /** Null until the instruction exists on the server. */
  instructionId: string | null;
  /** The instructions the stop already had, to tell which one was just added. */
  knownIds: string[];
  fields: NewInstruction;
  /** Null when it stays as it is. */
  reminder: Reminder | null;
  files: File[];
};

type Progress = {
  onSaved: (trip: Trip, instructionId: string) => void;
  onSending: (file: File, share: number) => void;
  onSent: (file: File, trip: Trip) => void;
};

function addedId(trip: Trip, { stopId, knownIds, fields }: Job): string | undefined {
  const instructions = trip.stops.find((stop) => stop.id === stopId)?.instructions ?? [];
  return instructions.find((item) => !knownIds.includes(item.id) && item.text === fields.text)?.id;
}

const kept = <T>(result: Result<T>): Result<T> =>
  result.ok
    ? result
    : {
        ok: false,
        error: { ...result.error, message: `The instruction is saved. ${result.error.message}` },
      };

const attachmentsOf = (trip: Trip, instructionId: string) =>
  trip.stops.flatMap((stop) => stop.instructions).find(({ id }) => id === instructionId)?.attachments ?? [];

/**
 * The trip with a preview of the picture just sent. Without one the list shows the file itself, so a
 * failure is not reported.
 */
async function withPreview(
  trip: Trip,
  { tripId, instructionId }: { tripId: string; instructionId: string },
  file: File,
  knownIds: string[],
): Promise<Trip> {
  const added = attachmentsOf(trip, instructionId).find(
    ({ id, size }) => !knownIds.includes(id) && size === file.size,
  );
  if (!added || !isPicture(added.contentType)) return trip;
  const preview = await makePreview(file);
  if (!preview) return trip;
  const saved = await api.savePreview(tripId, added.id, preview);
  return saved.ok ? saved.data : trip;
}

export async function saveInstruction(job: Job, progress: Progress): Promise<Result<Trip>> {
  const { tripId, stopId, instructionId, fields, reminder, files } = job;
  let result = instructionId
    ? await api.changeInstruction(tripId, instructionId, fields)
    : await api.addInstruction(tripId, stopId, fields);
  if (!result.ok) return result;
  const id = instructionId ?? addedId(result.data, job);
  if (!id) return result;
  progress.onSaved(result.data, id);
  if (reminder) {
    result = await api.setReminder(tripId, id, reminder);
    if (!result.ok) return kept(result);
    progress.onSaved(result.data, id);
  }
  for (const file of files) {
    const knownAttachmentIds = attachmentsOf(result.data, id).map((attachment) => attachment.id);
    progress.onSending(file, 0);
    result = await upload<Trip>(uploadPath(tripId, id, file.name), file, (share) =>
      progress.onSending(file, share),
    );
    if (!result.ok) return kept(result);
    const saved = await withPreview(result.data, { tripId, instructionId: id }, file, knownAttachmentIds);
    result = { ok: true, data: saved };
    progress.onSent(file, saved);
  }
  return result;
}
