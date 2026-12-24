// Using a trip without a connection: reading it, ticking off, and catching up afterwards.
import type { Page } from '@playwright/test';
import type { Trip } from '../shared/trip';
import { addInstruction, createTrip, expect, openTrips, PASSCODE, stop, test, unique } from './fixtures';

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

/** The `done` of every tick still waiting on the device. */
function storedTicks(page: Page): Promise<boolean[]> {
  return page.evaluate(
    () =>
      new Promise<boolean[]>((resolve, reject) => {
        const open = indexedDB.open('travel-planner');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('ticks').objectStore('ticks').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve((all.result as { done: boolean }[]).map((tick) => tick.done));
          };
        };
      }),
  );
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

test('a tick is called waiting only once the phone has stored it', async ({ page, context }) => {
  // Holds back every write to the device, as a slow phone would.
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = key === undefined ? put.call(this, value) : put.call(this, value, key);
      if (this.name !== 'ticks') return request;
      const until = performance.now() + 1500;
      const keepOpen = () => {
        if (performance.now() < until) this.count().onsuccess = keepOpen;
      };
      keepOpen();
      return request;
    };
  });
  const trip = await tripWithTwoInstructions(page, '2032-05-10');
  await openAndSave(page, trip);
  await context.setOffline(true);
  await box(page, 'Pick up the keys').check();
  await expect(box(page, 'Pick up the keys')).toBeChecked();
  expect(await page.getByText('1 tick waiting to be sent.').isVisible()).toBe(false);
  await expect(page.getByText('1 tick waiting to be sent.')).toBeVisible();
  await page.reload();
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
  // Only after a reload do the app's requests pass through the service worker.
  await page.reload();
  await expect(page.getByText(SAVED)).toBeVisible();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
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

test('a refused tick stays waiting, is said to wait and is sent again later', async ({ page }) => {
  const trip = await tripWithTwoInstructions(page, '2032-09-10');
  await page.clock.install();
  await openAndSave(page, trip);
  const tooMany = { status: 429, json: { error: { code: 'too_many_attempts', message: 'Wait.' } } };
  await page.route('**/done', (route) => route.fulfill(tooMany));
  await box(page, 'Buy water').check();
  await page.clock.runFor(1_500);
  await expect(page.getByText('1 tick waiting to be sent.')).toBeVisible();
  await page.reload();
  await expect(box(page, 'Buy water')).toBeChecked();

  await page.unroute('**/done');
  await page.clock.runFor(6_000);
  await expect.poll(() => doneOnServer(page, trip)).toEqual([false, true]);
  await expect(page.getByText('waiting to be sent')).toBeHidden();
});

test('a tick changed while the first one is on its way is sent as well', async ({ page }) => {
  const trip = await tripWithTwoInstructions(page, '2032-10-10');
  await openAndSave(page, trip);
  const sent: boolean[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/done', async (route) => {
    sent.push((route.request().postDataJSON() as { done: boolean }).done);
    await held;
    await route.continue();
  });
  await box(page, 'Buy water').check();
  await expect.poll(() => sent).toEqual([true]);
  await box(page, 'Buy water').uncheck();
  // The newer tick is on the device before the first one is answered.
  await expect.poll(() => storedTicks(page)).toEqual([false]);
  release();
  await expect.poll(() => sent).toEqual([true, false]);
  await expect.poll(() => storedTicks(page)).toEqual([]);
  expect(await doneOnServer(page, trip)).toEqual([false, false]);
});

test('signing out in one tab empties the other, also while it is still loading', async ({
  page,
  context,
}) => {
  const trip = await tripWithTwoInstructions(page, '2032-11-10');
  await openAndSave(page, trip);
  await context.route('**/done', (route) => route.abort());
  const other = await context.newPage();
  await other.goto(stopPath(trip));
  await box(page, 'Buy water').check();
  await expect(box(other, 'Buy water')).toBeChecked();

  const late = await context.newPage();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let isAsked = false;
  await late.route('**/api/trips', async (route) => {
    const answer = await route.fetch();
    isAsked = true;
    await held;
    await route.fulfill({ response: answer });
  });
  await late.goto(stopPath(trip));
  await expect.poll(() => isAsked).toBe(true);

  await openTrips(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign out anyway' }).click();
  await expect(other.getByLabel('Passcode')).toBeVisible();
  await expect(late.getByLabel('Passcode')).toBeVisible();
  const answered = late.waitForResponse('**/api/trips');
  release();
  await answered;
  await expect(late.getByLabel('Passcode')).toBeVisible();
  expect(await storedTicks(page)).toEqual([]);

  await other.getByLabel('Passcode').fill(PASSCODE);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(box(other, 'Buy water')).not.toBeChecked();
  await expect(other.getByText('waiting to be sent')).toBeHidden();
});
