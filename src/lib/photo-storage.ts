import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Folders that evidence photos are grouped in. */
export type PhotoCategory = 'pod' | 'reports';

/** Largest accepted photo. The client compresses to well under this. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** Raised when an uploaded photo is missing, too large, or not a valid JPEG. */
export class PhotoValidationError extends Error {}

/** Where evidence photos live. Swap the implementation to move to object storage. */
export interface PhotoStorage {
  /** Stores the photo and returns its public path (`/uploads/<category>/<sha256>.jpg`). */
  save(category: PhotoCategory, photo: Buffer): string;
  /** Returns the photo bytes, or null when the path is unknown or invalid. */
  read(publicPath: string): Buffer | null;
}

const DATA_URL_PATTERN = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;
const PUBLIC_PATH_PATTERN = /^\/uploads\/(pod|reports)\/([a-f0-9]{64}\.jpg)$/;
const CORRUPT_PHOTO = 'Foto tidak terbaca. Yuk ambil ulang fotonya sekali lagi.';

/** Whether a JPEG segment is needed to render the image; everything else may hold metadata. */
function isRenderingSegment(marker: number, body: Buffer): boolean {
  const isApplicationSegment = marker >= 0xe0 && marker <= 0xef;
  const isComment = marker === 0xfe;
  if (!isApplicationSegment && !isComment) {
    return true;
  }
  const isJfif = marker === 0xe0;
  const isColorProfile = marker === 0xe2 && body.subarray(0, 11).toString('latin1') === 'ICC_PROFILE';
  const isAdobeTransform = marker === 0xee;
  return isJfif || isColorProfile || isAdobeTransform;
}

/**
 * Rebuilds a JPEG without EXIF, XMP, comments or trailing bytes. Phones embed
 * GPS coordinates and device details there, which could identify a reporter.
 */
export function stripJpegMetadata(photo: Buffer): Buffer {
  if (photo.length < 4 || photo[0] !== 0xff || photo[1] !== 0xd8) {
    throw new PhotoValidationError(CORRUPT_PHOTO);
  }

  const kept: Buffer[] = [photo.subarray(0, 2)];
  let offset = 2;
  let hasImageData = false;

  while (offset + 1 < photo.length) {
    if (photo[offset] !== 0xff) {
      throw new PhotoValidationError(CORRUPT_PHOTO);
    }
    const marker = photo[offset + 1];
    if (marker === 0xff) {
      offset += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) {
      if (!hasImageData) {
        break;
      }
      kept.push(photo.subarray(offset, offset + 2));
      return Buffer.concat(kept);
    }
    if (offset + 4 > photo.length) {
      break;
    }

    let end = offset + 2 + photo.readUInt16BE(offset + 2);
    if (end > photo.length || end < offset + 4) {
      break;
    }
    const keep = isRenderingSegment(marker, photo.subarray(offset + 4, end));

    if (marker === 0xda) {
      hasImageData = true;
      // Compressed data runs until a marker other than a stuffed 0xFF00 or a restart marker.
      while (
        end + 1 < photo.length &&
        !(photo[end] === 0xff && photo[end + 1] !== 0 && (photo[end + 1] < 0xd0 || photo[end + 1] > 0xd7))
      ) {
        end += 1;
      }
    }
    if (keep) {
      kept.push(photo.subarray(offset, end));
    }
    offset = end;
  }

  throw new PhotoValidationError(CORRUPT_PHOTO);
}

/** Decodes and validates a `data:image/jpeg;base64,...` upload and removes its metadata. */
export function decodePhotoDataUrl(dataUrl: string): Buffer {
  // Check the size before decoding so oversized uploads are cheap to refuse.
  if (dataUrl.length > MAX_PHOTO_BYTES * 1.4) {
    throw new PhotoValidationError('Ukuran foto terlalu besar. Yuk coba foto ulang.');
  }
  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (!match) {
    throw new PhotoValidationError(CORRUPT_PHOTO);
  }
  return stripJpegMetadata(Buffer.from(match[1], 'base64'));
}

/**
 * Stores photos on the local disk under content-addressed names: the file name
 * is the SHA-256 of the bytes, so a swapped photo no longer matches its path.
 */
export function createLocalPhotoStorage(rootDirectory: string): PhotoStorage {
  return {
    save(category, photo) {
      const fileName = `${createHash('sha256').update(photo).digest('hex')}.jpg`;
      const directory = path.join(rootDirectory, category);
      mkdirSync(directory, { recursive: true });
      writeFileSync(path.join(directory, fileName), photo);
      return `/uploads/${category}/${fileName}`;
    },
    read(publicPath) {
      const match = PUBLIC_PATH_PATTERN.exec(publicPath);
      if (!match) {
        return null;
      }
      try {
        return readFileSync(path.join(rootDirectory, match[1], match[2]));
      } catch {
        return null;
      }
    },
  };
}

/** Returns the configured photo storage (`UPLOAD_DIR`, default `./uploads`). */
export function getPhotoStorage(): PhotoStorage {
  return createLocalPhotoStorage(process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads'));
}
