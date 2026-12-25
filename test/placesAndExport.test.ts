// The downloads.
import { beforeEach, describe, expect, it } from 'vitest';
import { call, errorOf, resetDatabase, signedInClient, signIn } from './api';

let cookie: string;
beforeEach(async () => {
  await resetDatabase();
  cookie = await signIn();
});

describe('GET /api/export', () => {
  it('downloads every trip as text or JSON', async () => {
    const { newTrip, send } = await signedInClient();
    const trip = await newTrip('Rome');
    const text = await send('GET', '/api/export?format=text');
    expect(text.headers.get('Content-Disposition')).toBe('attachment; filename="travel-plan.txt"');
    expect(text.headers.get('Content-Type')).toContain('text/plain');
    expect(await text.text()).toContain('Rome (2027-05-01 to 2027-05-03, 2 nights, Europe/Rome)');
    const json = await send('GET', '/api/export?format=json');
    expect(json.headers.get('Content-Disposition')).toBe('attachment; filename="travel-plan.json"');
    expect(await json.json()).toEqual({ trips: [trip], lists: [] });
  });

  it('refuses an unknown format', async () => {
    const error = await errorOf(await call('GET', '/api/export?format=pdf', { cookie }));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field: 'format' });
  });
});
