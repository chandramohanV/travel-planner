// Every screen passes axe and fits a 320 px phone.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addInstruction, addTransport, createTrip, expect, openTrips, stop, test, unique } from './fixtures';

async function check(page: Page, heading: string | RegExp) {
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

test('screens of a trip with several stops', async ({ page }) => {
  const name = unique('Italy in spring');
  let trip = await createTrip(page, {
    name,
    startDate: '2031-04-10',
    stops: [{ ...stop('Rome', 3), stayName: 'Hotel near Termini' }, stop('Florence'), stop('Venice', 3)],
  });
  trip = await addInstruction(page, trip, 0, {
    text: 'Book Colosseum tickets',
    detail: 'Averylongwordwithoutanyspacesatalltocheckwrappingonsmallphones',
    mustKnow: true,
    mapUrl: 'https://maps.google.com/?q=Colosseum',
  });
  trip = await addTransport(page, trip, 0, '2031-04-13T10:10');
  trip = await addTransport(page, trip, 1, '2031-04-20T10:00');
  const stopPath = `/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
  const screens: [string, string | RegExp][] = [
    ['/', 'Trips'],
    ['/new', 'Where are you going?'],
    [`/trips/${trip.id}`, name],
    [stopPath, 'Rome'],
    [`${stopPath}/edit`, 'Edit Rome'],
    [`${stopPath}/instructions/new`, 'New instruction for Rome'],
    [`${stopPath}/instructions/${trip.stops[0]?.instructions[0]?.id}`, 'Edit instruction'],
    [`/trips/${trip.id}/add-stop`, 'Add a stop'],
    [`/trips/${trip.id}/edit`, 'Edit trip'],
    [`/trips/${trip.id}/transport/${trip.stops[0]?.id}/${trip.stops[1]?.id}`, 'Rome to Florence'],
    ['/nowhere', 'Not found'],
  ];
  for (const [path, heading] of screens) {
    if (path === '/') await openTrips(page);
    else await page.goto(path);
    await check(page, heading);
  }
  await page.goto(`${stopPath}/edit`);
  await page.getByRole('button', { name: 'Delete stop' }).click();
  // The dialog opens once the server has said what would be lost.
  await expect(page.getByRole('dialog')).toBeVisible();
  // The dialog makes the page behind it inert, so only the dialog itself is checked.
  const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(violations).toEqual([]);
});

test('screens of a single destination, a finished trip and sign-in', async ({ page }) => {
  const only = unique('Lisbon');
  const single = await createTrip(page, { startDate: '2031-02-05', stops: [stop(only, 3)] });
  await page.goto(`/trips/${single.id}`);
  await check(page, only);

  const past = await createTrip(page, {
    name: unique('Past'),
    startDate: '2020-04-10',
    stops: [stop('Rome'), stop('Florence')],
  });
  await page.goto(`/trips/${past.id}`);
  await expect(page.getByText('Finished, 10 to 14 April 2020')).toBeVisible();
  await check(page, past.name);

  await page.route('**/api/trips', (route) => route.fulfill({ json: { trips: [] } }));
  await page.goto('/');
  await check(page, 'Trips');

  await page.context().clearCookies();
  await page.goto('/');
  await check(page, 'Travel planner');
});
