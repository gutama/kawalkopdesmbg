/** Longest side of an uploaded photo, enough to read labels and scales. */
export const MAX_PHOTO_DIMENSION = 1280;
const JPEG_QUALITY = 0.7;

/**
 * Shrinks a photo in the browser and re-encodes it as JPEG before upload to
 * save mobile data. Re-encoding also drops EXIF data such as GPS location.
 */
export async function compressPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D is not available.');
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } finally {
    bitmap.close();
  }
}

/** Approximate decoded size of a base64 data URL, in kilobytes. */
export function dataUrlSizeKb(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.max(1, Math.round((base64.length * 3) / 4 / 1024));
}
