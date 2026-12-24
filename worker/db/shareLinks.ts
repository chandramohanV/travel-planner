// Guest links: stored by the hash of their token, stopped by the owner, closed when the trip ends.
import type { D1Database } from '@cloudflare/workers-types/index';
import { TRIP_ENDED_MESSAGE } from '../../shared/guestLink';
import { closesAt, type NewShareLink, type ShareLink, type ShareStatus } from '../../shared/share';
import type { Trip } from '../../shared/trip';
import { ApiError } from '../errors';

export type LinkRecord = NewShareLink & {
  id: string;
  tripId: string;
  createdAt: string;
  stoppedAt: string | null;
  closedAt: string | null;
};

const SELECT_LINK = `SELECT id, trip_id AS "tripId", guest_name AS "guestName", role,
  created_at AS "createdAt", stopped_at AS "stoppedAt", closed_at AS "closedAt" FROM share_links`;

function statusOf({ stoppedAt, closedAt }: LinkRecord): ShareStatus {
  if (stoppedAt) return 'stopped';
  return closedAt ? 'ended' : 'open';
}

function toShareLink(record: LinkRecord): ShareLink {
  const { id, tripId, guestName, role, createdAt } = record;
  return { id, tripId, guestName, role, createdAt, status: statusOf(record) };
}

/** What a guest is told. A stopped, unknown or deleted link gives the same neutral answer. */
export function linkClosed(reason: 'ended' | 'gone'): ApiError {
  return new ApiError('link_closed', reason === 'ended' ? TRIP_ENDED_MESSAGE : 'This link no longer works.');
}

export function linkClosedFor(record: LinkRecord | null): ApiError {
  return linkClosed(record && statusOf(record) === 'ended' ? 'ended' : 'gone');
}

export function isOpen(record: LinkRecord): boolean {
  return statusOf(record) === 'open';
}

export function findLinkByTokenHash(db: D1Database, tokenHash: string): Promise<LinkRecord | null> {
  return db.prepare(`${SELECT_LINK} WHERE token_hash = ?`).bind(tokenHash).first<LinkRecord>();
}

export function findLink(db: D1Database, linkId: string): Promise<LinkRecord | null> {
  return db.prepare(`${SELECT_LINK} WHERE id = ?`).bind(linkId).first<LinkRecord>();
}

/**
 * If the trip has ended, closes its links for good. Call it on the trip as it is now before showing it
 * to a guest and before changing it, so that no later change of dates can reopen a link.
 */
export async function closeLinksIfEnded(db: D1Database, trip: Trip, now: Date): Promise<boolean> {
  if (now.getTime() < closesAt(trip).getTime()) return false;
  await db
    .prepare('UPDATE share_links SET closed_at = ? WHERE trip_id = ? AND closed_at IS NULL')
    .bind(now.toISOString(), trip.id)
    .run();
  return true;
}

export async function listLinks(db: D1Database, tripId: string): Promise<ShareLink[]> {
  const { results } = await db
    .prepare(`${SELECT_LINK} WHERE trip_id = ? ORDER BY created_at, id`)
    .bind(tripId)
    .all<LinkRecord>();
  return results.map(toShareLink);
}

export async function insertLink(
  db: D1Database,
  tripId: string,
  { guestName, role }: NewShareLink,
  tokenHash: string,
  now: Date,
): Promise<ShareLink> {
  const id = crypto.randomUUID();
  const createdAt = now.toISOString();
  await db
    .prepare(
      `INSERT INTO share_links (id, trip_id, guest_name, role, token_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, tripId, guestName, role, tokenHash, createdAt)
    .run();
  return { id, tripId, guestName, role, createdAt, status: 'open' };
}

const MAX_USES = 120;
const USE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Counts one change or lookup made through a link, in one statement. False, and nothing written, once the
 * link has used up its window.
 */
export async function countLinkUse(db: D1Database, linkId: string, now: Date): Promise<boolean> {
  const windowOver = '(window_started_at IS NULL OR window_started_at <= ?2)';
  const result = await db
    .prepare(
      `UPDATE share_links SET
         window_uses = CASE WHEN ${windowOver} THEN 1 ELSE window_uses + 1 END,
         window_started_at = CASE WHEN ${windowOver} THEN ?3 ELSE window_started_at END
       WHERE id = ?1 AND (${windowOver} OR window_uses < ?4)`,
    )
    .bind(linkId, new Date(now.getTime() - USE_WINDOW_MS).toISOString(), now.toISOString(), MAX_USES)
    .run();
  return result.meta.changes > 0;
}

/** False when the trip has no such link. */
export async function stopLink(db: D1Database, tripId: string, linkId: string, now: Date): Promise<boolean> {
  const result = await db
    .prepare('UPDATE share_links SET stopped_at = COALESCE(stopped_at, ?) WHERE id = ? AND trip_id = ?')
    .bind(now.toISOString(), linkId, tripId)
    .run();
  return result.meta.changes > 0;
}
