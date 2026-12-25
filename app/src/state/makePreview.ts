// The small square copy of a picture, made in the browser before it is sent.
import { centredSquare, PREVIEW_SIDE, PREVIEW_TYPE } from '../../../shared/attachments';

const QUALITY = 0.8;

/** Null when this browser cannot read the picture, as Chrome cannot read HEIC. */
export async function makePreview(picture: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(picture, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_SIDE;
    canvas.height = PREVIEW_SIDE;
    const context = canvas.getContext('2d');
    if (!context) return null;
    // JPEG has no transparency, which would otherwise turn black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, PREVIEW_SIDE, PREVIEW_SIDE);
    context.imageSmoothingQuality = 'high';
    const { x, y, side } = centredSquare(bitmap.width, bitmap.height);
    context.drawImage(bitmap, x, y, side, side, 0, 0, PREVIEW_SIDE, PREVIEW_SIDE);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, PREVIEW_TYPE, QUALITY));
  } catch {
    return null;
  }
}
