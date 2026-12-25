// Shared setup: a signed-in page and trips created through the API, so tests stay independent.
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test as base,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import type { NewStop, NewTrip, Trip } from '../shared/trip';

export const PASSCODE = 'local-development-passcode';

export const test = base.extend<object, object>({
  // Every context, also those a test opens itself, so that no test ever asks a real place service.
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await stubPlaceServices(context);
        return context;
      };
      await use(browser);
    },
    { scope: 'worker' },
  ],
  page: async ({ page }, use) => {
    await signIn(page.request);
    await page.route('https://tile.openstreetmap.org/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL }),
    );
    await use(page);
  },
});

export { expect };

type StubPlace = {
  name: string;
  region: string;
  country: string;
  timeZone: string;
  latitude?: number;
  longitude?: number;
};

/** Stands in for the three place services. With `query`, only that text finds the places. */
export async function stubPlaceServices(
  target: Page | BrowserContext,
  places: StubPlace[] = [],
  query?: string,
) {
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await target.route('https://photon.komoot.io/**', (route) =>
    route.fulfill({ headers, json: { features: [] } }),
  );
  await target.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({ headers, json: { timezone: 'Europe/Rome' } }),
  );
  await target.route('https://geocoding-api.open-meteo.com/**', (route) => {
    const typed = new URL(route.request().url()).searchParams.get('name');
    const matches = query === undefined || typed === query ? places : [];
    const results = matches.map(({ region, timeZone, ...place }) => ({
      ...place,
      admin1: region,
      timezone: timeZone,
    }));
    return route.fulfill({ headers, json: { results } });
  });
}

/** A one-pixel PNG: a map tile and a photo to attach. */
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** Accessible, and not wider than the smallest phone. */
export async function checkScreen(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${name} scrolls sideways at 320 px`).toBeLessThanOrEqual(0);
  if (viewport) await page.setViewportSize(viewport);
}

export async function signIn(request: APIRequestContext): Promise<void> {
  const response = await request.post('/api/session', { data: { passcode: PASSCODE } });
  expect(response.status()).toBe(204);
}

export const unique = (name: string) => `${name} ${Math.random().toString(36).slice(2, 7)}`;

export function stop(name: string, nights = 2): NewStop {
  return { name, nights, timeZone: 'Europe/Rome' };
}

async function send(request: APIRequestContext, method: 'post' | 'put', path: string, data: unknown) {
  const response = await request[method](path, { data });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy();
  return (await response.json()) as Trip;
}

export function createTrip(page: Page, trip: NewTrip): Promise<Trip> {
  return send(page.request, 'post', '/api/trips', trip);
}

export function addInstruction(page: Page, trip: Trip, stopIndex: number, data: object): Promise<Trip> {
  const stopId = trip.stops[stopIndex]?.id;
  return send(page.request, 'post', `/api/trips/${trip.id}/stops/${stopId}/instructions`, data);
}

export function addTransport(
  page: Page,
  trip: Trip,
  from: number,
  departsAt: string | null,
  note = 'Seat 12',
): Promise<Trip> {
  const path = `/api/trips/${trip.id}/transports/${trip.stops[from]?.id}/${trip.stops[from + 1]?.id}`;
  const transport = { mode: 'train', departsAt, booked: true, note, ticketUrl: null };
  return send(page.request, 'put', path, transport);
}

/** Trips, also when the app opens on Today because some test has a trip under way. */
export async function openTrips(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('link', { name: 'Trips', exact: true }).click();
}

/** The boards of the route, in the order shown. */
export const routeNames = (page: Page) => page.getByRole('main').locator('.board__name');
