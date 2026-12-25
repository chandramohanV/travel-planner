// Faster planning: saved lists, copying a trip, search and the map.
import type { Page } from '@playwright/test';
import type { NewStop, Trip } from '../shared/trip';
import { addInstruction, checkScreen, createTrip, expect, PIXEL, stop, test, unique } from './fixtures';

const rome = { ...stop('Rome'), latitude: 41.9, longitude: 12.5 };
const venice = { ...stop('Venice'), latitude: 45.44, longitude: 12.33 };

const stopPath = (trip: Trip, index = 0) => `/trips/${trip.id}/stops/${trip.stops[index]?.id}`;

async function plannedTrip(page: Page, stops: NewStop[] = [rome, venice]): Promise<Trip> {
  const trip = await createTrip(page, { name: unique('Extras'), startDate: '2044-04-10', stops });
  return addInstruction(page, trip, 0, { text: 'Pack the charger', detail: 'Café plug' });
}

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

test('a new trip made from a saved list needs no retyping', async ({ page }) => {
  const trip = await plannedTrip(page);
  const list = unique('Usual');
  await page.goto(stopPath(trip));
  await page.getByRole('link', { name: 'Lists: add one or save these instructions' }).click();
  await page.getByLabel('List name').fill(list);
  await page.getByRole('button', { name: 'Save 1 instruction as a list' }).click();
  await expect(page.getByText(`Saved as ${list}.`)).toBeVisible();
  await expect(page.getByRole('button', { name: `Add ${list}, 1 instruction` })).toBeVisible();
  await checkScreen(page, 'Lists of a stop');

  await page.goto('/lists');
  await page.getByRole('link', { name: list }).click();
  await page.getByRole('button', { name: 'Add to the list' }).click();
  await page.getByLabel('What to remember').last().fill('Print the tickets');
  await checkScreen(page, 'Edit list');
  await page.getByRole('button', { name: 'Save list' }).click();
  await expect(page.getByRole('link', { name: `${list} 2 instructions` })).toBeVisible();
  await checkScreen(page, 'Saved lists');

  await page.goto('/new');
  await page.getByRole('textbox', { name: 'Destination' }).fill('Milan');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('checkbox', { name: list }).check();
  await checkScreen(page, 'New trip with lists');
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.getByRole('checkbox', { name: 'Done: Pack the charger' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Done: Print the tickets' })).toBeVisible();

  await page.goto('/lists');
  await page.getByRole('button', { name: `Delete ${list}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('link', { name: list })).toBeHidden();
});

test('a trip is copied to new dates, saying what stays behind', async ({ page }) => {
  const trip = await plannedTrip(page);
  await page.goto(`/trips/${trip.id}/edit`);
  await page.getByRole('link', { name: 'Copy trip' }).click();
  await expect(page.getByText('Not copied: ticks, attached files')).toBeVisible();
  await checkScreen(page, 'Copy trip');
  await page.getByLabel('Leaving on').fill('2045-05-01');
  await page.getByRole('button', { name: 'Copy trip' }).click();
  await expect(page.getByText('Mon 1 to Fri 5 May, 2 stops')).toBeVisible();
});

test('search finds an instruction by a word in it, also without a connection', async ({ page, context }) => {
  const trip = await plannedTrip(page);
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText('Saved on this phone, works without signal')).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('searchbox', { name: 'Search this trip' }).fill('cafe');
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results.getByRole('link')).toHaveCount(1);
  await checkScreen(page, 'Search results');
  await results.getByRole('link', { name: /Pack the charger/ }).click();
  await expect(heading(page, 'Edit instruction')).toBeVisible();
});

test('the map shows every located stop, and the others can be given a location', async ({ page }) => {
  const trip = await plannedTrip(page, [rome, stop('Florence'), venice]);
  await page.route('**/api/places?*', (route) =>
    route.fulfill({
      json: {
        places: [
          {
            name: 'Florence',
            region: 'Tuscany',
            country: 'Italy',
            timeZone: 'Europe/Rome',
            latitude: 43.77,
            longitude: 11.25,
          },
        ],
      },
    }),
  );
  const tile = page.waitForRequest('https://tile.openstreetmap.org/**');
  await page.goto(`/trips/${trip.id}`);
  const map = page.getByRole('region', { name: 'Map of the places on this trip' });
  await expect(map.locator('.map__marker')).toHaveText(['1', '3']);
  // The tile servers need to know which site asks.
  expect((await (await tile).allHeaders()).referer).toContain('localhost');
  await expect(map.getByRole('link', { name: 'OpenStreetMap' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute(
    'href',
    /maps\/dir\/.*waypoints=Florence/,
  );
  await page.getByRole('button', { name: 'Set location of Florence' }).click();
  await page.getByRole('button', { name: 'Florence Tuscany, Italy' }).click();
  await expect(map.locator('.map__marker')).toHaveText(['1', '2', '3']);
  await checkScreen(page, 'Trip with map');
});

test('renaming a stop takes it off the map unless a place is picked', async ({ page }) => {
  const trip = await plannedTrip(page, [rome, venice]);
  const porto = { name: 'Porto', region: '', country: 'Portugal', timeZone: 'Europe/Lisbon' };
  await page.route('**/api/places?q=Porto', (route) =>
    route.fulfill({ json: { places: [{ ...porto, latitude: 41.15, longitude: -8.61 }] } }),
  );
  const located = async () => {
    const saved = (await (await page.request.get(`/api/trips/${trip.id}`)).json()) as Trip;
    return saved.stops.map((item) => item.latitude);
  };
  await page.goto(`${stopPath(trip)}/edit`);
  await page.getByRole('textbox', { name: 'Destination' }).fill('Milan');
  await page.getByRole('button', { name: 'Save stop' }).click();
  await expect.poll(located).toEqual([null, venice.latitude]);

  await page.goto(`${stopPath(trip, 1)}/edit`);
  await page.getByRole('textbox', { name: 'Destination' }).fill('Porto');
  await page.getByRole('button', { name: 'Porto Portugal' }).click();
  await page.getByRole('button', { name: 'Save stop' }).click();
  await expect.poll(located).toEqual([null, 41.15]);
});

test('guests see the map, and only those who may edit can set a location', async ({ page, browser }) => {
  const trip = await plannedTrip(page, [rome, stop('Florence')]);
  for (const role of ['view', 'edit']) {
    const response = await page.request.post(`/api/trips/${trip.id}/share-links`, {
      data: { guestName: role, role },
    });
    const { token } = (await response.json()) as { token: string };
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const guest = await context.newPage();
    await guest.route('https://tile.openstreetmap.org/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL }),
    );
    await guest.goto(`/g#${token}`);
    await expect(guest.locator('.map__marker')).toHaveText('1');
    const setLocation = guest.getByRole('button', { name: 'Set location of Florence' });
    await expect(setLocation).toHaveCount(role === 'edit' ? 1 : 0);
    await checkScreen(guest, `Guest map, ${role}`);
    await context.close();
  }
});

test('without a connection the map gives way to the list of places', async ({ page, context }) => {
  const trip = await plannedTrip(page, [rome]);
  await page.goto(`/trips/${trip.id}`);
  await expect(page.locator('.map__marker')).toHaveText('1');
  await context.setOffline(true);
  await expect(page.getByText('The map needs a connection.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Map' }).getByRole('listitem')).toHaveText('Rome');
});

test('a destination picked from the lookup is on the map at once', async ({ page }) => {
  const place = { name: 'Porto', region: '', country: 'Portugal', timeZone: 'Europe/Lisbon' };
  await page.route('**/api/places?*', (route) =>
    route.fulfill({ json: { places: [{ ...place, latitude: 41.15, longitude: -8.61 }] } }),
  );
  await page.goto('/new');
  await page.getByRole('textbox', { name: 'Destination' }).fill('Porto');
  await page.getByRole('button', { name: 'Porto Portugal' }).click();
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.locator('.map__marker')).toHaveText('1');
});

test('what was added elsewhere shows on return, without losing typed text', async ({ page }) => {
  const trip = await plannedTrip(page);
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.goto(`${stopPath(trip)}/instructions/new`);
  const text = page.getByLabel('What do you need to remember?');
  await text.fill('Half typed');
  await addInstruction(page, trip, 0, { text: 'Added by someone else' });
  const reloaded = page.waitForResponse('**/api/trips');
  await comeBack();
  await reloaded;
  await expect(text).toHaveValue('Half typed');
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByText('Added by someone else')).toBeVisible();
});

