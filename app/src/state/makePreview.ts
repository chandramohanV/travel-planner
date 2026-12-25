// The small copy of a picture, made in the browser before it is sent.
import { MAX_PREVIEW_BYTES, PREVIEW_TYPE, previewSize } from '../../../shared/attachments';

const QUALITY = 0.8;
/** For the rare picture whose preview is otherwise too large to be accepted. */
const LOWER_QUALITY = 0.6;

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, PREVIEW_TYPE, quality));
}

/** Null when this browser cannot read the picture, as Chrome cannot read HEIC. */
export async function makePreview(picture: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(picture, { imageOrientation: 'from-image' });
    const { width, height } = previewSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    // JPEG has no transparency, which would otherwise turn black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const preview = await toJpeg(canvas, QUALITY);
    if (!preview || preview.size <= MAX_PREVIEW_BYTES) return preview;
    return await toJpeg(canvas, LOWER_QUALITY);
  } catch {
    return null;
  }
}
