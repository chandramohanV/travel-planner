// Pictures on instructions: the small squares in lists, the full screen viewer and the edit screen.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { Trip } from '../shared/trip';
import { addInstruction, checkScreen, createTrip, expect, PIXEL, stop, test, unique } from './fixtures';

const png = (name: string) => ({ name, mimeType: 'image/png', buffer: PIXEL });
const pdf = { name: 'booking.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 test') };
/** Recognised by the server, and not readable by Chromium. */
const heic = { name: 'IMG_1.heic', mimeType: 'image/heic', buffer: Buffer.from('\0\0\0\x18ftypheic....') };

const MAP_URL = 'https://maps.google.com/?q=Bowling';
/** The address of a file itself, not of its preview. */
const ORIGINAL = /\/attachments\/[^/?]+$/;

async function newTrip(page: Page): Promise<Trip> {
  return createTrip(page, { name: unique('Pictures'), startDate: '2046-04-10', stops: [stop('Rome')] });
}

const stopPath = (trip: Trip) => `/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
const chooser = (page: Page) => page.getByLabel('Choose photos or files');
const thumbnail = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The square around the button, which holds the picture itself. */
const square = (page: Page, name: string) =>
  page.locator('.picture', { has: page.getByRole('button', { name, exact: true }) });

function watchOriginals(page: Page): string[] {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && ORIGINAL.test(request.url())) requested.push(request.url());
  });
  return requested;
}

async function isLoaded(page: Page, name: string) {
  const image = square(page, name).locator('img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
}

async function addByScreen(page: Page, trip: Trip, text: string, files: (typeof pdf)[], mapUrl = '') {
  await page.goto(`${stopPath(trip)}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill(text);
  if (mapUrl) await page.getByLabel('Google Maps link').fill(mapUrl);
  await chooser(page).setInputFiles(files);
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByRole('link', { name: new RegExp(`^${text}`) })).toBeVisible();
}

