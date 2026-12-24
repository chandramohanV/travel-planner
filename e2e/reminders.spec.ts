// Reminders: choosing one, turning on notifications, and what the service worker shows.
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import type { Trip } from '../shared/trip';
import { addInstruction, checkScreen, createTrip, expect, stop, test, unique } from './fixtures';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/test';

/** A push service of our own: nothing is asked of the browser maker. */
async function fakePush(page: Page, answer: NotificationPermission, isSubscribed = false) {
  await page.addInitScript(
    ([permission, endpoint, subscribed]) => {
      let asked: NotificationPermission = subscribed ? 'granted' : 'default';
      let held: unknown = null;
      const create = () => {
        const toJSON = () => ({ endpoint, keys: { p256dh: 'key', auth: 'auth' } });
        return { endpoint, toJSON, unsubscribe: () => Promise.resolve(!(held = null)) };
      };
      if (subscribed) held = create();
      Object.defineProperty(Notification, 'permission', { get: () => asked });
      Notification.requestPermission = () => Promise.resolve((asked = permission as NotificationPermission));
      PushManager.prototype.getSubscription = () => Promise.resolve(held as PushSubscription | null);
      PushManager.prototype.subscribe = () => {
        held = create();
        return Promise.resolve(held as PushSubscription);
      };
    },
    [answer, ENDPOINT, isSubscribed] as const,
  );
  await page.route('**/api/reminders/config', (route) =>
    route.fulfill({ json: { enabled: true, publicKey: 'BPub' } }),
  );
  await page.route('**/api/reminders/subscriptions', (route) => route.fulfill({ status: 204 }));
}

async function newInstruction(page: Page): Promise<{ trip: Trip; path: string }> {
  const created = await createTrip(page, {
    name: unique('Remind'),
    startDate: '2047-04-10',
    stops: [stop('Rome')],
  });
  const trip = await addInstruction(page, created, 0, { text: 'Meet the host' });
  const [first] = trip.stops;
  return { trip, path: `/trips/${trip.id}/stops/${first?.id}/instructions/${first?.instructions[0]?.id}` };
}

test('a reminder is set for a local time and notifications are turned on by a tap', async ({ page }) => {
  await fakePush(page, 'granted');
  const { trip, path } = await newInstruction(page);
  await page.goto(path);
  await page.getByLabel('Remind me', { exact: true }).selectOption('At a set time');
  await page.getByLabel('Remind me at').fill('2047-04-10T11:30');
  await expect(page.getByText('Reminders are off for this device.')).toBeVisible();
  const subscribed = page.waitForRequest('**/api/reminders/subscriptions');
  await page.getByRole('button', { name: 'Turn on reminders' }).click();
  expect((await subscribed).postDataJSON().endpoint).toBe(ENDPOINT);
  await expect(page.getByText('Reminders are on for this device.')).toBeVisible();
  await checkScreen(page, 'Instruction with a reminder');
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByText('Reminder set')).toBeVisible();
  const saved = (await (await page.request.get(`/api/trips/${trip.id}`)).json()) as Trip;
  expect(saved.stops[0]?.instructions[0]?.reminder).toEqual({ kind: 'at', at: '2047-04-10T11:30' });
});

test('a subscription the server refuses is given up, with its message', async ({ page }) => {
  await fakePush(page, 'granted', true);
  await page.route('**/api/reminders/subscriptions', (route) =>
    route.fulfill({ status: 400, json: { error: { code: 'invalid', message: 'Not supported here.' } } }),
  );
  const { path } = await newInstruction(page);
  await page.goto(path);
  await page.getByLabel('Remind me', { exact: true }).selectOption('When I arrive');
  await expect(page.getByText('Not supported here.')).toBeVisible();
  await expect(page.getByText('Reminders are off for this device.')).toBeVisible();
});

test('a service worker that is still installing is waited for', async ({ page }) => {
  await fakePush(page, 'granted');
  await page.addInitScript(() => {
    navigator.serviceWorker.getRegistration = () => Promise.resolve(undefined);
  });
  const { path } = await newInstruction(page);
  await page.goto(path);
  await page.getByLabel('Remind me', { exact: true }).selectOption('When I arrive');
  await expect(page.getByText('Reminders are off for this device.')).toBeVisible();
});

test('refused notifications are explained', async ({ page }) => {
  await fakePush(page, 'denied');
  const { path } = await newInstruction(page);
  await page.goto(path);
  await page.getByLabel('Remind me', { exact: true }).selectOption('When I arrive');
  await page.getByRole('button', { name: 'Turn on reminders' }).click();
  await expect(page.getByText('Notifications are blocked.')).toBeVisible();
});

test('an iPhone is told to add the app to the home screen first', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone)' }),
  );
  const { path } = await newInstruction(page);
  await page.goto(path);
  await page.getByLabel('Remind me', { exact: true }).selectOption('The day before');
  await expect(page.getByText('add the app to your home screen first')).toBeVisible();
});

type Shown = { title: string; tag: string; url: string };

/** The service worker file with a fake browser around it. */
function fakeWorker(answers: (() => unknown)[]) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shown: Shown[] = [];
  const asked: string[] = [];
  const opened: string[] = [];
  const stored = new Map<string, Response>();
  runInNewContext(readFileSync('app/src/offline/serviceWorker.js', 'utf8'), {
    SHELL_VERSION: 'test',
    SHELL_FILES: [],
    AbortSignal,
    Response,
    caches: {
      open: async () => ({
        match: async (key: string) => stored.get(key)?.clone(),
        put: async (key: string, value: Response) => void stored.set(key, value),
      }),
    },
    fetch: async (url: string) => {
      asked.push(url);
      return Response.json(answers.shift()?.());
    },
    self: {
      addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
      registration: {
        showNotification: async (title: string, options: { tag: string; data: { url: string } }) =>
          void shown.push({ title, tag: options.tag, url: options.data.url }),
      },
      clients: { openWindow: async (url: string) => void opened.push(url) },
    },
  });
  async function fire(type: string, event: object) {
    let done: unknown;
    handlers[type]?.({ ...event, waitUntil: (work: unknown) => (done = work) });
    await done;
  }
  return { fire, shown, asked, opened };
}

test('a push always shows a notification, one for each reminder', async () => {
  const due = (instructionId: string) => ({
    tripId: 't',
    tripName: 'Italy',
    stopId: 's',
    stopName: 'Rome',
    instructionId,
    text: `Do ${instructionId}`,
    detail: null,
    claimedAt: '2047-04-10T09:00:00.000Z',
  });
  const worker = fakeWorker([
    () => ({ reminders: [due('a'), due('b')] }),
    () => ({ reminders: [] }),
    () => {
      throw new Error('no connection');
    },
  ]);
  await worker.fire('push', {});
  expect(worker.shown.map((note) => note.tag)).toEqual(['a', 'b']);
  await worker.fire('push', {});
  expect(worker.asked[1]).toBe('/api/reminders/due?since=2047-04-10T09%3A00%3A00.000Z');
  await worker.fire('push', {});
  expect(worker.shown.map((note) => note.title).slice(2)).toEqual(['Travel planner', 'Travel planner']);
  await worker.fire('notificationclick', {
    notification: { close: () => undefined, data: { url: worker.shown[0]?.url } },
  });
  expect(worker.opened).toEqual(['/trips/t/stops/s/instructions/a']);
});
