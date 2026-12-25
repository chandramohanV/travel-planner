// Files attached to instructions: the limits and the accepted types.
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_INSTRUCTION = 10;
/** Keeps storage inside the free R2 allowance. */
export const MAX_TOTAL_ATTACHMENT_BYTES = 5 * 1024 * 1024 * 1024;
/** So that one shared link cannot use up the storage. */
export const MAX_GUEST_LINK_ATTACHMENT_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 200;
/** The small square copy of a picture that lists show. */
export const PREVIEW_SIDE = 240;
export const PREVIEW_TYPE = 'image/jpeg';
export const MAX_PREVIEW_BYTES = 100 * 1024;
export const ATTACHMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
] as const;

export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];
export type Attachment = {
  id: string;
  name: string;
  contentType: AttachmentType;
  size: number;
  /** Whether there is a small copy. Missing in trips saved on a phone by an older version. */
  hasPreview?: boolean;
  /** Only in answers to a guest: whether their own link added it, so that they may delete it. */
  isMine?: boolean;
};

export function isPicture(contentType: string): boolean {
  return contentType.startsWith('image/');
}

/** The largest square in the middle of a picture of this size. */
export function centredSquare(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}
