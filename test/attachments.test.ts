// Files on instructions: what is accepted, who may open them and when they are removed from storage.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_GUEST_LINK_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
} from '../shared/attachments';
import type { CreatedShareLink, ShareRole } from '../shared/share';
import type { Trip } from '../shared/trip';
import { sweepOrphans } from '../worker/files/sweep';
import { cleanFileName, contentDisposition, detectType } from '../worker/files/content';
import { call, errorOf, PDF, PNG, readJson, resetDatabase, signedInClient, signIn, testEnv } from './api';

let cookie: string;
let client: Awaited<ReturnType<typeof signedInClient>>;
let base: string;
let stopId: string;
let noteId: string;
let note: string;

beforeEach(async () => {
  await resetDatabase();
  cookie = await signIn();
  client = await signedInClient();
  const trip = await client.newTrip('Rome', 'Florence');
  base = `/api/trips/${trip.id}`;
  stopId = trip.stops[0]?.id ?? '';
  const added = await client.trip('POST', `${base}/stops/${stopId}/instructions`, { text: 'Tickets' });
  noteId = added.stops[0]?.instructions[0]?.id ?? '';
  note = `${base}/instructions/${noteId}`;
});

const upload = (
  body: Uint8Array<ArrayBuffer>,
  name = 'ticket.pdf',
  headers: Record<string, string> = { Cookie: cookie },
) => call('POST', `${note}/attachments?name=${encodeURIComponent(name)}`, { headers, rawBody: body });
const attachmentsOf = (trip: Trip) => trip.stops[0]?.instructions[0]?.attachments ?? [];
const storedKeys = async () => (await testEnv.FILES.list()).objects.map(({ key }) => key);

function sized(bytes: number) {
  const file = new Uint8Array(bytes);
  file.set(PDF);
  return file;
}

async function uploaded(body = PDF, name?: string) {
  const trip = await readJson<Trip>(await upload(body, name));
  return attachmentsOf(trip).at(-1)?.id ?? '';
}

async function guest(role: ShareRole) {
  const response = await client.send('POST', `${base}/share-links`, { guestName: role, role });
  const { token } = await readJson<CreatedShareLink>(response);
  return { Authorization: `Guest ${token}` };
}

describe('uploading', () => {
  it('stores the file and describes it in the trip', async () => {
    const response = await upload(PNG, 'photo.png');
    expect(response.status).toBe(201);
    const [file] = attachmentsOf(await readJson<Trip>(response));
    expect(file).toEqual({ id: file?.id, name: 'photo.png', contentType: 'image/png', size: PNG.length });
    expect(await storedKeys()).toHaveLength(1);
  });

  it('is larger than other requests may be, up to 10 MB of counted bytes', async () => {
    expect((await upload(sized(MAX_ATTACHMENT_BYTES))).status).toBe(201);
    const error = await errorOf(await upload(sized(MAX_ATTACHMENT_BYTES + 1)));
    expect(error).toMatchObject({ status: 400, code: 'invalid' });
    expect(await storedKeys()).toHaveLength(1);
  });

  it('does not believe a small Content-Length', async () => {
    const headers = { Cookie: cookie, 'Content-Length': '5' };
    expect((await upload(sized(MAX_ATTACHMENT_BYTES + 1), 'a.pdf', headers)).status).toBe(400);
    expect(await storedKeys()).toEqual([]);
  });

  it.each(['', 'GIF89a', '<html></html>', 'PK\u0003\u0004'])('refuses the content "%s"', async (content) => {
    const error = await errorOf(await upload(new TextEncoder().encode(content), 'fake.pdf'));
    expect(error).toMatchObject({ status: 400, code: 'invalid' });
    expect(await storedKeys()).toEqual([]);
  });

  it('holds 10 files per instruction, also when two arrive at once', async () => {
    for (let i = 0; i < 9; i += 1) await upload(PDF);
    const statuses = (await Promise.all([upload(PDF), upload(PDF)])).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 400]);
    expect((await upload(PDF)).status).toBe(400);
    expect(await storedKeys()).toHaveLength(10);
  });

  it('stops at the total size and keeps nothing of the refused file', async () => {
    await upload(PDF);
    await testEnv.DB.prepare('UPDATE attachments SET size = ?')
      .bind(MAX_TOTAL_ATTACHMENT_BYTES - 1)
      .run();
    expect((await errorOf(await upload(PDF))).message).toContain('no room');
    expect(await storedKeys()).toHaveLength(1);
  });

  it('removes the file again when the row cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const DB = new Proxy(testEnv.DB, {
      get(target, property) {
        if (property !== 'batch') return target.prepare.bind(target);
        return (statements: Parameters<typeof target.batch>[0]) =>
          // Reading a trip takes five statements; the write is the one that fails.
          statements.length === 5 ? target.batch(statements) : Promise.reject(new Error('D1 is down'));
      },
    });
    const response = await call('POST', `${note}/attachments`, {
      cookie,
      rawBody: PDF,
      env: { ...testEnv, DB },
    });
    expect(response.status).toBe(500);
    expect(await storedKeys()).toEqual([]);
  });
});

