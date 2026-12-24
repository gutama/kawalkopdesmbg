'use client';

import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';

/** Shows a stored evidence photo, or says so plainly when the file is not available. */
export function EvidencePhoto({ src, alt }: { readonly src: string; readonly alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-xs text-stone-600">
        <ImageOff className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>Berkas foto tidak tersedia (data contoh tidak menyertakan foto).</span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- already compressed on upload
    <img
      src={src}
      alt={alt}
      loading="lazy"
      ref={(element) => {
        // The error event can fire before React attaches its handler on a server-rendered page.
        if (element?.complete && element.naturalWidth === 0 && element.currentSrc) {
          setFailedSrc(src);
        }
      }}
      onError={() => setFailedSrc(src)}
      className="max-h-96 w-full rounded-xl border border-stone-200 bg-stone-100 object-contain"
    />
  );
}
