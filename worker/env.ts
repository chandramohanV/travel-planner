// The Worker's bindings and the values every request carries.
import type { D1Database } from '@cloudflare/workers-types/index';
import type { ShareRole } from '../shared/share';

export type Env = {
  DB: D1Database;
  /** A Worker secret. Sign-in is refused while it is missing or too short. */
  OWNER_PASSCODE?: string;
};

/** Someone holding an open link to one trip. */
export type Guest = { kind: 'guest'; linkId: string; tripId: string; role: ShareRole; guestName: string };
export type Principal = { kind: 'owner' } | Guest;

/** Everything the app takes from the outside world, so that tests can replace it. */
export type Dependencies = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
};

export type AppEnv = { Bindings: Env; Variables: { principal: Principal; clock: Dependencies['now'] } };
