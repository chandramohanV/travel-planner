// Sharing one trip: the owner makes links, guests use them, and a link stops or closes.
import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from '@playwright/test';
import type { ShareRole } from '../shared/share';
import type { Trip } from '../shared/trip';
import { addInstruction, createTrip, expect, stop, test, unique } from './fixtures';

const SAVED = 'Saved on this phone, works without signal';

async function sharedTrip(page: Page, startDate = '2043-04-10'): Promise<Trip> {
  const trip = await createTrip(page, {
    name: unique('Summer'),
    startDate,
    stops: [stop('Rome'), stop('Florence')],
  });
  return addInstruction(page, trip, 0, { text: 'Pick up the keys' });
}

async function createLink(page: Page, trip: Trip, guestName: string, role: ShareRole) {
  const response = await page.request.post(`/api/trips/${trip.id}/share-links`, {
    data: { guestName, role },
  });
  expect(response.status()).toBe(201);
  const { link, token } = (await response.json()) as { link: { id: string }; token: string };
  return { id: link.id, token, url: `/g#${token}` };
}

/** A browser of its own, without the owner's cookie or storage. */
async function guestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    timezoneId: 'Europe/Amsterdam',
  });
  return context.newPage();
}

async function openAsGuest(browser: Browser, url: string, trip: Trip): Promise<Page> {
  const guest = await guestPage(browser);
  await guest.goto(url);
  await expect(guest.getByRole('heading', { level: 1, name: trip.name })).toBeVisible();
  return guest;
}

const asGuest = (token: string) => ({ Authorization: `Guest ${token}` });

/** Everything the browser keeps for the site, as one text to search. */
function everythingStored(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const found: unknown[] = [{ ...localStorage }, { ...sessionStorage }, document.documentElement.outerHTML];
    for (const { name = '' } of await indexedDB.databases()) {
      const database = await new Promise<IDBDatabase>((resolve) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
      });
      for (const store of Array.from(database.objectStoreNames)) {
        found.push(
          await new Promise((resolve) => {
            const all = database.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => resolve(all.result);
          }),
        );
      }
      database.close();
    }
    return JSON.stringify(found);
  });
}

async function returnToApp(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

async function checkAccessible(page: Page, heading: string) {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${heading}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${heading} scrolls sideways at 320 px`).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
}

test('the owner creates a view and an edit link, each shown once', async ({ page }) => {
  const trip = await sharedTrip(page);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await expect(page.getByText('All links close at the end of Tue 14 April')).toBeVisible();

  const urls: string[] = [];
  for (const [name, role] of [
    ['Anna', 'Can edit'],
    ['Tom', 'Can view'],
  ]) {
    await page.getByLabel('Their name').fill(name ?? '');
    await page
      .getByText(role ?? '', { exact: true })
      .last()
      .click();
    await page.getByRole('button', { name: 'Create link' }).click();
    const field = page.getByRole('textbox', { name: `Link for ${name}` });
    await expect(field).toHaveValue(/\/g#[\w-]{43}$/);
    await expect(page.getByText('it cannot be shown again').first()).toBeVisible();
    urls.push(await field.inputValue());
  }
  // A second link does not take away one that may not be copied yet.
  await expect(page.getByRole('textbox', { name: /Link for/ })).toHaveCount(2);
  await checkAccessible(page, 'Share this trip');
  await page.getByRole('button', { name: 'Done, hide the link' }).first().click();
  await expect(page.getByRole('textbox', { name: 'Link for Anna' })).toHaveValue(urls[0] ?? '');
  await expect(page.getByRole('textbox', { name: /Link for/ })).toHaveCount(1);
  await page.reload();
  await expect(page.getByText('Anna')).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Link for/ })).toHaveCount(0);
  const token = urls[0]?.split('#')[1] ?? '';
  expect(await everythingStored(page)).not.toContain(token);

  await page.getByRole('link', { name: trip.name }).click();
  await expect(page.getByText('Anna can edit, Tom can view, until 14 April')).toBeVisible();
});

test('a view guest reads the trip and can change nothing', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const { token, url } = await createLink(page, trip, 'Tom', 'view');
  const guest = await guestPage(browser);
  const requested: string[] = [];
  guest.on('request', (request) => requested.push(request.url()));
  await guest.goto(url);

  await expect(guest.getByText('Shared with you, Tom')).toBeVisible();
  await expect(guest.getByText('You can view this trip until Tue 14 April')).toBeVisible();
  await expect(guest.getByText('Pick up the keys')).toBeVisible();
  // The token is gone from the address bar, was never in a request address, and a reload still works.
  await expect(guest).toHaveURL(/\/g\/[0-9a-f]{16}$/);
  expect(await guest.title()).not.toContain(token);
  await guest.reload();
  await expect(guest.getByText('Pick up the keys')).toBeVisible();
  expect(requested.filter((address) => address.split('#')[0]?.includes(token))).toEqual([]);

  await expect(guest.getByRole('checkbox')).toHaveCount(0);
  await expect(guest.getByRole('button')).toHaveCount(0);
  await expect(guest.getByRole('link', { name: /Add|Edit|Share/ })).toHaveCount(0);
  await checkAccessible(guest, trip.name);
  await guest.getByRole('link', { name: /Rome/ }).click();
  await expect(guest.getByRole('heading', { level: 1, name: 'Rome' })).toBeVisible();
  await expect(guest.getByRole('link', { name: /Add|Edit|Share|Trips/ })).toHaveCount(0);
  await guest.goto(`${guest.url()}/instructions/new`);
  await expect(guest.getByRole('heading', { name: 'Not found' })).toBeVisible();

  const refused = await guest.request.post(`/api/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions`, {
    headers: asGuest(token),
    data: { text: 'Sneaked in' },
  });
  expect(refused.status()).toBe(403);
});

test('what an edit guest adds is marked for the owner', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const { url } = await createLink(page, trip, 'Anna', 'edit');
  const guest = await openAsGuest(browser, url, trip);

  await guest.getByRole('link', { name: 'Add instruction in Rome' }).click();
  await guest.getByLabel('What do you need to remember?').fill('Dinner table at 20:00');
  await guest.getByRole('button', { name: 'Save instruction' }).click();
  await expect(guest.getByText('Added by you')).toBeVisible();
  await guest.getByRole('checkbox', { name: 'Done: Pick up the keys' }).check();

  // Only what came through this link can be deleted.
  await guest.getByRole('link', { name: /Pick up the keys/ }).click();
  await expect(guest.getByRole('button', { name: 'Save instruction' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Delete instruction' })).toHaveCount(0);
  await guest.getByRole('link', { name: 'Cancel' }).click();
  await guest.getByRole('link', { name: /Dinner table/ }).click();
  await expect(guest.getByRole('button', { name: 'Delete instruction' })).toBeVisible();
  await guest.getByRole('link', { name: 'Cancel' }).click();
  await guest.getByRole('link', { name: 'Edit stop' }).click();
  await expect(guest.getByRole('button', { name: 'Save stop' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Delete stop' })).toHaveCount(0);

  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}`);
  await expect(page.getByText('Added by Anna')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Done: Pick up the keys' })).toBeChecked();
});

