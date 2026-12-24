// Using a trip without a connection: reading it, ticking off, and catching up afterwards.
import type { Page } from '@playwright/test';
import type { Trip } from '../shared/trip';
import { addInstruction, createTrip, expect, PASSCODE, stop, test, unique } from './fixtures';

const SAVED = 'Saved on this phone, works without signal';

async function tripWithTwoInstructions(page: Page, startDate: string): Promise<Trip> {
  let trip = await createTrip(page, {
    name: unique('Offline'),
    startDate,
    stops: [stop('Rome'), stop('Florence')],
  });
  trip = await addInstruction(page, trip, 0, { text: 'Pick up the keys' });
  return addInstruction(page, trip, 0, { text: 'Buy water', moment: 'before' });
}

const stopPath = (trip: Trip) => `/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
const box = (page: Page, text: string) => page.getByRole('checkbox', { name: `Done: ${text}` });

async function doneOnServer(page: Page, trip: Trip): Promise<boolean[]> {
  const response = await page.request.get(`/api/trips/${trip.id}`);
  // Between signing out and in again the server answers with an error instead of the trip.
  if (!response.ok()) return [];
  const loaded = (await response.json()) as Trip;
  return loaded.stops[0]?.instructions.map((item) => item.done) ?? [];
}

async function openAndSave(page: Page, trip: Trip) {
  await page.goto(stopPath(trip));
  await expect(page.getByText(SAVED)).toBeVisible();
}

test('in airplane mode a trip opened before shows every instruction', async ({ page, context }) => {
  const trip = await tripWithTwoInstructions(page, '2032-04-10');
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText(SAVED)).toBeVisible();

  await context.setOffline(true);
  // A page that was never visited: the app comes from the device, and so do the trips.
  await page.goto(stopPath(trip));
  await expect(page.getByText('No connection.')).toBeVisible();
  await expect(page.getByText('Pick up the keys')).toBeVisible();
  await expect(page.getByText('Buy water')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Buy water')).toBeVisible();

  await page.getByRole('link', { name: 'Add instruction' }).click();
  await page.getByLabel('What do you need to remember?').fill('Typed without signal');
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByText('This needs a connection.')).toBeVisible();
  await expect(page.getByLabel('What do you need to remember?')).toHaveValue('Typed without signal');
});

test('ticks made without a connection survive a reload and are sent later', async ({ page, context }) => {
  const trip = await tripWithTwoInstructions(page, '2032-05-10');
  await openAndSave(page, trip);
  await context.setOffline(true);
  await box(page, 'Pick up the keys').check();
  await expect(page.getByText('1 tick waiting to be sent.')).toBeVisible();
  await page.reload();
  await expect(box(page, 'Pick up the keys')).toBeChecked();
  await expect(page.getByText('1 tick waiting to be sent.')).toBeVisible();
  expect(await doneOnServer(page, trip)).toEqual([false, false]);

  await context.setOffline(false);
  await expect.poll(() => doneOnServer(page, trip)).toEqual([true, false]);
  await expect(page.getByText('No connection.')).toBeHidden();
  await expect(box(page, 'Pick up the keys')).toBeChecked();
});

test('a session that ended keeps the waiting ticks until the next sign-in', async ({ page, context }) => {
  const trip = await tripWithTwoInstructions(page, '2032-06-10');
  await openAndSave(page, trip);
  await context.setOffline(true);
  await box(page, 'Buy water').check();
  await expect(page.getByText('1 tick waiting to be sent.')).toBeVisible();

  await context.clearCookies();
  await context.setOffline(false);
  await expect(page.getByLabel('Passcode')).toBeVisible();
  await page.getByLabel('Passcode').fill(PASSCODE);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect.poll(() => doneOnServer(page, trip)).toEqual([false, true]);
  await expect(box(page, 'Buy water')).toBeChecked();
});

test('signing out warns about unsent ticks and removes the saved trips', async ({ page, context }) => {
  const trip = await tripWithTwoInstructions(page, '2032-07-10');
  await openAndSave(page, trip);
  // The server refuses nothing, but the tick does not arrive.
  await page.route('**/done', (route) => route.abort());
  await box(page, 'Buy water').check();
  await page.getByRole('link', { name: trip.name }).click();
  await page.getByRole('link', { name: 'Trips', exact: true }).first().click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('dialog')).toContainText('1 tick');
  await page.getByRole('button', { name: 'Sign out anyway' }).click();
  await expect(page.getByLabel('Passcode')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('nothing is saved on this phone yet')).toBeVisible();
});

test('the app can be installed and never stores answers of the server', async ({ page }) => {
  const trip = await tripWithTwoInstructions(page, '2032-08-10');
  await openAndSave(page, trip);
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/' });
  for (const { src } of manifest.icons as { src: string }[]) {
    expect((await page.request.get(src)).headers()['content-type']).toContain('image/png');
  }
  const stored = await page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const requests = await (await caches.open(name)).keys();
      paths.push(...requests.map((request) => new URL(request.url).pathname));
    }
    return paths;
  });
  expect(stored).toContain('/');
  expect(stored.filter((path) => path.startsWith('/api'))).toEqual([]);
});
