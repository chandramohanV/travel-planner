// Writing instructions: Google Maps links, plain text and the export that holds everything.
import { NOT_A_MAPS_LINK } from '../shared/mapsLink';
import { addInstruction, addTransport, createTrip, expect, openTrips, stop, test, unique } from './fixtures';

test('a Google Maps link is accepted and another link is refused with the text kept', async ({ page }) => {
  const trip = await createTrip(page, {
    name: unique('Maps'),
    startDate: '2031-04-10',
    stops: [stop('Rome')],
  });
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Add instruction' }).click();
  await page.getByLabel('What do you need to remember?').fill('Luggage storage on platform 24');
  await page.getByLabel('Google Maps link').fill('https://example.com/maps');
  await page.getByRole('button', { name: 'Save instruction' }).click();

  await expect(page.getByText(NOT_A_MAPS_LINK)).toBeVisible();
  await expect(page.getByLabel('What do you need to remember?')).toHaveValue(
    'Luggage storage on platform 24',
  );
  await expect(page.getByLabel('Google Maps link')).toHaveValue('https://example.com/maps');

  await page.getByLabel('Google Maps link').fill('https://maps.app.goo.gl/abc123');
  await page.getByRole('button', { name: 'Save instruction' }).click();
  const map = page.getByRole('link', { name: /Map: open Luggage storage/ });
  await expect(map).toHaveAttribute('href', 'https://maps.app.goo.gl/abc123');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', 'noopener noreferrer');
});

test('an instruction can be edited and deleted', async ({ page }) => {
  let trip = await createTrip(page, { name: unique('Edit'), startDate: '2031-04-10', stops: [stop('Rome')] });
  trip = await addInstruction(page, trip, 0, { text: 'Buy tickets' });
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Buy tickets' }).click();
  await page.getByRole('radio', { name: 'Before you go' }).check({ force: true });
  await page.getByRole('checkbox', { name: /Must know/ }).check();
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByRole('heading', { name: 'Before you go' })).toBeVisible();
  await expect(page.getByText('Must know.')).toBeVisible();

  await page.getByRole('link', { name: /Buy tickets/ }).click();
  await page.getByRole('button', { name: 'Delete instruction' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete instruction' }).click();
  await expect(page.getByText('Nothing to remember here yet')).toBeVisible();
});

test('typed markup is shown as text', async ({ page }) => {
  const markup = '<img src=x onerror="window.hacked=true">';
  let trip = await createTrip(page, {
    name: unique('Markup'),
    startDate: '2031-04-10',
    stops: [stop('Rome')],
  });
  trip = await addInstruction(page, trip, 0, { text: markup, detail: markup });
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText(markup).first()).toBeVisible();
  await expect(page.getByRole('main').locator('img')).toHaveCount(0);
});

test('the export holds every trip, stop, transport and instruction', async ({ page }) => {
  const [name, first, second, scarf, bell] = ['Export', 'Rome', 'Florence', 'Scarf', 'Bell'].map(unique);
  let trip = await createTrip(page, {
    name,
    startDate: '2031-04-10',
    stops: [stop(first ?? ''), stop(second ?? '')],
  });
  trip = await addInstruction(page, trip, 0, { text: scarf });
  trip = await addInstruction(page, trip, 1, { text: bell });
  const note = unique('Seat');
  await addTransport(page, trip, 0, null, note);
  await openTrips(page);

  for (const format of ['text', 'JSON']) {
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: `Export as ${format}` }).click();
    const stream = await (await download).createReadStream();
    const content = Buffer.concat(await stream.toArray()).toString('utf8');
    for (const wanted of [name, first, second, scarf, bell, note]) expect(content).toContain(wanted);
  }
});

test('a half-filled date and time is not saved as nothing', async ({ page }) => {
  const trip = await createTrip(page, {
    name: unique('Time'),
    startDate: '2031-04-10',
    stops: [stop('Rome')],
  });
  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill('Check in');
  await page.getByLabel('Date and time (optional)').focus();
  await page.keyboard.type('10');
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByText('Fill in both the date and the time')).toBeVisible();
  await expect(page).toHaveURL(/instructions\/new$/);
});

test('a half-filled departure is not saved as nothing', async ({ page }) => {
  const trip = await createTrip(page, {
    name: unique('Departure'),
    startDate: '2031-04-10',
    stops: [stop('Rome'), stop('Florence')],
  });
  const path = `/trips/${trip.id}/transport/${trip.stops[0]?.id}/${trip.stops[1]?.id}`;
  await page.goto(path);
  await page.getByLabel('Leaves on (optional)').focus();
  await page.keyboard.type('10');
  await page.getByRole('button', { name: 'Save transport' }).click();
  await expect(page.getByText('Fill in both the date and the time')).toBeVisible();
  await expect(page).toHaveURL(path);
});

test('points typed on separate lines are shown on separate lines', async ({ page }) => {
  const trip = await createTrip(page, { startDate: '2031-04-10', stops: [stop(unique('Center Parcs'))] });
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Add instruction' }).click();
  const text = page.getByLabel('What do you need to remember?');
  await text.pressSequentially('- Take towel');
  await text.press('Enter');
  await text.pressSequentially('- Take snorkel mask');
  await page.getByLabel('Detail (optional)').fill('- Blue bag\n- Top shelf');
  await page.getByRole('button', { name: 'Save instruction' }).click();

  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Take towel' });
  await expect(row).toBeVisible();
  // innerText follows what is drawn, so it holds a line break only where one is visible.
  expect((await row.innerText()).split('\n')).toEqual([
    '- Take towel',
    '- Take snorkel mask',
    '- Blue bag',
    '- Top shelf',
  ]);
});
