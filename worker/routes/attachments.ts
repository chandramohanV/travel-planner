// Files on instructions: upload, open and delete. Every request is checked against the trip.
import { Hono, type Context } from 'hono';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_INSTRUCTION,
  MAX_GUEST_LINK_ATTACHMENT_BYTES,
} from '../../shared/attachments';
import type { Instruction } from '../../shared/trip';
import { accessTrip, attachmentOf, instructionOf } from '../access';
import { deleteFiles, fileKeys, insertAttachment, isLinkFull } from '../db/attachments';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { cleanFileName, contentDisposition, detectType, readAtMost } from '../files/content';
import { changeTrip, saveAndRespond } from './respond';

const PATH = '/:tripId/attachments/:attachmentId';

const instructionFull = () =>
  new ApiError('invalid', `An instruction can have at most ${MAX_ATTACHMENTS_PER_INSTRUCTION} files.`);

/** Why the insert wrote nothing. */
async function refusal(c: Context<AppEnv>, instruction: Instruction, size: number): Promise<ApiError> {
  if ((instruction.attachments?.length ?? 0) >= MAX_ATTACHMENTS_PER_INSTRUCTION) return instructionFull();
  const principal = c.get('principal');
  if (principal.kind === 'guest' && (await isLinkFull(c.env.DB, principal.linkId, size))) {
    const limit = MAX_GUEST_LINK_ATTACHMENT_BYTES / (1024 * 1024);
    return new ApiError(
      'invalid',
      `Your link can add at most ${limit} MB of files. Delete one of yours first.`,
    );
  }
  return new ApiError('invalid', 'There is no room for more files.');
}

/** Chrome refuses to show a PDF in a sandbox; anything else stays in one. */
function contentPolicy(contentType: string): string {
  return contentType === 'application/pdf' ? "default-src 'none'" : "default-src 'none'; sandbox";
}

async function readUpload(c: Context<AppEnv>) {
  const stream = c.req.raw.body;
  const bytes = stream && (await readAtMost(stream, MAX_ATTACHMENT_BYTES));
  if (stream && !bytes) throw new ApiError('invalid', 'Choose a file of at most 10 MB.');
  const contentType = bytes && detectType(bytes);
  if (!bytes || !contentType) {
    throw new ApiError('invalid', 'Choose a PDF or a photo (JPEG, PNG, WebP or HEIC).');
  }
  return { bytes, contentType };
}

export function attachmentRoutes() {
  return new Hono<AppEnv>()
    .post('/:tripId/instructions/:instructionId/attachments', async (c) => {
      const instruction = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      if ((instruction.attachments?.length ?? 0) >= MAX_ATTACHMENTS_PER_INSTRUCTION) throw instructionFull();
      const { bytes, contentType } = await readUpload(c);
      const principal = c.get('principal');
      const id = crypto.randomUUID();
      const r2Key = crypto.randomUUID();
      await c.env.FILES.put(r2Key, bytes);
      try {
        const changed = await changeTrip(c, [
          insertAttachment(c.env.DB, {
            id,
            instructionId: instruction.id,
            name: cleanFileName(c.req.query('name') ?? ''),
            contentType,
            size: bytes.length,
            r2Key,
            createdAt: c.get('clock')().toISOString(),
            addedByLinkId: principal.kind === 'guest' ? principal.linkId : null,
          }),
        ]);
        if ((await fileKeys(c.env.DB, { attachmentId: id })).length === 0) {
          throw await refusal(c, instructionOf(changed, instruction.id), bytes.length);
        }
        return c.json(changed, 201);
      } finally {
        // Removes the file only when no row for it was written.
        await deleteFiles(c.env, [r2Key]);
      }
    })
    .get(PATH, async (c) => {
      const { id, name, contentType, size } = attachmentOf(await accessTrip(c), c.req.param('attachmentId'));
      const [key] = await fileKeys(c.env.DB, { attachmentId: id });
      const file = key ? await c.env.FILES.get(key) : null;
      if (!file) throw new ApiError('not_found', 'This file is no longer available.');
      // The same stream at run time; only the two libraries' declarations of it differ.
      return c.body(file.body as unknown as ReadableStream, 200, {
        'Content-Type': contentType,
        'Content-Length': String(size),
        'Content-Disposition': contentDisposition(name),
        'Content-Security-Policy': contentPolicy(contentType),
      });
    })
    .delete(PATH, async (c) => {
      const attachment = attachmentOf(await accessTrip(c), c.req.param('attachmentId'));
      if (c.get('principal').kind === 'guest' && !attachment.isMine) {
        throw new ApiError('not_allowed', 'You can only delete files that you added.');
      }
      const keys = await fileKeys(c.env.DB, { attachmentId: attachment.id });
      const remove = c.env.DB.prepare('DELETE FROM attachments WHERE id = ?').bind(attachment.id);
      const response = await saveAndRespond(c, [remove]);
      await deleteFiles(c.env, keys);
      return response;
    });
}