test('a guest cannot reach another trip', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const other = await sharedTrip(page);
  const { token, url } = await createLink(page, trip, 'Anna', 'edit');
  const guest = await openAsGuest(browser, url, trip);

  await guest.goto(`${guest.url()}/trips/${other.id}/stops/${other.stops[0]?.id}`);
  await expect(guest.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(guest.getByText(other.name)).toHaveCount(0);
  for (const path of [`/api/trips/${other.id}`, '/api/trips', '/api/export?format=json']) {
    const response = await guest.request.get(path, { headers: asGuest(token) });
    expect([403, 404], path).toContain(response.status());
    expect(await response.text()).not.toContain(other.name);
  }
});

test('stopping one person leaves the other, and removes the saved copy', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const anna = await createLink(page, trip, 'Anna', 'edit');
  const tom = await createLink(page, trip, 'Tom', 'view');
  const annaPage = await openAsGuest(browser, anna.url, trip);
  const tomPage = await openAsGuest(browser, tom.url, trip);
  await expect(annaPage.getByText(SAVED)).toBeVisible();

  await page.goto(`/trips/${trip.id}/share`);
  await page.getByRole('button', { name: 'Stop sharing with Anna' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop sharing' }).click();
  await expect(page.getByRole('button', { name: 'Stop sharing with Anna' })).toHaveCount(0);

  await returnToApp(annaPage);
  await expect(annaPage.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  const stored = await everythingStored(annaPage);
  expect(stored).not.toContain(trip.name);
  expect(stored).not.toContain('Pick up the keys');
  expect(stored).not.toContain(anna.token);
  await annaPage.reload();
  await expect(annaPage.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();

  await tomPage.reload();
  await expect(tomPage.getByText('Pick up the keys')).toBeVisible();
});

test('a stopped link leaves the list even when the list cannot be reloaded', async ({ page }) => {
  const trip = await sharedTrip(page);
  await createLink(page, trip, 'Anna', 'edit');
  await page.goto(`/trips/${trip.id}/share`);
  const stopAnna = page.getByRole('button', { name: 'Stop sharing with Anna' });
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Stop sharing' });

  const failure = { status: 500, json: { error: { code: 'internal', message: 'Not stopped. Try again.' } } };
  await page.route('**/share-links/*', (route) => route.fulfill(failure));
  await stopAnna.click();
  await confirm.click();
  await expect(dialog.getByText('Not stopped. Try again.')).toBeVisible();

  await page.unroute('**/share-links/*');
  await page.route('**/share-links', (route) => route.abort());
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(stopAnna).toHaveCount(0);
  await expect(page.getByText('Stopped sharing with Anna')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Who has a link' })).toBeFocused();
});

test('after the last day nothing of the trip is left for the guest', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const { token, url } = await createLink(page, trip, 'Anna', 'edit');
  const guest = await openAsGuest(browser, url, trip);
  await expect(guest.getByText(SAVED)).toBeVisible();
  await addInstruction(page, trip, 0, { text: 'Added by the owner later' });
  const added = await guest.request.post(`/api/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions`, {
    headers: asGuest(token),
    data: { text: 'Added from the guest' },
  });
  expect(added.status()).toBe(201);
  const moved = await page.request.patch(`/api/trips/${trip.id}`, { data: { startDate: '2020-04-10' } });
  expect(moved.ok()).toBe(true);

  const answers: Promise<string>[] = [];
  guest.on('response', (response) => {
    if (response.url().includes('/api/')) answers.push(response.text());
  });
  await returnToApp(guest);
  await expect(guest.getByRole('heading', { name: 'This trip has ended' })).toBeVisible();
  await checkAccessible(guest, 'This trip has ended');
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'This trip has ended' })).toBeVisible();
  // Opening the link itself once more says the same.
  await guest.goto(url);
  await expect(guest.getByRole('heading', { name: 'This trip has ended' })).toBeVisible();

  const stored = `${await everythingStored(guest)}${(await Promise.all(answers)).join('')}`;
  for (const secret of [
    trip.name,
    'Pick up the keys',
    'Added by the owner later',
    'Added from the guest',
    token,
    '2020',
  ]) {
    expect(stored).not.toContain(secret);
  }

  await page.goto(`/trips/${trip.id}`);
  // The owner keeps the whole trip, with what the guest added.
  await expect(page.getByText('Including what Anna added')).toBeVisible();
  await expect(page.getByText('3 instructions')).toBeVisible();
  await expect(page.getByText('The link is closed')).toBeVisible();
  await expect(page.getByText('Anna can no longer open it')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Share', exact: true })).toHaveCount(0);
  await page.goto(`/trips/${trip.id}/share`);
  await expect(page.getByText('This trip has ended, so it cannot be shared.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create link' })).toHaveCount(0);
});

