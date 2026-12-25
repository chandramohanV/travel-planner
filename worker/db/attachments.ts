// Attachment rows, and removing from R2 the files that no row points at any more.
import type { D1Database } from '@cloudflare/workers-types/index';
import {
  MAX_ATTACHMENTS_PER_INSTRUCTION,
  MAX_GUEST_LINK_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  type AttachmentType,
} from '../../shared/attachments';
import type { Env } from '../env';

/** The most keys R2 deletes in one call; the daily sweep takes care of any beyond it. */
const MAX_DELETED_KEYS = 1000;

type NewAttachment = {
  id: string;
  instructionId: string;
  name: string;
  contentType: AttachmentType;
  size: number;
  r2Key: string;
  createdAt: string;
  addedByLinkId: string | null;
};

/** Inserts nothing once the instruction, the guest's link or the whole store is full. */
export function insertAttachment(db: D1Database, file: NewAttachment) {
  return db
    .prepare(
      `INSERT INTO attachments
         (id, instruction_id, name, content_type, size, r2_key, created_at, added_by_link_id)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
       WHERE (SELECT COUNT(*) FROM attachments WHERE instruction_id = ?2) < ?9
         AND (SELECT COALESCE(SUM(size + preview_size), 0) FROM attachments) + ?5 <= ?10
         AND (?8 IS NULL OR
           (SELECT COALESCE(SUM(size + preview_size), 0) FROM attachments WHERE added_by_link_id = ?8)
             + ?5 <= ?11)`,
    )
    .bind(
      file.id,
      file.instructionId,
      file.name,
      file.contentType,
      file.size,
      file.r2Key,
      file.createdAt,
      file.addedByLinkId,
      MAX_ATTACHMENTS_PER_INSTRUCTION,
      MAX_TOTAL_ATTACHMENT_BYTES,
      MAX_GUEST_LINK_ATTACHMENT_BYTES,
    );
}

/** Whether a link has no room for a file of this size. */
export async function isLinkFull(db: D1Database, linkId: string, size: number): Promise<boolean> {
  const row = await db
    .prepare(
      'SELECT COALESCE(SUM(size + preview_size), 0) AS total FROM attachments WHERE added_by_link_id = ?',
    )
    .bind(linkId)
    .first<{ total: number }>();
  return (row?.total ?? 0) + size > MAX_GUEST_LINK_ATTACHMENT_BYTES;
}

type NewPreview = { attachmentId: string; r2Key: string; size: number };

/**
 * Writes nothing unless the attachment is a picture without a preview and there is room for it, both in
 * the whole store and for the link that added the picture.
 */
export function insertPreview(db: D1Database, preview: NewPreview) {
  return db
    .prepare(
      `UPDATE attachments SET preview_key = ?2, preview_size = ?3
       WHERE id = ?1 AND preview_key IS NULL AND content_type LIKE 'image/%'
         AND (SELECT COALESCE(SUM(size + preview_size), 0) FROM attachments) + ?3 <= ?4
         AND (added_by_link_id IS NULL OR
           (SELECT COALESCE(SUM(other.size + other.preview_size), 0) FROM attachments other
              WHERE other.added_by_link_id = attachments.added_by_link_id) + ?3 <= ?5)`,
    )
    .bind(
      preview.attachmentId,
      preview.r2Key,
      preview.size,
      MAX_TOTAL_ATTACHMENT_BYTES,
      MAX_GUEST_LINK_ATTACHMENT_BYTES,
    );
}

export function findPreview(db: D1Database, attachmentId: string) {
  return db
    .prepare(
      `SELECT preview_key AS "key", preview_size AS size FROM attachments
       WHERE id = ? AND preview_key IS NOT NULL`,
    )
    .bind(attachmentId)
    .first<{ key: string; size: number }>();
}

type Owner = { tripId: string } | { stopId: string } | { instructionId: string } | { attachmentId: string };

function ownerFilter(owner: Owner): { where: string; id: string } {
  if ('tripId' in owner) return { where: 's.trip_id = ?', id: owner.tripId };
  if ('stopId' in owner) return { where: 's.id = ?', id: owner.stopId };
  if ('instructionId' in owner) return { where: 'i.id = ?', id: owner.instructionId };
  return { where: 'a.id = ?', id: owner.attachmentId };
}

/** The R2 keys of the files and previews below one thing. Read them before deleting it. */
export async function fileKeys(db: D1Database, owner: Owner): Promise<string[]> {
  const { where, id } = ownerFilter(owner);
  const { results } = await db
    .prepare(
      `SELECT a.r2_key AS "key", a.preview_key AS "previewKey" FROM attachments a
       JOIN instructions i ON i.id = a.instruction_id JOIN stops s ON s.id = i.stop_id WHERE ${where}`,
    )
    .bind(id)
    .all<{ key: string; previewKey: string | null }>();
  return results.flatMap(({ key, previewKey }) => (previewKey ? [key, previewKey] : [key]));
}

async function unreferenced(db: D1Database, keys: string[]): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT r2_key AS "key" FROM attachments WHERE r2_key IN (SELECT value FROM json_each(?1))
       UNION ALL
       SELECT preview_key FROM attachments WHERE preview_key IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(keys))
    .all<{ key: string }>();
  const used = new Set(results.map(({ key }) => key));
  return keys.filter((key) => !used.has(key));
}

/**
 * Deletes those of the objects that no attachment points at, as a file or as a preview, so call it after the rows are gone. A failure
 * is only logged: the daily sweep finds the file again.
 */
export async function deleteFiles({ DB, FILES }: Env, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    const orphans = await unreferenced(DB, keys.slice(0, MAX_DELETED_KEYS));
    if (orphans.length > 0) await FILES.delete(orphans);
  } catch (error) {
    console.warn('Deleting files failed', error);
  }
}
