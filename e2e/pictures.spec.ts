// Pictures on instructions: the small boxes in lists, the full screen viewer and the edit screen.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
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

/** The box around the button, which holds the picture itself. */
const box = (page: Page, name: string) =>
  page.locator('.picture', { has: page.getByRole('button', { name, exact: true }) });

function watchOriginals(page: Page): string[] {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && ORIGINAL.test(request.url())) requested.push(request.url());
  });
  return requested;
}

async function isLoaded(page: Page, name: string) {
  const image = box(page, name).locator('img');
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
  await expect(box(page, 'Open 2 pictures of Swim things')).toHaveText('+1');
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
  await expect(box(guest, 'Open 2 pictures of Swim things').locator('img')).toHaveAttribute('src', /^blob:/);
  expect(originals).toEqual([]);
  await checkScreen(guest, 'Guest with pictures');
  await useViewer(guest, 'Swim things');
  await context.close();
});

const EDGES = { left: '#ff0000', right: '#0000ff', top: '#00ff00', bottom: '#ffff00' };

/** A grey picture with a differently coloured band along each edge, so that a cut edge is noticed. */
async function edgedPicture(page: Page, name: string, width: number, height: number) {
  const data = await page.evaluate(
    ({ width, height, edges }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      const band = Math.min(width, height) / 10;
      const paint = (color: string, ...area: [number, number, number, number]) => {
        context.fillStyle = color;
        context.fillRect(...area);
      };
      paint('#888888', 0, 0, width, height);
      paint(edges.top, 0, 0, width, band);
      paint(edges.bottom, 0, height - band, width, band);
      paint(edges.left, 0, band, band, height - 2 * band);
      paint(edges.right, width - band, band, band, height - 2 * band);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    },
    { width, height, edges: EDGES },
  );
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

/** The size of a stored preview and the strongest colour in the middle of each of its edges. */
function readPreview(page: Page, src: string) {
  return page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(bitmap, 0, 0);
    // JPEG shifts colours a little, so each channel is rounded to on or off.
    const colourAt = (x: number, y: number) => {
      const [red = 0, green = 0, blue = 0] = context.getImageData(x, y, 1, 1).data;
      return `#${[red, green, blue].map((value) => (value > 200 ? 'ff' : '00')).join('')}`;
    };
    return {
      size: [width, height],
      left: colourAt(2, height / 2),
      right: colourAt(width - 3, height / 2),
      top: colourAt(width / 2, 2),
      bottom: colourAt(width / 2, height - 3),
    };
  }, src);
}

/** The box has one size, and the picture in it is scaled as a whole, not cut to fill it. */
async function expectWhole(picture: Locator, boxSize: { width: number; height: number }) {
  const image = picture.locator('img');
  await expect(image).toHaveCSS('object-fit', 'contain');
  const outer = await picture.boundingBox();
  expect(outer && { width: outer.width, height: outer.height }).toEqual(boxSize);
  const inner = await image.boundingBox();
  if (!outer || !inner) throw new Error('The picture is not on the screen.');
  expect(inner.x >= outer.x && inner.y >= outer.y).toBe(true);
  expect(inner.x + inner.width <= outer.x + outer.width).toBe(true);
  expect(inner.y + inner.height <= outer.y + outer.height).toBe(true);
}

const PHONE_BOX = { width: 96, height: 72 };
const COMPUTER_BOX = { width: 120, height: 88 };
const SHAPES = [
  { text: 'Goggles', width: 900, height: 300, preview: [360, 120] },
  { text: 'Plate', width: 600, height: 600, preview: [264, 264] },
  { text: 'Bottle', width: 300, height: 900, preview: [88, 264] },
];

test('wide, square and tall pictures are kept and shown whole', async ({ page }) => {
  const trip = await newTrip(page);
  await page.goto(stopPath(trip));
  for (const { text, width, height } of SHAPES) {
    await addByScreen(page, trip, text, [await edgedPicture(page, `${text}.png`, width, height)]);
  }
  for (const { text, preview } of SHAPES) {
    const name = `Open picture of ${text}`;
    await isLoaded(page, name);
    await expectWhole(box(page, name), PHONE_BOX);
    const src = await box(page, name).locator('img').getAttribute('src');
    expect(src).toContain('/preview');
    expect(await readPreview(page, src ?? '')).toEqual({ size: preview, ...EDGES });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectWhole(box(page, 'Open picture of Goggles'), COMPUTER_BOX);
});

test('a long text stays readable beside a picture on the smallest phone', async ({ page }) => {
  const trip = await newTrip(page);
  const text = `Take the Schwimmbrillenaufbewahrungsbeutel ${'and everything else '.repeat(8)}`.trim();
  await addByScreen(page, trip, text, [png('a.png'), png('b.png')]);
  await page.setViewportSize({ width: 320, height: 700 });
  const title = page.locator('.row__title', { hasText: 'Take the' });
  expect((await title.boundingBox())?.width).toBeGreaterThanOrEqual(120);
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await checkScreen(page, 'Long text beside a picture');
});

test('a picture is shown before saving, numbered, in the same box as a saved one', async ({ page }) => {
  const trip = await newTrip(page);
  await page.goto(`${stopPath(trip)}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill('Trunks');
  await chooser(page).setInputFiles([await edgedPicture(page, '71tX2.png', 900, 300), pdf]);
  const chosen = page.getByRole('region', { name: 'Photos and files' });
  await expect(chosen.getByText('Picture 1')).toBeVisible();
  await expect(chosen.locator('img')).toHaveAttribute('src', /^blob:/);
  await expectWhole(chosen.locator('.picture'), PHONE_BOX);
  await expect(chosen.getByText('Added when you save')).toHaveCount(2);
  await checkScreen(page, 'Instruction with a chosen picture');
  await page.getByRole('button', { name: 'Save instruction' }).click();

  await page.getByRole('link', { name: /^Trunks/ }).click();
  await expect(chosen.getByText('Saved')).toHaveCount(2);
  await expectWhole(chosen.locator('.picture'), PHONE_BOX);
  await chosen.getByRole('button', { name: 'Open picture 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Trunks' }).getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chosen.getByRole('button', { name: 'Open picture 1' })).toBeFocused();
  await checkScreen(page, 'Instruction with a saved picture');

  await chosen.getByRole('button', { name: 'Delete Picture 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete file' }).click();
  await expect(chosen.getByText('Picture 1')).toBeHidden();
});

test('a picture this browser cannot read becomes a tile that still opens', async ({ page }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'From the phone', [heic]);
  const tile = thumbnail(page, 'Open picture of From the phone');
  await expect(box(page, 'Open picture of From the phone')).toHaveText('Photo');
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

test('without a connection the box is a tile that cannot be opened', async ({ page }) => {
  const trip = await newTrip(page);
  await addByScreen(page, trip, 'Snorkel', [png('mask.png')]);
  await isLoaded(page, 'Open picture of Snorkel');
  await page.route('**/api/**', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('Files need a connection.')).toBeVisible();
  await expect(page.locator('.picture')).toContainText('Photo');
  await expect(thumbnail(page, 'Open picture of Snorkel')).toHaveCount(0);
});
