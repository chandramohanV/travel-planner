// Files attached to instructions: the limits and the accepted types.
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_INSTRUCTION = 10;
/** Keeps storage inside the free R2 allowance. */
export const MAX_TOTAL_ATTACHMENT_BYTES = 5 * 1024 * 1024 * 1024;
/** So that one shared link cannot use up the storage. */
export const MAX_GUEST_LINK_ATTACHMENT_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 200;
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
  /** Only in answers to a guest: whether their own link added it, so that they may delete it. */
  isMine?: boolean;
};
