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
      stop() {
        this.onend?.();
      }
      abort() {}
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
