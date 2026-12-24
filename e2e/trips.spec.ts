// Entering trips on a phone, finding them again, and keeping them private.
import { PASSCODE, expect, openTrips, routeNames, signIn, test, unique } from './fixtures';
import type { Page } from '@playwright/test';

async function enterTrip(page: Page, startDate: string, names: string[]) {
  await page.goto('/new');
  await page.getByLabel('Leaving on').fill(startDate);
  for (const name of names) {
    await page.getByLabel('Destination', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
}

test('a one-stop and a four-stop trip stay after a reload and show on a second device', async ({
  page,
  browser,
}) => {
  const only = unique('Lisbon');
  const four = [unique('Rome'), 'Florence', 'Venice', 'Milan'];

  await enterTrip(page, '2031-04-10', [only]);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: only })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Stops' })).toHaveCount(0);

  await enterTrip(page, '2031-05-10', four);
  await page.reload();
  await expect(routeNames(page)).toHaveText(four);
  await expect(page.getByText('Sat 10 to Wed 14 May, 4 stops, 4 nights')).toBeVisible();

  const secondDevice = await browser.newContext();
  const other = await secondDevice.newPage();
  await other.goto('/');
  await other.getByLabel('Passcode').fill(PASSCODE);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await other.getByRole('link', { name: 'Trips', exact: true }).click();
  await expect(other.getByRole('link', { name: new RegExp(only) })).toBeVisible();
  await expect(other.getByRole('link', { name: new RegExp(four[0] ?? '') })).toBeVisible();
  await secondDevice.close();
});

test('a picked place sets the time zone of the stop', async ({ page }) => {
  const name = unique('Kyoto');
  await page.route('**/api/places?*', (route) =>
    route.fulfill({
      json: { places: [{ name, region: 'Kansai', country: 'Japan', timeZone: 'Asia/Tokyo' }] },
    }),
  );
  await page.goto('/new');
  await page.getByLabel('Destination', { exact: true }).fill('Kyo');
  await page.getByRole('button', { name: /Kansai, Japan/ }).click();
  await page.getByRole('button', { name: 'Create trip' }).click();
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Time zone')).toHaveValue('Asia/Tokyo');
});

test('a failed save keeps what was typed and says what to do', async ({ page }) => {
  const name = unique('Porto');
  await page.goto('/new');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.route('**/api/trips', (route) => route.abort());
  await page.getByLabel('Destination', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.getByRole('alert')).toContainText('This needs a connection');
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue(name);
});

test('without signing in there is no trip data', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  expect((await page.request.get('/api/export?format=json')).status()).toBe(401);
  const home = await page.goto('/');
  expect(home?.headers()['content-security-policy']).toContain("default-src 'self'");
  await expect(page.getByLabel('Passcode')).toBeVisible();
  await page.getByLabel('Passcode').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).not.toBeEmpty();
  await context.close();
});

test('an ended session asks to sign in again and keeps what was typed', async ({ page, browser }) => {
  const name = unique('Ghent');
  await page.goto('/new');
  await page.getByLabel('Destination', { exact: true }).fill(name);
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Create trip' }).click();
  await page.getByLabel('Passcode').fill(PASSCODE);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue(name);
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other.request);
  await openTrips(other);
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(other.getByLabel('Passcode')).toBeVisible();
  await context.close();
});
