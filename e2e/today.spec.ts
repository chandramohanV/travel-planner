// Today: what shows now and next on the day itself. Each test uses its own year, as the trips are shared.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addInstruction, addTransport, createTrip, expect, stop, test, unique } from './fixtures';

const nowPanel = (page: Page) => page.getByRole('region', { name: 'Now' });

test('a moving day shows now, next and the must-know of both stops', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2033-04-13T08:30:00+02:00'));
  let trip = await createTrip(page, {
    name: unique('Moving'),
    startDate: '2033-04-10',
    stops: [{ ...stop('Rome', 3), emergencyNumber: '112' }, stop('Florence')],
  });
  trip = await addInstruction(page, trip, 0, {
    text: 'Leave the hotel',
    detail: 'Hand in the key card first',
    moment: 'leaving',
    at: '2033-04-13T09:15',
  });
  trip = await addInstruction(page, trip, 0, { text: 'Carry a scarf', moment: 'stay', mustKnow: true });
  trip = await addInstruction(page, trip, 1, { text: 'No cars in the old centre', mustKnow: true });
  await addTransport(page, trip, 0, '2033-04-13T10:10');

  await page.goto('/');
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Rome to Florence' })).toBeVisible();
  await expect(page.getByText('Today, Wednesday 13 April')).toBeVisible();
  await expect(nowPanel(page)).toContainText('Leave the hotel');
  await expect(page.getByRole('listitem').filter({ hasText: 'Train to Florence' })).toContainText('10:10');
  await expect(page.getByRole('heading', { name: 'Must know in Rome' })).toBeVisible();
  await expect(page.getByText('Carry a scarf')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Must know in Florence' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Emergency: call 112' })).toHaveAttribute('href', 'tel:112');

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: 'Trips' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Trips' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test.describe('with the device in another time zone', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('the next item is right after crossing a time zone', async ({ page }) => {
    // 10:30 in Lisbon and 11:30 in Rome.
    await page.clock.setFixedTime(new Date('2034-05-13T09:30:00Z'));
    let trip = await createTrip(page, {
      name: unique('Zones'),
      startDate: '2034-05-10',
      stops: [{ ...stop('Lisbon', 3), timeZone: 'Europe/Lisbon' }, stop('Rome')],
    });
    trip = await addInstruction(page, trip, 0, {
      text: 'Check out',
      moment: 'leaving',
      at: '2034-05-13T11:00',
    });
    // 09:00 in Rome is long gone, although it reads as earlier than the time in Lisbon.
    trip = await addInstruction(page, trip, 1, { text: 'Breakfast', at: '2034-05-13T09:00' });
    trip = await addInstruction(page, trip, 1, { text: 'Meet the host', at: '2034-05-13T15:00' });
    await addTransport(page, trip, 0, '2034-05-13T12:00');

    await page.goto('/today');
    await expect(nowPanel(page)).toContainText('Check out');
    await expect(page.getByRole('listitem').filter({ hasText: 'Train to Rome' })).toContainText('12:00');
    await expect(page.getByRole('listitem').filter({ hasText: 'Meet the host' })).toContainText('15:00');
    await expect(page.getByText('Breakfast')).toBeHidden();
  });
});
