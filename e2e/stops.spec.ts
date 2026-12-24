// Adding, moving and deleting stops, and what that does to dates, instructions and transport.
import { addInstruction, addTransport, createTrip, expect, routeNames, stop, test, unique } from './fixtures';

test('adding a second stop keeps every instruction and reveals the route', async ({ page }) => {
  let trip = await createTrip(page, {
    name: unique('Break'),
    startDate: '2031-02-05',
    stops: [stop('Lisbon', 3)],
  });
  trip = await addInstruction(page, trip, 0, { text: 'Save the door code', moment: 'before' });
  await addInstruction(page, trip, 0, { text: 'Buy a transport card' });

  await page.goto(`/trips/${trip.id}`);
  await page.getByRole('link', { name: 'Add a stop' }).click();
  await page.getByLabel('Destination', { exact: true }).fill('Sintra');
  await page.getByRole('button', { name: 'Add stop' }).click();

  await expect(routeNames(page)).toHaveText(['Lisbon', 'Sintra']);
  await page.getByRole('link', { name: /Lisbon.*2 instructions/ }).click();
  await expect(page.getByRole('navigation', { name: 'Stops' })).toBeVisible();
  await expect(page.getByText('Save the door code')).toBeVisible();
  await expect(page.getByText('Buy a transport card')).toBeVisible();
});

test('moving stops with buttons and nights across a month end update the dates', async ({ page }) => {
  const trip = await createTrip(page, {
    name: unique('Spring'),
    startDate: '2031-04-28',
    stops: [stop('Rome'), stop('Florence'), stop('Venice')],
  });
  await page.goto(`/trips/${trip.id}`);

  await page.getByRole('button', { name: 'Move Venice' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(routeNames(page)).toHaveText(['Rome', 'Venice', 'Florence']);
  await expect(page.getByText('Venice moved to position 2 of 3.')).toBeAttached();
  await expect(page.getByRole('link', { name: /Venice.*30 April to 2 May/ })).toBeVisible();

  await page.getByRole('link', { name: /^Rome/ }).click();
  await page.getByRole('link', { name: 'Edit stop' }).click();
  await page.getByRole('button', { name: 'One night more in Rome' }).click();
  await page.getByRole('button', { name: 'Save stop' }).click();
  await expect(page.getByText('Mon 28 April to Thu 1 May, 3 nights')).toBeVisible();

  await page.getByRole('navigation', { name: 'Stops' }).getByRole('link', { name: 'Florence' }).click();
  await expect(page.getByText('Sat 3 to Mon 5 May, 2 nights')).toBeVisible();
});

test('a stop can be dragged by touch', async ({ page, context }) => {
  const trip = await createTrip(page, {
    name: unique('Drag'),
    startDate: '2031-06-01',
    stops: [stop('Rome'), stop('Florence'), stop('Venice')],
  });
  await page.goto(`/trips/${trip.id}`);
  const handle = await page.getByRole('button', { name: 'Move Rome' }).boundingBox();
  await expect(page.getByText('Saved on this phone')).toBeVisible();
  expect(
    await page.getByRole('button', { name: 'Move Rome' }).boundingBox(),
    'the route stays in place when the saved note appears',
  ).toEqual(handle);
  const target = await page.getByRole('button', { name: 'Move Venice' }).boundingBox();
  if (!handle || !target) throw new Error('The drag handles are not on screen.');

  const touch = await context.newCDPSession(page);
  const x = handle.x + handle.width / 2;
  const startY = handle.y + handle.height / 2;
  const endY = target.y + target.height;
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] });
  for (const step of [0.25, 0.5, 0.75, 1]) {
    const y = startY + (endY - startY) * step;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect(routeNames(page)).toHaveText(['Florence', 'Venice', 'Rome']);
  await page.reload();
  await expect(routeNames(page)).toHaveText(['Florence', 'Venice', 'Rome']);
});

test('deleting a stop asks first and says what is lost', async ({ page }) => {
  let trip = await createTrip(page, {
    name: unique('Delete'),
    startDate: '2031-06-01',
    stops: [stop('Rome'), stop('Florence')],
  });
  trip = await addInstruction(page, trip, 0, { text: 'Pick up keys' });
  trip = await addTransport(page, trip, 0, null);
  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/edit`);

  await page.getByRole('button', { name: 'Delete stop' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Rome?' });
  await expect(dialog).toContainText('1 instruction and 1 transport booking');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete stop' }).click();
  await dialog.getByRole('button', { name: 'Delete stop' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Florence' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Stops' })).toHaveCount(0);
});

test('the warning counts what was added elsewhere since the screen was opened', async ({ page }) => {
  const trip = await createTrip(page, {
    name: unique('Stale'),
    startDate: '2031-06-01',
    stops: [stop('Rome'), stop('Florence')],
  });
  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/edit`);
  await expect(page.getByRole('heading', { level: 1, name: 'Edit Rome' })).toBeVisible();
  await addInstruction(page, trip, 0, { text: 'Added on the laptop' });

  await page.getByRole('button', { name: 'Delete stop' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Rome?' });
  await dialog.getByRole('button', { name: 'Delete stop' }).click();
  await expect(dialog).toContainText('also deletes 1 instruction.');
  await dialog.getByRole('button', { name: 'Delete stop' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Florence' })).toBeVisible();
});

test('transport that no longer fits is shown and never dropped', async ({ page }) => {
  let trip = await createTrip(page, {
    name: unique('Booked'),
    startDate: '2031-04-10',
    stops: [stop('Rome', 3), stop('Florence'), stop('Venice')],
  });
  trip = await addTransport(page, trip, 0, '2031-04-13T10:10');
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText('Train, Sun 13 April at 10:10')).toBeVisible();
  await expect(page.getByText('no longer fits')).toHaveCount(0);

  await page.getByRole('button', { name: 'Move Florence' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(page.getByText('Train from Rome to Florence no longer fits.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit booking' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete booking' })).toBeVisible();
});
