// Photos and files on instructions, for the owner and for a guest while their link is open.
import type { Page } from '@playwright/test';
import type { Trip } from '../shared/trip';
import { addInstruction, checkScreen, createTrip, expect, PIXEL, stop, test, unique } from './fixtures';

const pass = { name: 'boarding pass.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') };

async function newTrip(page: Page): Promise<Trip> {
  return createTrip(page, { name: unique('Files'), startDate: '2046-04-10', stops: [stop('Rome')] });
}

const chooser = (page: Page) => page.getByLabel('Choose photos or files');

test('a file is added with a new instruction, opened and deleted', async ({ page }) => {
  const trip = await newTrip(page);
  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill('Show the pass');

  await chooser(page).setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: PIXEL });
  await expect(page.getByText('song.mp3 was not added. Choose a PDF or a photo')).toBeVisible();
  const huge = Buffer.alloc(10 * 1024 * 1024 + 1);
  await chooser(page).setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: huge });
  await expect(page.getByText('big.png was not added. Choose a file of at most 10 MB.')).toBeVisible();

  await chooser(page).setInputFiles(pass);
  await expect(page.getByText('Added when you save')).toBeVisible();
  await checkScreen(page, 'Instruction with a file');
  await page.getByRole('button', { name: 'Save instruction' }).click();

  const link = page.getByRole('link', { name: pass.name });
  await expect(link).toBeVisible();
  const opened = await page.request.get((await link.getAttribute('href')) ?? '');
  expect(await opened.body()).toEqual(pass.buffer);

  await page.getByRole('link', { name: /^Show the pass/ }).click();
  await page.getByRole('button', { name: `Delete ${pass.name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete file' }).click();
  await expect(link).toBeHidden();
});

test('a failed upload keeps the file, and saving again does not add the text twice', async ({ page }) => {
  const trip = await newTrip(page);
  await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions/new`);
  await page.getByLabel('What do you need to remember?').fill('Once only');
  await chooser(page).setInputFiles(pass);
  await page.route('**/attachments?*', (route) => route.abort());
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByText('The instruction is saved. This needs a connection.')).toBeVisible();
  await expect(page.getByText('Added when you save')).toBeVisible();
  await page.unroute('**/attachments?*');
  await page.getByRole('button', { name: 'Save instruction' }).click();
  await expect(page.getByRole('link', { name: pass.name })).toBeVisible();
  await expect(page.getByText('Once only')).toHaveCount(1);
});

test('a guest opens a file only while their link is open', async ({ page, browser }) => {
  const trip = await addInstruction(page, await newTrip(page), 0, { text: 'Read the voucher' });
  const instructionId = trip.stops[0]?.instructions[0]?.id;
  const upload = await page.request.post(
    `/api/trips/${trip.id}/instructions/${instructionId}/attachments?name=voucher.pdf`,
    { data: pass.buffer, headers: { 'Content-Type': pass.mimeType } },
  );
  const attachmentId = ((await upload.json()) as Trip).stops[0]?.instructions[0]?.attachments?.[0]?.id;
  const shared = await page.request.post(`/api/trips/${trip.id}/share-links`, {
    data: { guestName: 'Tom', role: 'view' },
  });
  const { link, token } = (await shared.json()) as { link: { id: string }; token: string };

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const guest = await context.newPage();
  await guest.goto(`/g#${token}`);
  await guest.getByRole('button', { name: 'voucher.pdf' }).click();
  await expect(guest.getByRole('link', { name: 'Open voucher.pdf' })).toHaveAttribute('href', /^blob:/);
  const download = guest.waitForEvent('download');
  await guest.getByRole('link', { name: 'Save voucher.pdf' }).click();
  expect((await download).suggestedFilename()).toBe('voucher.pdf');
  await checkScreen(guest, 'Guest with a file');

  await page.request.delete(`/api/trips/${trip.id}/share-links/${link.id}`);
  const refused = await guest.request.get(`/api/trips/${trip.id}/attachments/${attachmentId}`, {
    headers: { Authorization: `Guest ${token}` },
  });
  expect(refused.status()).toBe(410);
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await context.close();
});