test('a guest reads offline until the trip’s closing time has passed', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const { url } = await createLink(page, trip, 'Anna', 'edit');
  const guest = await guestPage(browser);
  await guest.clock.install({ time: new Date('2043-04-12T10:00:00Z') });
  await guest.goto(url);
  await expect(guest.getByText(SAVED)).toBeVisible();

  await guest.context().setOffline(true);
  await guest.reload();
  await expect(guest.getByText('No connection.')).toBeVisible();
  await expect(guest.getByText('Pick up the keys')).toBeVisible();
  await guest.getByRole('checkbox', { name: 'Done: Pick up the keys' }).check();
  await expect(guest.getByText('1 tick waiting to be sent.')).toBeVisible();

  await guest.clock.setSystemTime(new Date('2043-04-15T10:00:00Z'));
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'This trip has ended' })).toBeVisible();
  await expect(guest.getByText('Pick up the keys')).toHaveCount(0);
});

test('a guest who makes too many changes keeps the waiting ticks', async ({ page, browser }) => {
  const trip = await sharedTrip(page);
  const { url } = await createLink(page, trip, 'Anna', 'edit');
  const guest = await openAsGuest(browser, url, trip);
  const tooMany = { status: 429, json: { error: { code: 'too_many_attempts', message: 'Wait.' } } };
  await guest.route('**/done', (route) => route.fulfill(tooMany));
  const box = guest.getByRole('checkbox', { name: 'Done: Pick up the keys' });
  await box.check();
  await expect(guest.getByText('1 tick waiting to be sent.')).toBeVisible();
  await guest.reload();
  await expect(box).toBeChecked();
  await expect(guest.getByText('1 tick waiting to be sent.')).toBeVisible();

  await guest.unroute('**/done');
  await returnToApp(guest);
  await expect(guest.getByText('waiting to be sent')).toBeHidden();
  await expect(box).toBeChecked();
});

test('the owner and a guest in one browser are not mixed', async ({ page, context }) => {
  const trip = await sharedTrip(page);
  const own = await sharedTrip(page);
  const { url } = await createLink(page, trip, 'Tom', 'view');
  await page.goto(`/trips/${own.id}`);
  await expect(page.getByText(SAVED)).toBeVisible();

  expect(await context.cookies()).not.toEqual([]);
  const guest = await context.newPage();
  const sent: Promise<Record<string, string>>[] = [];
  guest.on('response', (response) => {
    if (response.url().includes('/api/')) sent.push(response.request().allHeaders());
  });
  await guest.goto(url);
  await expect(guest.getByText('Shared with you, Tom')).toBeVisible();
  await expect(guest.getByText(own.name)).toHaveCount(0);
  // The owner's cookie is there, but the guest's requests stay a guest's.
  await guest.reload();
  await expect(guest.getByText('Shared with you, Tom')).toBeVisible();
  await expect(guest.getByRole('checkbox')).toHaveCount(0);
  const headers = await Promise.all(sent);
  expect(headers.length).toBeGreaterThan(0);
  for (const header of headers) {
    expect(header.authorization).toMatch(/^Guest /);
    expect(header).not.toHaveProperty('cookie');
  }

  await page.reload();
  await expect(page.getByRole('link', { name: 'Add a stop' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: own.name })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: trip.name })).toBeVisible();
  await expect(guest.getByText(own.name)).toHaveCount(0);
});
