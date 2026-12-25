// Files on instructions and the previews of pictures: upload, open and delete. Every request is checked against the trip.
import { Hono, type Context } from 'hono';
import {
  isPicture,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_INSTRUCTION,
  MAX_GUEST_LINK_ATTACHMENT_BYTES,
  MAX_PREVIEW_BYTES,
  PREVIEW_TYPE,
  type Attachment,
} from '../../shared/attachments';
import type { Instruction } from '../../shared/trip';
import { accessTrip, attachmentOf, instructionOf } from '../access';
import {
  deleteFiles,
  fileKeys,
  findPreview,
  insertAttachment,
  insertPreview,
  isLinkFull,
} from '../db/attachments';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { cleanFileName, contentDisposition, detectType, readAtMost } from '../files/content';
import { changeTrip, saveAndRespond } from './respond';

const PATH = '/:tripId/attachments/:attachmentId';
const PREVIEW_PATH = `${PATH}/preview`;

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

function checkMayAddPreview(c: Context<AppEnv>, { isMine, contentType, hasPreview }: Attachment): void {
  if (c.get('principal').kind === 'guest' && !isMine) {
    throw new ApiError('not_allowed', 'You can only add a preview to a file that you added.');
  }
  if (!isPicture(contentType)) throw new ApiError('invalid', 'Only a picture has a preview.');
  if (hasPreview) throw new ApiError('invalid', 'This picture already has a preview.');
}

async function readPreview(c: Context<AppEnv>): Promise<Uint8Array> {
  const stream = c.req.raw.body;
  const bytes = stream && (await readAtMost(stream, MAX_PREVIEW_BYTES));
  if (!bytes || detectType(bytes) !== PREVIEW_TYPE) {
    throw new ApiError('invalid', 'A preview is a JPEG picture of at most 100 KB.');
  }
  return bytes;
}

async function storedObject(c: Context<AppEnv>, key: string | undefined) {
  const object = key ? await c.env.FILES.get(key) : null;
  if (!object) throw new ApiError('not_found', 'This file is no longer available.');
  // The same stream at run time; only the two libraries' declarations of it differ.
  return object.body as unknown as ReadableStream;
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
      // The file's own key comes before that of its preview.
      const [key] = await fileKeys(c.env.DB, { attachmentId: id });
      return c.body(await storedObject(c, key), 200, {
        'Content-Type': contentType,
        'Content-Length': String(size),
        'Content-Disposition': contentDisposition(name),
        'Content-Security-Policy': contentPolicy(contentType),
      });
    })
    .get(PREVIEW_PATH, async (c) => {
      const { id } = attachmentOf(await accessTrip(c), c.req.param('attachmentId'));
      const preview = await findPreview(c.env.DB, id);
      if (!preview) throw new ApiError('not_found', 'This picture has no preview.');
      return c.body(await storedObject(c, preview.key), 200, {
        'Content-Type': PREVIEW_TYPE,
        'Content-Length': String(preview.size),
        'Content-Security-Policy': contentPolicy(PREVIEW_TYPE),
      });
    })
    .put(PREVIEW_PATH, async (c) => {
      const attachment = attachmentOf(await accessTrip(c), c.req.param('attachmentId'));
      checkMayAddPreview(c, attachment);
      const bytes = await readPreview(c);
      const r2Key = crypto.randomUUID();
      await c.env.FILES.put(r2Key, bytes);
      try {
        const changed = await changeTrip(c, [
          insertPreview(c.env.DB, { attachmentId: attachment.id, r2Key, size: bytes.length }),
        ]);
        if (!(await fileKeys(c.env.DB, { attachmentId: attachment.id })).includes(r2Key)) {
          throw new ApiError('invalid', 'There is no room for this preview, or the picture already has one.');
        }
        return c.json(changed);
      } finally {
        // Removes the preview only when no row took it.
        await deleteFiles(c.env, [r2Key]);
      }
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
