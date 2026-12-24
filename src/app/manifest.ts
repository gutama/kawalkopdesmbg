import type { MetadataRoute } from 'next';

/** Lets field staff add the app to their home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KawalKopdesMBG',
    short_name: 'KawalKopdes',
    description: 'Transparansi rantai pasok Koperasi Desa ke dapur SPPG untuk program MBG.',
    lang: 'id',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#047857',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
