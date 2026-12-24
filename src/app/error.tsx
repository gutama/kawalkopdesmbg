'use client';

import React from 'react';
import { PageShell } from '@/components/page-shell';

/** Shown when a page cannot load, instead of stale or sample figures. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <PageShell>
      <section role="alert" className="rounded-2xl border border-red-200 bg-white p-8 text-center">
        <h1 className="text-lg font-bold text-stone-900">Data belum bisa dimuat</h1>
        <p className="mt-2 text-sm text-stone-600">
          Sepertinya ada gangguan. Yuk coba sekali lagi.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 min-h-12 rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white hover:bg-emerald-800"
        >
          Coba Lagi
        </button>
      </section>
    </PageShell>
  );
}
