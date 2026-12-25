// Files attached to instructions: the limits and the accepted types.
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_INSTRUCTION = 10;
/** Keeps storage inside the free R2 allowance. */
export const MAX_TOTAL_ATTACHMENT_BYTES = 5 * 1024 * 1024 * 1024;
/** So that one shared link cannot use up the storage. */
export const MAX_GUEST_LINK_ATTACHMENT_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 200;
/** The small copy of a picture that lists show: the whole picture, scaled to fit within these. */
export const PREVIEW_MAX_WIDTH = 360;
export const PREVIEW_MAX_HEIGHT = 264;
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

/** The size of the preview of a picture: its own proportions, never larger than it is. */
export function previewSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, PREVIEW_MAX_WIDTH / width, PREVIEW_MAX_HEIGHT / height);
  // A canvas needs at least one pixel, which a very long strip would otherwise round away.
  const scaled = (length: number) => Math.max(1, Math.round(length * scale));
  return { width: scaled(width), height: scaled(height) };
}
