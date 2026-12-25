// The Worker: wires the API routes under /api. Static files are served by Cloudflare before this runs.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { authenticate, refuseOtherSites } from './auth/middleware';
import type { AppEnv, Dependencies, Env } from './env';
import { ApiError, errorResponse } from './errors';
import { attachmentRoutes } from './routes/attachments';
import { bookingImportRoutes } from './routes/bookingImport';
import { exportRoutes } from './routes/export';
import { guestRoutes } from './routes/guest';
import { instructionRoutes } from './routes/instructions';
import { listRoutes, stopListRoutes } from './routes/lists';
import { reminderRoutes } from './routes/reminders';
import { sessionRoutes } from './routes/session';
import { shareLinkRoutes } from './routes/shareLinks';
import { stopRoutes } from './routes/stops';
import { transportRoutes } from './routes/transports';
import { tripRoutes } from './routes/trips';
import { runScheduled } from './scheduled';

const MAX_BODY_BYTES = 100 * 1024;

const securityHeaders = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
});

const limitJsonBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => errorResponse(new ApiError('invalid', 'That is too much text to save at once.')),
});

/** Uploads of files and previews count their own bytes against their own limits. */
const UPLOADS = [
  { method: 'POST', path: /^\/api\/trips\/[^/]+\/instructions\/[^/]+\/attachments$/ },
  { method: 'PUT', path: /^\/api\/trips\/[^/]+\/attachments\/[^/]+\/preview$/ },
];
const limitBody = createMiddleware<AppEnv>(async (c, next) =>
  UPLOADS.some(({ method, path }) => c.req.method === method && path.test(c.req.path))
    ? next()
    : limitJsonBody(c, next),
);

export function createApp(dependencies: Dependencies) {
  const app = new Hono<AppEnv>().basePath('/api');
  app.use('*', securityHeaders, refuseOtherSites, authenticate(dependencies), limitBody);
  app.route('/session', sessionRoutes(dependencies));
  app.route('/trips', tripRoutes(dependencies));
  app.route('/trips', stopRoutes());
  app.route('/trips', transportRoutes());
  app.route('/trips', instructionRoutes());
  app.route('/trips', shareLinkRoutes());
  app.route('/trips', stopListRoutes());
  app.route('/trips', attachmentRoutes());
  app.route('/trips', bookingImportRoutes());
  app.route('/lists', listRoutes(dependencies));
  app.route('/reminders', reminderRoutes());
  app.route('/guest', guestRoutes());
  app.route('/export', exportRoutes());
  app.notFound(() => errorResponse(new ApiError('not_found', 'This does not exist.')));
  app.onError((error) => {
    if (error instanceof ApiError) return errorResponse(error);
    console.error(error);
    return errorResponse(new ApiError('internal', 'Something went wrong. Try again.'));
  });
  return app;
}

const dependencies: Dependencies = { fetch: (url, init) => fetch(url, init), now: () => new Date() };
const app = createApp(dependencies);

export default {
  fetch: app.fetch,
  scheduled: ({ cron }: { cron: string }, env: Env) => runScheduled(cron, env, dependencies),
};