test('trips saved on the phone by the previous version still open', async ({ page, context }) => {
  const trip = await plannedTrip(page, [rome]);
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText('Saved on this phone, works without signal')).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('travel-planner');
        open.onsuccess = () => {
          const writing = open.result.transaction('snapshot', 'readwrite');
          const store = writing.objectStore('snapshot');
          const read = store.get('trips');
          read.onsuccess = () => {
            const added = ['latitude', 'longitude', 'attachments', 'reminder'];
            const json = JSON.stringify(read.result, (key, value) =>
              added.includes(key) ? undefined : value,
            );
            store.put(JSON.parse(json), 'trips');
          };
          writing.oncomplete = () => resolve();
        };
      }),
  );
  await page.reload();
  await expect(page.getByText('Pack the charger')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Search for "Rome" in Google Maps' })).toBeVisible();
});

test('the map button of a single stop opens what is known about it', async ({ page }) => {
  const stayMapUrl = 'https://maps.app.goo.gl/kempervennen';
  const park = stop('De Kempervennen');
  const button = page.getByRole('region', { name: 'Map' }).getByRole('link', { name: /in Google Maps/ });
  const cases = [
    {
      planned: { ...park, stayMapUrl, latitude: 51.33, longitude: 5.46 },
      label: 'Open in Google Maps',
      href: /query=51\.33%2C5\.46$/,
    },
    { planned: { ...park, stayMapUrl }, label: 'Open in Google Maps', href: stayMapUrl },
    {
      planned: park,
      label: 'Search for "De Kempervennen" in Google Maps',
      href: /query=De\+Kempervennen$/,
    },
  ];
  for (const { planned, label, href } of cases) {
    const trip = await plannedTrip(page, [planned]);
    await page.goto(`/trips/${trip.id}`);
    await expect(button).toHaveText(label);
    await expect(button).toHaveAttribute('href', href);
  }
  await checkScreen(page, 'Map button that searches');
});

test('the lookup credits its sources and says when nothing matches', async ({ page }) => {
  const place = { name: 'Porto', region: '', country: 'Portugal', timeZone: 'Europe/Lisbon' };
  await page.route('**/api/places?q=Porto', (route) =>
    route.fulfill({ json: { places: [{ ...place, latitude: 41.15, longitude: -8.61 }] } }),
  );
  await page.goto('/new');
  const destination = page.getByRole('textbox', { name: 'Destination' });
  await destination.fill('Porto');
  await expect(page.getByRole('link', { name: /OpenStreetMap contributors/ })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright',
  );
  await checkScreen(page, 'Matching places');
  await destination.fill('Nowhere Land');
  await expect(page.getByRole('status').filter({ hasText: 'No place found.' })).toBeVisible();
  await checkScreen(page, 'No place found');
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nowhere Land' })).toBeVisible();
});
