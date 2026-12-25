// Speaking into fields on a computer. The browser's recognition is replaced by one the test speaks through.
import type { Page } from '@playwright/test';
import { addInstruction, checkScreen, createTrip, expect, signIn, stop, test, unique } from './fixtures';

type Fake = {
  onresult: (event: unknown) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type Speaking = Window & { speech: Fake };

async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class Recognition {
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { speech: Recognition }).speech = this;
      }
      // The browser reports the end a moment later.
      stop() {
        setTimeout(() => this.onend?.());
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition });
  });
}

const say = (page: Page, words: string) =>
  page.evaluate((transcript) => {
    const { speech } = window as unknown as Speaking;
    speech.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
    speech.onend();
  }, words);

/** Words heard while the browser is still listening. */
const hear = (page: Page, words: string) =>
  page.evaluate((transcript) => {
    const { speech } = window as unknown as Speaking;
    speech.onresult({ results: [Object.assign([{ transcript }], { isFinal: false })] });
  }, words);

const mic = (page: Page, field: string) => page.getByRole('button', { name: `Dictate ${field}` });
const anyMic = (page: Page) => page.getByRole('button', { name: /^Dictate/ });

async function newTrip(page: Page) {
  const trip = await createTrip(page, {
    name: unique('Spoken'),
    startDate: '2048-04-10',
    stops: [stop('Rome')],
  });
  return addInstruction(page, trip, 0, { text: 'Visit the Forum' });
}

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false });

  test('search, a title and a list of points are filled by voice', async ({ page }) => {
    await fakeSpeech(page);
    const trip = await newTrip(page);
    const stopPath = `/trips/${trip.id}/stops/${trip.stops[0]?.id}`;

    await page.goto(stopPath);
    await mic(page, 'search').click();
    await expect(mic(page, 'search')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Listening')).toBeVisible();
    await say(page, 'forum.');
    await expect(page.getByRole('list', { name: 'Search results' }).getByRole('link')).toHaveCount(1);

    await page.goto(`/trips/${trip.id}/edit`);
    await page.getByRole('textbox', { name: 'Trip name' }).fill('Spring');
    await mic(page, 'trip name').click();
    await say(page, 'in Italy');
    await expect(page.getByRole('textbox', { name: 'Trip name' })).toHaveValue('Spring in Italy');

    await page.goto(`${stopPath}/instructions/new`);
    const text = page.getByRole('textbox', { name: 'What do you need to remember?' });
    for (const point of ['buy water', 'get a map']) {
      await mic(page, 'instruction').click();
      await say(page, point);
    }
    await expect(text).toHaveValue('buy water\nget a map');
    await mic(page, 'instruction').click();
    await page.keyboard.press('Escape');
    await expect(mic(page, 'instruction')).toHaveAttribute('aria-pressed', 'false');
    // Only the two free-text fields; not the link or the date.
    await expect(anyMic(page)).toHaveCount(2);
    await checkScreen(page, 'Instruction with mic');
  });

  test('one field listens at a time, and saving keeps what is still being heard', async ({ page }) => {
    await fakeSpeech(page);
    const trip = await newTrip(page);
    await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions/new`);
    await mic(page, 'instruction').click();
    await hear(page, 'collect the key');
    await mic(page, 'detail').click();
    await expect(mic(page, 'instruction')).toHaveAttribute('aria-pressed', 'false');
    await expect(mic(page, 'detail')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('textbox', { name: 'What do you need to remember?' })).toHaveValue(
      'collect the key',
    );
    await hear(page, 'at the desk');
    await page.getByRole('button', { name: 'Save instruction' }).click();
    await expect(page.getByRole('link', { name: 'collect the key at the desk' })).toBeVisible();

    await page.goto(`/trips/${trip.id}/edit`);
    const name = page.getByRole('textbox', { name: 'Trip name' });
    await name.fill('Spring');
    await mic(page, 'trip name').click();
    await hear(page, 'break');
    // As a person would: click behind the text, then press Enter.
    await name.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const savedName = async () =>
      ((await (await page.request.get(`/api/trips/${trip.id}`)).json()) as { name: string }).name;
    await expect.poll(savedName).toBe('Spring break');
  });

  test('typed text stays when permission is refused or the words do not fit', async ({ page }) => {
    await fakeSpeech(page);
    await page.goto('/new');
    const destination = page.getByRole('textbox', { name: 'Destination' });
    await destination.fill('Rom');
    await mic(page, 'destination').click();
    await page.evaluate(() => {
      const { speech } = window as unknown as Speaking;
      speech.onerror({ error: 'not-allowed' });
      speech.onend();
    });
    await expect(page.getByText('The microphone is blocked.')).toBeVisible();
    await mic(page, 'destination').click();
    await say(page, 'a'.repeat(300));
    await expect(page.getByText('That was too long for this field.')).toBeVisible();
    await expect(destination).toHaveValue(/^Rom a{196}$/);
  });

  test('a booking email and an emergency number are filled by voice', async ({ page }) => {
    await fakeSpeech(page);
    const trip = await newTrip(page);

    await page.goto(`/trips/${trip.id}/stops/${trip.stops[0]?.id}/edit`);
    const number = page.getByRole('textbox', { name: 'Emergency number (optional)' });
    await mic(page, 'emergency number').click();
    await say(page, '1 1 2.');
    await expect(number).toHaveValue('1 1 2');
    await mic(page, 'emergency number').click();
    await say(page, 'call the police');
    await expect(page.getByText('That did not sound like a telephone number.')).toBeVisible();
    await expect(number).toHaveValue('1 1 2');
    await mic(page, 'emergency number').click();
    await say(page, '911');
    await expect(number).toHaveValue('911');
    await checkScreen(page, 'Edit stop with mic');

    await page.goto(`/trips/${trip.id}`);
    await page.getByRole('link', { name: 'Add from a booking email' }).click();
    const email = page.getByRole('textbox', { name: 'Text of the booking email' });
    await mic(page, 'booking email').click();
    await say(page, 'Hotel Sol, 13 April');
    await expect(email).toHaveValue('Hotel Sol, 13 April');
    await checkScreen(page, 'Booking email with mic');
    // A paste that is too long is kept whole and reported, never cut short.
    await email.fill('a'.repeat(15_001));
    await page.getByRole('button', { name: 'Find bookings' }).click();
    await expect(page.getByText('The email is too long.')).toBeVisible();
    await expect(email).toHaveValue('a'.repeat(15_001));
  });

  test('there is no mic on the passcode, nor without speech support', async ({ page, context }) => {
    await fakeSpeech(page);
    await context.clearCookies();
    await page.goto('/');
    await expect(page.getByLabel('Passcode')).toBeVisible();
    await expect(anyMic(page)).toHaveCount(0);
    await signIn(page.request);
    await page.addInitScript(() =>
      Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined }),
    );
    await page.goto('/new');
    await expect(page.getByRole('textbox', { name: 'Destination' })).toBeVisible();
    await expect(anyMic(page)).toHaveCount(0);
  });
});

test('there is no mic on a phone, whose keyboard has one', async ({ page }) => {
  await fakeSpeech(page);
  await page.goto('/new');
  await expect(page.getByRole('textbox', { name: 'Destination' })).toBeVisible();
  await expect(anyMic(page)).toHaveCount(0);
});
