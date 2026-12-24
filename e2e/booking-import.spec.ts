// Adding from a pasted booking email. The AI model is not available locally, so its answer is mocked.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { BookingSuggestion } from '../shared/bookingImport';
import type { Trip } from '../shared/trip';
import { addTransport, createTrip, expect, stop, test, unique } from './fixtures';

const EMAIL = 'Your booking: Hotel Sol, Venice, 13 April. Train at 10:10.';
const ROUTE = '**/api/trips/*/booking-suggestions';

function italy(page: Page, startDate = '2044-04-10'): Promise<Trip> {
  return createTrip(page, {
    name: unique('Booked'),
    startDate,
    stops: [stop('Rome'), stop('Florence'), stop('Venice')],
  });
}

const flags = { date: '2044-04-12', checkTime: false, outsideTrip: false };

/** The id of a stop the test itself created. */
function stopId(trip: Trip, index: number): string {
  const found = trip.stops[index];
  if (!found) throw new Error(`The trip has no stop ${index}.`);
  return found.id;
}

function hotel(atStop: string | null, text = 'Check in at Hotel Sol'): BookingSuggestion {
  const instruction = { text, detail: 'Reference AB12', moment: 'arrival' as const, at: null };
  return {
    kind: 'instruction',
    ...flags,
    stopId: atStop,
    instruction: { ...instruction, mustKnow: false, mapUrl: null },
  };
}

function train(trip: Trip): BookingSuggestion {
  return {
    kind: 'transport',
    ...flags,
    fromStopId: stopId(trip, 0),
    toStopId: stopId(trip, 1),
    transport: {
      mode: 'train',
      departsAt: '2044-04-12T10:10',
      booked: true,
      note: 'Coach 4',
      ticketUrl: null,
    },
  };
}

async function findBookings(page: Page, trip: Trip, suggestions: BookingSuggestion[]) {
  await page.route(ROUTE, (route) => route.fulfill({ json: { suggestions } }));
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Add from a booking email' }).click();
  await page.getByLabel('Text of the booking email').fill(EMAIL);
  await page.getByRole('button', { name: 'Find bookings' }).click();
}

const card = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });

async function savedTrip(page: Page, trip: Trip): Promise<Trip> {
  const response = await page.request.get('/api/trips');
  const { trips } = (await response.json()) as { trips: Trip[] };
  const saved = trips.find((other) => other.id === trip.id);
  if (!saved) throw new Error('The trip is gone.');
  return saved;
}

async function checkAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'scrolls sideways at 320 px').toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
}

test('adds an instruction and transport, and ignores the rest', async ({ page }) => {
  const trip = await italy(page);
  const venice = stopId(trip, 2);
  await findBookings(page, trip, [hotel(venice), train(trip), hotel(venice, 'City tax in cash')]);
  await expect(page.getByRole('status').filter({ hasText: 'Found 3 bookings' })).toBeVisible();
  await checkAccessible(page);
  await page.screenshot({ path: test.info().outputPath('results.png'), fullPage: true });

  const hotelCard = card(page, 'Check in at Hotel Sol');
  await hotelCard.getByRole('button', { name: 'Add to Venice' }).click();
  await expect(hotelCard.getByText('Added to Venice.')).toBeFocused();
  await expect(hotelCard.getByRole('button')).toHaveCount(0);

  const trainCard = card(page, 'Journey from Rome to Florence');
  await trainCard.getByRole('button', { name: 'Add train to Florence' }).click();
  await expect(trainCard.getByText('Added train to Florence.')).toBeVisible();

  const taxCard = card(page, 'City tax in cash');
  await taxCard.getByRole('button', { name: 'Ignore' }).click();
  await expect(taxCard.getByText('Ignored.')).toBeVisible();

  const saved = await savedTrip(page, trip);
  expect(saved.stops[2]?.instructions.map((i) => i.text)).toEqual(['Check in at Hotel Sol']);
  expect(saved.transports).toMatchObject([{ mode: 'train', note: 'Coach 4' }]);
});

test('marks what the trip already has when the email is searched again', async ({ page }) => {
  const trip = await italy(page);
  await findBookings(page, trip, [hotel(stopId(trip, 2)), train(trip)]);
  const hotelCard = card(page, 'Check in at Hotel Sol');
  const trainCard = card(page, 'Journey from Rome to Florence');
  await hotelCard.getByRole('button', { name: 'Add to Venice' }).click();
  await trainCard.getByRole('button', { name: 'Add train to Florence' }).click();
  await expect(trainCard.getByText('Added train to Florence.')).toBeVisible();

  await page.getByRole('button', { name: 'Find bookings' }).click();
  await expect(hotelCard.getByText('Already in this trip.')).toBeVisible();
  await expect(trainCard.getByText('Already in this trip.')).toBeVisible();
  await hotelCard.getByRole('button', { name: 'Add to Venice' }).click();
  await expect(hotelCard.getByText('Added to Venice.')).toBeVisible();
  expect((await savedTrip(page, trip)).stops[2]?.instructions).toHaveLength(2);
});

