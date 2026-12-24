// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET } from '@/app/uploads/[...path]/route';
import {
  MAX_PHOTO_BYTES,
  PhotoValidationError,
  createLocalPhotoStorage,
  decodePhotoDataUrl,
  getPhotoStorage,
  stripJpegMetadata,
} from '@/lib/photo-storage';
import { TEST_PHOTO } from './helpers/photo';

const PHOTO = Buffer.from(TEST_PHOTO.split(',')[1], 'base64');

/** Builds one JPEG segment. */
function segment(marker: number, content: string): Buffer {
  const body = Buffer.from(content, 'latin1');
  const header = Buffer.from([0xff, marker, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([header, body]);
}

describe('Evidence photo storage', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'photo-test-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('removes EXIF, comments and trailing bytes but keeps the image itself', () => {
    const tagged = Buffer.concat([
      PHOTO.subarray(0, 2),
      segment(0xe1, 'Exif\0\0GPS -6.5716,107.7587'),
      segment(0xfe, 'Ponsel milik Dedi'),
      PHOTO.subarray(2),
      Buffer.from('trailing secret'),
    ]);
    const clean = stripJpegMetadata(tagged);
    expect(clean.equals(PHOTO)).toBe(true);
  });

  it('refuses anything that is not a complete JPEG of a sensible size', () => {
    const invalid = [
      'https://example.com/foto.jpg',
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/svg+xml;base64,PHN2Zz4=',
      `data:image/jpeg;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`,
      `data:image/jpeg;base64,${PHOTO.subarray(0, PHOTO.length - 20).toString('base64')}`,
      `data:image/jpeg;base64,${PHOTO.subarray(0, 40).toString('base64')}`,
      `data:image/jpeg;base64,${'A'.repeat(MAX_PHOTO_BYTES * 1.5)}`,
    ];
    for (const dataUrl of invalid) {
      expect(() => decodePhotoDataUrl(dataUrl)).toThrow(PhotoValidationError);
    }
  });

  it('names files by content, so the same photo is stored once', () => {
    const storage = createLocalPhotoStorage(root);
    const photoPath = storage.save('pod', PHOTO);
    expect(photoPath).toMatch(/^\/uploads\/pod\/[a-f0-9]{64}\.jpg$/);
    expect(storage.save('pod', PHOTO)).toBe(photoPath);
    expect(readdirSync(path.join(root, 'pod'))).toHaveLength(1);
    expect(storage.read(photoPath)?.equals(PHOTO)).toBe(true);
  });

  it('never reads outside the upload folder', () => {
    const storage = createLocalPhotoStorage(root);
    for (const attempt of [
      '/uploads/../package.json',
      '/uploads/pod/../../package.json',
      '/uploads/pod/%2e%2e/secret.jpg',
      `/uploads/lain/${'a'.repeat(64)}.jpg`,
      `/uploads/pod/${'a'.repeat(64)}.jpg`,
    ]) {
      expect(storage.read(attempt)).toBeNull();
    }
  });

  it('serves stored photos over HTTP and answers 404 for unknown ones', async () => {
    const photoPath = getPhotoStorage().save('reports', PHOTO);
    const request = new Request(`http://localhost${photoPath}`);
    const found = await GET(request, {
      params: Promise.resolve({ path: photoPath.split('/').slice(2) }),
    });
    expect(found.status).toBe(200);
    expect(found.headers.get('Content-Type')).toBe('image/jpeg');
    expect(Buffer.from(await found.arrayBuffer()).equals(PHOTO)).toBe(true);

    const missing = await GET(request, {
      params: Promise.resolve({ path: ['pod', '..', '..', 'package.json'] }),
    });
    expect(missing.status).toBe(404);
  });
});
