import React from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/page-shell';

/** 404 page. */
export default function NotFoundPage() {
  return (
    <PageShell>
      <section className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <h1 className="text-lg font-bold text-stone-900">Halaman tidak ditemukan</h1>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white hover:bg-emerald-800"
        >
          Kembali ke Dashboard
        </Link>
      </section>
    </PageShell>
  );
}
