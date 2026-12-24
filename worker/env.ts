// The Worker's bindings and the values every request carries.
import type { D1Database } from '@cloudflare/workers-types/index';

export type Env = {
  DB: D1Database;
  /** A Worker secret. Sign-in is refused while it is missing or too short. */
  OWNER_PASSCODE?: string;
};

/** Who is asking. Guest links (phase 3) add a second kind that is limited to one trip. */
export type Principal = { kind: 'owner' };

/** Everything the app takes from the outside world, so that tests can replace it. */
export type Dependencies = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
};

export type AppEnv = { Bindings: Env; Variables: { principal: Principal } };