describe('opening', () => {
  it('sends the bytes with locked-down headers', async () => {
    const id = await uploaded(PDF, 'Vé "1" (x).pdf');
    const response = await client.send('GET', `${base}/attachments/${id}`);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="V_ _1_ (x).pdf"; filename*=UTF-8''V%C3%A9%20%221%22%20%28x%29.pdf`,
      // No sandbox: Chrome would refuse to show the PDF.
      'content-security-policy': "default-src 'none'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    });
  });

  it('keeps a photo in a sandbox', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    const id = await uploaded(png, 'photo.png');
    const response = await client.send('GET', `${base}/attachments/${id}`);
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
  });

  it('works for a guest only while their link is open', async () => {
    const id = await uploaded();
    const headers = await guest('view');
    const open = () => call('GET', `${base}/attachments/${id}`, { headers });
    expect((await open()).status).toBe(200);
    const later = await call('GET', `${base}/attachments/${id}`, {
      headers,
      dependencies: { now: () => new Date('2030-01-01') },
    });
    expect(later.status).toBe(410);
    expect((await open()).status).toBe(410);
  });

  it('does not reach a file through another trip', async () => {
    const id = await uploaded();
    const other = await client.newTrip('Oslo');
    expect((await client.send('GET', `/api/trips/${other.id}/attachments/${id}`)).status).toBe(404);
  });
});

describe('what a guest may do with files', () => {
  it('is adding, and deleting only their own', async () => {
    const owners = await uploaded();
    const headers = await guest('edit');
    const trip = await readJson<Trip>(await upload(PDF, 'mine.pdf', headers));
    expect(attachmentsOf(trip).map((file) => file.isMine)).toEqual([false, true]);
    const remove = (id: string | undefined) => call('DELETE', `${base}/attachments/${id}`, { headers });
    expect((await remove(owners)).status).toBe(403);
    expect((await remove(attachmentsOf(trip)[1]?.id)).status).toBe(200);
    expect(await storedKeys()).toHaveLength(1);
  });

  it('cannot delete their instruction once someone else added a file to it', async () => {
    const headers = await guest('edit');
    const path = `${base}/stops/${stopId}/instructions`;
    const added = await readJson<Trip>(await call('POST', path, { headers, body: { text: 'Mine' } }));
    note = `${base}/instructions/${added.stops[0]?.instructions[1]?.id}`;
    await upload(PDF);
    expect((await call('DELETE', note, { headers })).status).toBe(403);
    expect(await storedKeys()).toHaveLength(1);
  });

  it('is at most 100 MB per link, which does not limit the owner or another link', async () => {
    const headers = await guest('edit');
    await upload(PDF, 'a.pdf', headers);
    await testEnv.DB.prepare('UPDATE attachments SET size = ?')
      .bind(MAX_GUEST_LINK_ATTACHMENT_BYTES - PDF.length)
      .run();
    expect((await upload(PDF, 'b.pdf', headers)).status).toBe(201);
    expect((await errorOf(await upload(PDF, 'c.pdf', headers))).message).toContain('at most 100 MB');
    expect(await storedKeys()).toHaveLength(2);
    expect((await upload(PDF)).status).toBe(201);
    expect((await upload(PDF, 'd.pdf', await guest('edit'))).status).toBe(201);
  });

  it('is not adding with a view link', async () => {
    expect((await upload(PDF, 'a.pdf', await guest('view'))).status).toBe(403);
  });
});

describe('deleting', () => {
  it.each<[string, () => string]>([
    ['the file', () => ''],
    ['the instruction', () => note],
    ['the stop', () => `${base}/stops/${stopId}?confirm=true`],
    ['the trip', () => base],
  ])('%s removes it from storage', async (_what, path) => {
    const id = await uploaded();
    const response = await client.send('DELETE', path() || `${base}/attachments/${id}`);
    expect(response.ok).toBe(true);
    expect(await storedKeys()).toEqual([]);
  });

  it('keeps the files when the stop may not be deleted', async () => {
    await uploaded();
    await client.send('DELETE', `${base}/stops/${stopId}`);
    expect(await storedKeys()).toHaveLength(1);
  });
});

describe('the daily sweep', () => {
  const tomorrow = () => new Date(Date.now() + 25 * 60 * 60 * 1000);

  it('removes only old files that no attachment points at, page by page', async () => {
    await uploaded();
    const [kept] = await storedKeys();
    for (const key of ['orphan-1', 'orphan-2', 'orphan-3']) await testEnv.FILES.put(key, 'x');
    await sweepOrphans(testEnv, new Date(), 2);
    expect(await storedKeys()).toHaveLength(4);
    await sweepOrphans(testEnv, tomorrow(), 2);
    expect(await storedKeys()).toEqual([kept]);
  });

  it('continues where a bounded run stopped', async () => {
    for (let i = 10; i < 22; i += 1) await testEnv.FILES.put(`orphan-${i}`, 'x');
    // Ten pages of one file each are one run.
    await sweepOrphans(testEnv, tomorrow(), 1);
    expect(await storedKeys()).toHaveLength(2);
    await sweepOrphans(testEnv, tomorrow(), 1);
    expect(await storedKeys()).toEqual([]);
  });
});

describe('content rules', () => {
  const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

  it.each([
    ['%PDF-1.4', 'application/pdf'],
    ['\xff\xd8\xff\xe0', 'image/jpeg'],
    ['RIFF\0\0\0\0WEBPVP8 ', 'image/webp'],
    ['\0\0\0\x18ftypheic', 'image/heic'],
    ['\0\0\0\x18ftypavif', null],
    ['RIFF\0\0\0\0WAVE', null],
  ])('recognises %j', (content, type) => {
    expect(detectType(bytes(content))).toBe(type);
  });

  it('keeps names plain', () => {
    expect(cleanFileName(' ../a\r\nb\u202ecod.exe ')).toBe('.. a  b cod.exe');
    expect(cleanFileName(' \u0000 ')).toBe('file');
    expect([...cleanFileName('😀'.repeat(300))]).toHaveLength(200);
    expect(() => contentDisposition(cleanFileName('a\ud800b'))).not.toThrow();
  });
});