test('asks for the stop and the time when they are unsure', async ({ page }) => {
  const trip = await italy(page);
  await findBookings(page, trip, [{ ...hotel(null), checkTime: true, outsideTrip: true }]);
  const found = card(page, 'Check in at Hotel Sol');
  await expect(found.getByText('This date is outside your trip.')).toBeVisible();
  await expect(found.getByText('Check the time in your email.')).toBeVisible();
  await found.getByRole('button', { name: 'Add to a stop' }).click();
  await expect(found.getByText('Choose a stop first.')).toBeVisible();
  await checkAccessible(page);

  await found.getByLabel('Which stop?').selectOption({ label: 'Florence' });
  await found.getByLabel('Date and time (optional)').fill('2044-04-12T15:00');
  await found.getByRole('button', { name: 'Add to Florence' }).click();
  await expect(found.getByText('Added to Florence.')).toBeVisible();
  const saved = await savedTrip(page, trip);
  expect(saved.stops[1]?.instructions).toMatchObject([{ at: '2044-04-12T15:00' }]);
});

test('asks before replacing transport, also when it was added meanwhile', async ({ page }) => {
  const trip = await italy(page);
  await findBookings(page, trip, [train(trip)]);
  const found = card(page, 'Journey from Rome to Florence');
  await expect(found).toBeVisible();
  await addTransport(page, trip, 0, null, 'Seat 12');

  await found.getByRole('button', { name: 'Add train to Florence' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replace the transport?' });
  await expect(dialog).toContainText('Seat 12');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(found.getByText('There is already transport here.')).toBeVisible();
  expect((await savedTrip(page, trip)).transports).toMatchObject([{ note: 'Seat 12' }]);

  await found.getByRole('button', { name: 'Add train to Florence' }).click();
  await dialog.getByRole('button', { name: 'Replace transport' }).click();
  await expect(found.getByText('Added train to Florence.')).toBeVisible();
  expect((await savedTrip(page, trip)).transports).toMatchObject([{ note: 'Coach 4' }]);
});

test('keeps the pasted text when finding fails, and says what to do', async ({ page }) => {
  const trip = await italy(page);
  await page.goto(`/trips/${trip.id}/booking-import`);
  const text = page.getByLabel('Text of the booking email');
  const find = page.getByRole('button', { name: 'Find bookings' });
  await find.click();
  await expect(page.getByText('Paste the text of the booking email.')).toBeVisible();
  await text.fill(EMAIL);

  const failures = [
    { status: 429, code: 'too_many_attempts', message: 'You can import 20 emails a day.' },
    { status: 502, code: 'import_failed', message: 'The email could not be read right now.' },
  ];
  for (const { status, code, message } of failures) {
    await page.route(ROUTE, (route) => route.fulfill({ status, json: { error: { code, message } } }));
    await find.click();
    await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
    await expect(text).toHaveValue(EMAIL);
  }

  await page.route(ROUTE, (route) => route.fulfill({ json: { suggestions: [] } }));
  await find.click();
  await expect(page.getByText('No bookings found. Paste the part with the dates')).toBeVisible();

  await page.unroute(ROUTE);
  await page.context().setOffline(true);
  await expect(page.getByText('Finding bookings needs a connection.')).toBeVisible();
  await find.click();
  await expect(page.getByRole('alert').filter({ hasText: 'needs a connection' })).toBeVisible();
  await expect(text).toHaveValue(EMAIL);
});

test('shows markup from an email as text', async ({ page }) => {
  const trip = await italy(page);
  const markup = '<img src=x onerror="alert(1)">';
  await findBookings(page, trip, [hotel(stopId(trip, 0), markup)]);
  await expect(card(page, markup)).toBeVisible();
  await expect(page.getByRole('main').locator('img')).toHaveCount(0);
});

test('is offered on a one-stop trip, but not on a finished one or to guests', async ({ page, browser }) => {
  const single = await createTrip(page, { startDate: '2044-02-05', stops: [stop(unique('Lisbon'))] });
  await page.goto(`/trips/${single.id}`);
  await expect(page.getByRole('link', { name: 'Add from a booking email' })).toBeVisible();

  const past = await italy(page, '2020-04-10');
  await page.goto(`/trips/${past.id}/booking-import`);
  await expect(page.getByRole('heading', { level: 1, name: 'Not found' })).toBeVisible();

  const trip = await italy(page);
  const response = await page.request.post(`/api/trips/${trip.id}/share-links`, {
    data: { guestName: 'Anna', role: 'edit' },
  });
  const { token } = (await response.json()) as { token: string };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await context.newPage();
  await guest.goto(`/g#${token}`);
  await expect(guest.getByRole('heading', { level: 1, name: trip.name })).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Add from a booking email' })).toHaveCount(0);
  await context.close();
});
