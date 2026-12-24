// The address of a guest link and what the app reads back from it. Pure.

/** What a guest is told after closing; the app tells it apart from a stopped link by these words. */
export const TRIP_ENDED_MESSAGE = 'This trip has ended.';

/** 32 random bytes in base64url. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
/** The local name of a link on a device: a piece of the token's hash, which says nothing about the token. */
const GUEST_KEY_PATTERN = /^\/g\/([0-9a-f]{16})(\/|$)/;

/** The token sits in the fragment, which a browser never sends to a server. */
export function guestLinkUrl(origin: string, token: string): string {
  return `${origin}/g#${token}`;
}

export function isGuestPath(pathname: string): boolean {
  return pathname === '/g' || pathname.startsWith('/g/');
}

export function tokenFromHash(hash: string): string | null {
  const token = hash.replace(/^#/, '');
  return TOKEN_PATTERN.test(token) ? token : null;
}

export function guestKeyFromPath(pathname: string): string | null {
  return GUEST_KEY_PATTERN.exec(pathname)?.[1] ?? null;
}
