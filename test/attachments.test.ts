// Files on instructions: what is accepted, who may open them and when they are removed from storage.
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_GUEST_LINK_ATTACHMENT_BYTES,
  MAX_PREVIEW_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  previewSize,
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
    expect(file).toEqual({
      id: file?.id,
      name: 'photo.png',
      contentType: 'image/png',
      size: PNG.length,
      hasPreview: false,
    });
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

describe('previews', () => {
  const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const previewPath = (id: string, trip = base) => `${trip}/attachments/${id}/preview`;
  const put = (id: string, body = JPEG, headers: Record<string, string> = { Cookie: cookie }) =>
    call('PUT', previewPath(id), { headers, rawBody: body });
  const picture = () => uploaded(PNG, 'photo.png');
  const jpegOf = (bytes: number) => {
    const file = new Uint8Array(bytes);
    file.set(JPEG);
    return file;
  };

  it('is stored, told in the trip without its key and served locked down', async () => {
    const id = await picture();
    const response = await put(id);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(attachmentsOf(JSON.parse(text) as Trip)).toEqual([
      { id, name: 'photo.png', contentType: 'image/png', size: PNG.length, hasPreview: true },
    ]);
    for (const key of await storedKeys()) expect(text).not.toContain(key);

    const served = await client.send('GET', previewPath(id));
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(JPEG);
    expect(Object.fromEntries(served.headers)).toMatchObject({
      'content-type': 'image/jpeg',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    });
    const original = await client.send('GET', `${base}/attachments/${id}`);
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(PNG);
  });

  it('is left out of the export', async () => {
    await put(await picture());
    expect(await (await client.send('GET', '/api/export?format=json')).text()).not.toContain('hasPreview');
  });

  it('is not found while there is none', async () => {
    expect((await client.send('GET', previewPath(await picture()))).status).toBe(404);
  });

  it('is a JPEG of at most 100 KB, counted while reading', async () => {
    const id = await picture();
    for (const body of [PNG, PDF, new Uint8Array(), jpegOf(MAX_PREVIEW_BYTES + 1)]) {
      expect((await errorOf(await put(id, body))).message).toContain('JPEG picture');
    }
    const small = { Cookie: cookie, 'Content-Length': '5' };
    expect((await put(id, jpegOf(MAX_PREVIEW_BYTES + 1), small)).status).toBe(400);
    expect(await storedKeys()).toHaveLength(1);
    expect((await put(id, jpegOf(MAX_PREVIEW_BYTES))).status).toBe(200);
  });

  it('is only for a picture', async () => {
    expect((await put(await uploaded())).status).toBe(400);
    expect(await storedKeys()).toHaveLength(1);
  });

  it('is set once, also when two arrive at once', async () => {
    const id = await picture();
    const statuses = (await Promise.all([put(id), put(id)])).map((response) => response.status);
    expect(statuses.sort()).toEqual([200, 400]);
    expect((await put(id)).status).toBe(400);
    expect(await storedKeys()).toHaveLength(2);
  });

  it('counts in the total limit, for itself and for later files', async () => {
    const first = await picture();
    const second = await picture();
    await testEnv.DB.prepare('UPDATE attachments SET size = ? WHERE id = ?')
      .bind(MAX_TOTAL_ATTACHMENT_BYTES - PNG.length - JPEG.length, first)
      .run();
    expect((await put(second, jpegOf(JPEG.length + 1))).status).toBe(400);
    expect(await storedKeys()).toHaveLength(2);
    expect((await put(second)).status).toBe(200);
    expect((await errorOf(await upload(PDF))).message).toContain('no room');
    expect(await storedKeys()).toHaveLength(3);
  });

  it("counts in the link's limit, for itself and for later files", async () => {
    const headers = await guest('edit');
    await upload(PNG, 'a.png', headers);
    const trip = await readJson<Trip>(await upload(PNG, 'b.png', headers));
    const [first, second] = attachmentsOf(trip).map((file) => file.id);
    await testEnv.DB.prepare('UPDATE attachments SET size = ? WHERE id = ?')
      .bind(MAX_GUEST_LINK_ATTACHMENT_BYTES - PNG.length - JPEG.length, first)
      .run();
    expect((await put(second ?? '', jpegOf(JPEG.length + 1), headers)).status).toBe(400);
    expect((await put(second ?? '', JPEG, headers)).status).toBe(200);
    expect((await errorOf(await upload(PDF, 'c.pdf', headers))).message).toContain('at most 100 MB');
    expect(await storedKeys()).toHaveLength(3);
  });

  it('is added by an edit guest only to a picture of their own link', async () => {
    const owners = await picture();
    const headers = await guest('edit');
    const trip = await readJson<Trip>(await upload(PNG, 'mine.png', headers));
    const mine = attachmentsOf(trip)[1]?.id ?? '';
    expect((await put(owners, JPEG, headers)).status).toBe(403);
    expect((await put(mine, JPEG, await guest('edit'))).status).toBe(403);
    expect((await put(mine, JPEG, await guest('view'))).status).toBe(403);
    expect((await put(mine, JPEG, headers)).status).toBe(200);
    expect(await storedKeys()).toHaveLength(3);
  });

  it('is read by a view guest only while their link is open', async () => {
    const id = await picture();
    await put(id);
    const headers = await guest('view');
    const open = () => call('GET', previewPath(id), { headers });
    expect((await open()).status).toBe(200);
    const later = await call('GET', previewPath(id), {
      headers,
      dependencies: { now: () => new Date('2030-01-01') },
    });
    expect(later.status).toBe(410);
    expect((await open()).status).toBe(410);
    expect((await put(id, JPEG, headers)).status).toBe(410);
  });

  it('is not reached through another trip', async () => {
    const id = await picture();
    await put(id);
    const other = await client.newTrip('Oslo');
    const otherBase = `/api/trips/${other.id}`;
    expect((await client.send('GET', previewPath(id, otherBase))).status).toBe(404);
    const headers = await guest('view');
    const shared = await client.send('POST', `${otherBase}/share-links`, { guestName: 'x', role: 'edit' });
    const { token } = await readJson<CreatedShareLink>(shared);
    const outsider = { Authorization: `Guest ${token}` };
    expect((await call('GET', previewPath(id), { headers: outsider })).status).toBe(404);
    expect((await call('GET', previewPath(id, otherBase), { headers: outsider })).status).toBe(404);
    expect((await put(id, JPEG, outsider)).status).toBe(404);
    expect((await call('GET', previewPath(id), { headers })).status).toBe(200);
  });

  it.each<[string, () => string]>([
    ['the file', () => ''],
    ['the instruction', () => note],
    ['the stop', () => `${base}/stops/${stopId}?confirm=true`],
    ['the trip', () => base],
  ])('goes when %s is deleted', async (_what, path) => {
    const id = await picture();
    await put(id);
    const response = await client.send('DELETE', path() || `${base}/attachments/${id}`);
    expect(response.ok).toBe(true);
    expect(await storedKeys()).toEqual([]);
  });

  it('survives the sweep while in use, and an unused one does not', async () => {
    await put(await picture());
    const used = await storedKeys();
    await testEnv.FILES.put('left-over-preview', 'x');
    await sweepOrphans(testEnv, new Date(Date.now() + 25 * 60 * 60 * 1000), 1);
    expect(await storedKeys()).toEqual(used);
  });

  it('forgotten by migration 0007 can be made again, and the sweep removes the old one', async () => {
    const id = await picture();
    await put(id);
    const migrations = env.TEST_MIGRATIONS as { name: string; queries: string[] }[];
    const forget = migrations.find(({ name }) => name.startsWith('0007'))?.queries ?? [];
    expect(forget).not.toEqual([]);
    for (const query of forget) await testEnv.DB.prepare(query).run();
    expect((await client.send('GET', previewPath(id))).status).toBe(404);
    expect((await put(id)).status).toBe(200);
    expect(await storedKeys()).toHaveLength(3);

    await sweepOrphans(testEnv, new Date(), 1);
    expect(await storedKeys()).toHaveLength(3);
    await sweepOrphans(testEnv, new Date(Date.now() + 25 * 60 * 60 * 1000), 1);
    expect(await storedKeys()).toHaveLength(2);
    const original = await client.send('GET', `${base}/attachments/${id}`);
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(PNG);
  });

  it.each([
    ['a wide picture', [900, 300], [360, 120]],
    ['a square one', [600, 600], [264, 264]],
    ['a tall one', [300, 900], [88, 264]],
    ['a small one, never enlarged', [100, 50], [100, 50]],
    ['a very long strip', [10000, 2], [360, 1]],
  ] as const)('keeps the proportions of %s', (_what, [width, height], [fitWidth, fitHeight]) => {
    expect(previewSize(width, height)).toEqual({ width: fitWidth, height: fitHeight });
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