/** Opens the pictures, steps through them, saves one and closes, all as a person would. */
async function useViewer(page: Page, title: string) {
  const opener = thumbnail(page, `Open 2 pictures of ${title}`);
  await opener.click();
  const viewer = page.getByRole('dialog', { name: title });
  await expect(viewer.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(viewer.getByText('1 of 2')).toBeVisible();
  await expect(viewer.getByRole('img', { name: title })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(violations).toEqual([]);

  await viewer.getByRole('button', { name: 'Next picture' }).click();
  await expect(viewer.getByText('2 of 2')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByText('1 of 2')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(viewer.getByText('2 of 2')).toBeVisible();
  const download = page.waitForEvent('download');
  await viewer.getByRole('link', { name: 'Save' }).click();
  expect((await download).suggestedFilename()).toBe('back.png');

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(viewer.getByRole('link', { name: 'Save' })).toBeInViewport();
  await page.setViewportSize({ width: 640, height: 320 });
  await expect(viewer.getByRole('link', { name: 'Save' })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(opener).toBeFocused();
}

test('the owner sees small pictures, opens them and finds the other things beside them', async ({ page }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'Swim things', [png('front.png'), png('back.png')]);
  await addByScreen(page, trip, 'Bowling', [png('lane.png'), pdf], MAP_URL);

  const originals = watchOriginals(page);
  await page.reload();
  await isLoaded(page, 'Open 2 pictures of Swim things');
  await isLoaded(page, 'Open picture of Bowling');
  await expect(square(page, 'Open 2 pictures of Swim things')).toHaveText('+1');
  await expect(page.getByText('.png')).toHaveCount(0);
  expect(originals).toEqual([]);

  const bowling = page.getByRole('listitem').filter({ hasText: 'Bowling' });
  await expect(bowling.getByRole('link', { name: pdf.name })).toBeVisible();
  const map = await bowling.getByRole('link', { name: /^Map/ }).boundingBox();
  const picture = await thumbnail(page, 'Open picture of Bowling').boundingBox();
  expect(map && picture && map.x + map.width < picture.x).toBe(true);
  await checkScreen(page, 'List with pictures');

  await page.getByRole('checkbox', { name: 'Done: Swim things' }).check();
  await useViewer(page, 'Swim things');
  await expect(page).toHaveURL(stopPath(trip));
});

test('a guest sees and opens the pictures while their link is open', async ({ page, browser }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'Swim things', [png('front.png'), png('back.png')]);
  const shared = await page.request.post(`/api/trips/${trip.id}/share-links`, {
    data: { guestName: 'Tom', role: 'view' },
  });
  const { token } = (await shared.json()) as { token: string };

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const guest = await context.newPage();
  const originals = watchOriginals(guest);
  await guest.goto(`/g#${token}`);
  await isLoaded(guest, 'Open 2 pictures of Swim things');
  await expect(square(guest, 'Open 2 pictures of Swim things').locator('img')).toHaveAttribute(
    'src',
    /^blob:/,
  );
  expect(originals).toEqual([]);
  await checkScreen(guest, 'Guest with pictures');
  await useViewer(guest, 'Swim things');
  await context.close();
});

test('a picture is shown before saving, numbered, and cut to a square', async ({ page }) => {
  const trip = await newTrip(page);
  await page.goto(`${stopPath(trip)}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill('Trunks');
  await chooser(page).setInputFiles([png('71tX2.png'), pdf]);
  const chosen = page.getByRole('region', { name: 'Photos and files' });
  await expect(chosen.getByText('Picture 1')).toBeVisible();
  await expect(chosen.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(chosen.getByText('Added when you save')).toHaveCount(2);
  await checkScreen(page, 'Instruction with a chosen picture');
  await page.getByRole('button', { name: 'Save instruction' }).click();

  await page.getByRole('link', { name: /^Trunks/ }).click();
  await expect(chosen.getByText('Saved')).toHaveCount(2);
  await chosen.getByRole('button', { name: 'Open picture 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Trunks' }).getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chosen.getByRole('button', { name: 'Open picture 1' })).toBeFocused();
  await checkScreen(page, 'Instruction with a saved picture');

  const src = await chosen.locator('img').getAttribute('src');
  expect(src).toContain('/preview');
  const size = await page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    return [bitmap.width, bitmap.height];
  }, src ?? '');
  expect(size).toEqual([240, 240]);

  await chosen.getByRole('button', { name: 'Delete Picture 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete file' }).click();
  await expect(chosen.getByText('Picture 1')).toBeHidden();
});

test('a picture this browser cannot read becomes a tile that still opens', async ({ page }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'From the phone', [heic]);
  const tile = thumbnail(page, 'Open picture of From the phone');
  await expect(square(page, 'Open picture of From the phone')).toHaveText('Photo');
  await checkScreen(page, 'List with an unreadable picture');
  await tile.click();
  const viewer = page.getByRole('dialog', { name: 'From the phone' });
  await expect(viewer.getByText('This picture cannot be shown here.')).toBeVisible();
  await expect(viewer.getByRole('link', { name: 'Save' })).toHaveAttribute('download', heic.name);
  await expect(viewer.getByRole('button', { name: 'Next picture' })).toHaveCount(0);
});

test('a picture without a preview is fetched only when it comes near the screen', async ({ page }) => {
  let trip = await newTrip(page);
  for (let number = 1; number <= 30; number += 1) {
    trip = await addInstruction(page, trip, 0, { text: `Thing ${number}` });
  }
  const last = trip.stops[0]?.instructions.at(-1);
  await page.request.post(`/api/trips/${trip.id}/instructions/${last?.id}/attachments?name=old.png`, {
    data: PIXEL,
    headers: { 'Content-Type': 'image/png' },
  });
  const originals = watchOriginals(page);
  await page.goto(stopPath(trip));
  await expect(page.getByText('Thing 30')).toBeAttached();
  await page.waitForLoadState('networkidle');
  expect(originals).toEqual([]);
  await thumbnail(page, 'Open picture of Thing 30').scrollIntoViewIfNeeded();
  await isLoaded(page, 'Open picture of Thing 30');
  expect(originals).toHaveLength(1);
});

test('without a connection the square is a tile that cannot be opened', async ({ page }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'Snorkel', [png('mask.png')]);
  await isLoaded(page, 'Open picture of Snorkel');
  await page.route('**/api/**', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('Files need a connection.')).toBeVisible();
  await expect(page.locator('.picture')).toContainText('Photo');
  await expect(thumbnail(page, 'Open picture of Snorkel')).toHaveCount(0);
});
