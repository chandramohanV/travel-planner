// What an uploaded file is, how much of it is read and what it is called.
import { MAX_FILE_NAME_LENGTH, type AttachmentType } from '../../shared/attachments';

type Signature = { type: AttachmentType; parts: [offset: number, text: string][] };

/** The first bytes of each accepted type, written as Latin-1 text. */
const SIGNATURES: Signature[] = [
  { type: 'application/pdf', parts: [[0, '%PDF-']] },
  { type: 'image/jpeg', parts: [[0, '\xff\xd8\xff']] },
  { type: 'image/png', parts: [[0, '\x89PNG\r\n\x1a\n']] },
  {
    type: 'image/webp',
    parts: [
      [0, 'RIFF'],
      [8, 'WEBP'],
    ],
  },
  ...['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'].map((brand): Signature => ({
    type: 'image/heic',
    parts: [[4, `ftyp${brand}`]],
  })),
];

/** The type the content shows, whatever the request or the name claims; null for anything else. */
export function detectType(bytes: Uint8Array): AttachmentType | null {
  const matches = ([offset, text]: [number, string]) =>
    [...text].every((character, i) => bytes[offset + i] === character.charCodeAt(0));
  return SIGNATURES.find(({ parts }) => parts.every(matches))?.type ?? null;
}

/** Reads a whole stream, counting as it goes; null as soon as it is longer than allowed. */
export async function readAtMost(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Control and direction-changing characters, and path separators. */
const UNSAFE_IN_NAMES = /[\p{Cc}\p{Cf}\p{Cs}/\\]/gu;

export function cleanFileName(name: string): string {
  const cleaned = [...name.replace(UNSAFE_IN_NAMES, ' ').trim()].slice(0, MAX_FILE_NAME_LENGTH).join('');
  return cleaned || 'file';
}

/** `inline` with an ASCII fallback and the real name encoded as in RFC 5987. */
export function contentDisposition(name: string): string {
  const fallback = name.replace(/[^ -~]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
