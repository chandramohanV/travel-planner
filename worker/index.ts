// The Worker: wires the API routes under /api. Static files are served by Cloudflare before this runs.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { authenticate, refuseOtherSites } from './auth/middleware';
import type { AppEnv, Dependencies } from './env';
import { ApiError, errorResponse } from './errors';
import { exportRoutes } from './routes/export';
import { guestRoutes } from './routes/guest';
import { instructionRoutes } from './routes/instructions';
import { placeRoutes } from './routes/places';
import { sessionRoutes } from './routes/session';
import { shareLinkRoutes } from './routes/shareLinks';
import { stopRoutes } from './routes/stops';
import { transportRoutes } from './routes/transports';
import { tripRoutes } from './routes/trips';

const MAX_BODY_BYTES = 100 * 1024;

const securityHeaders = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
});

const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => errorResponse(new ApiError('invalid', 'That is too much text to save at once.')),
});

export function createApp(dependencies: Dependencies) {
  const app = new Hono<AppEnv>().basePath('/api');
  app.use('*', securityHeaders, refuseOtherSites, authenticate(dependencies), limitBody);
  app.route('/session', sessionRoutes(dependencies));
  app.route('/trips', tripRoutes(dependencies));
  app.route('/trips', stopRoutes());
  app.route('/trips', transportRoutes());
  app.route('/trips', instructionRoutes());
  app.route('/trips', shareLinkRoutes());
  app.route('/guest', guestRoutes());
  app.route('/places', placeRoutes(dependencies));
  app.route('/export', exportRoutes());
  app.notFound(() => errorResponse(new ApiError('not_found', 'This does not exist.')));
  app.onError((error) => {
    if (error instanceof ApiError) return errorResponse(error);
    console.error(error);
    return errorResponse(new ApiError('internal', 'Something went wrong. Try again.'));
  });
  return app;
}

export default createApp({ fetch: (url, init) => fetch(url, init), now: () => new Date() });
