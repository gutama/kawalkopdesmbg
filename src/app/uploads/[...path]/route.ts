import { getPhotoStorage } from '@/lib/photo-storage';

/** Serves stored evidence photos. Names are content hashes, so responses never change. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  const photo = getPhotoStorage().read(`/uploads/${path.join('/')}`);
  if (!photo) {
    return new Response('Foto tidak ditemukan.', { status: 404 });
  }
  return new Response(new Uint8Array(photo), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
