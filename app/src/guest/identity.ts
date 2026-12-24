// Which guest link this tab is for. Runs once, before anything is drawn.
import { guestKeyFromPath, tokenFromHash } from '../../../shared/guestLink';
import { actAsGuest } from '../api/client';
import { createDevice, type Device } from '../offline/device';

export type ClosedReason = 'ended' | 'gone';

export type GuestIdentity = {
  device: Device;
  /** Where the app's own addresses start, or null when the link must stay in the address bar. */
  basename: string | null;
  closed: ClosedReason | null;
};

const TOKEN_KEY = 'token';
const KEY_LENGTH = 16;

async function keyOf(token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, KEY_LENGTH);
}

const deviceFor = (key: string) => createDevice(`travel-planner-guest-${key}`);

/** A link that was opened here before: its token comes from the device. */
async function reopen(key: string): Promise<GuestIdentity> {
  const device = deviceFor(key);
  const basename = `/g/${key}`;
  // Without storage there is no token to reopen with, and the link has to be opened again.
  const closed = await device.readClosed<ClosedReason>().catch(() => null);
  const token = closed ? null : await device.read<string>(TOKEN_KEY).catch(() => null);
  if (!token) return { device, basename, closed: closed ?? 'gone' };
  actAsGuest(token);
  return { device, basename, closed: null };
}

/**
 * A link that was just opened. Its token leaves the address bar only once it is stored, so that reloading
 * the page still works.
 */
async function arrive(token: string): Promise<GuestIdentity> {
  const key = await keyOf(token);
  const device = deviceFor(key);
  actAsGuest(token);
  try {
    const closed = await device.readClosed<ClosedReason>();
    if (!closed) await device.write(TOKEN_KEY, token);
    window.history.replaceState(null, '', `/g/${key}`);
    return { device, basename: `/g/${key}`, closed };
  } catch {
    // No storage here: the link stays in the address bar and works for as long as it is there.
    return { device, basename: null, closed: null };
  }
}

export async function openGuestIdentity({ pathname, hash }: Location): Promise<GuestIdentity> {
  const token = tokenFromHash(hash);
  if (token) return arrive(token);
  const key = guestKeyFromPath(pathname);
  if (key) return reopen(key);
  return { device: deviceFor('none'), basename: null, closed: 'gone' };
}
