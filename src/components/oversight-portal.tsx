import React from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { OversightReport } from '@/lib/oversight';
import { formatWib } from '@/lib/dates';
import { formatRupiah } from '@/lib/procurement';
import { DEMO_PERSONAS } from '@/lib/session';
import { cn } from '@/lib/utils';

const ACTION_LABELS: Readonly<Record<string, string>> = {
  PROCUREMENT_RECORDED: 'Pembelian dari petani dicatat',
  DISPATCH_CREATED: 'Surat Jalan diterbitkan',
  DELIVERY_VERIFIED: 'Pengiriman disahkan dapur',
  DELIVERY_REJECTED: 'Pengiriman ditolak dapur',
  PURCHASE_CONFIRMED: 'Petani menyatakan nota sesuai',
  PURCHASE_DISPUTED: 'Petani menyatakan nota tidak sesuai',
  REPORT_SUBMITTED: 'Laporan warga masuk',
  REPORT_TRIAGED: 'Laporan warga ditindaklanjuti',
};

const ENTITY_LABELS: Readonly<Record<string, string>> = {
  delivery: 'Pengiriman',
  delivery_item: 'Nota',
  community_report: 'Laporan',
};

/** A count that turns amber when it needs attention. */
function ConcernCell({ count }: { readonly count: number }) {
  return (
    <td
      className={cn(
        'px-3 py-3 text-right tabular-nums',
        count > 0 ? 'font-bold text-amber-800' : 'text-stone-500',
      )}
    >
      {count}
    </td>
  );
}

/** Read-only portal for BGN, Dinas Koperasi and BPKP auditors. */
export function OversightPortal({ report }: { readonly report: OversightReport }) {
  const { chain, compliance, disputes, events } = report;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
          Pengawasan Rantai Pasok MBG
        </h1>
        <p className="text-sm text-stone-600">
          Kepatuhan tiap koperasi, keberatan petani, dan keutuhan catatan transaksi.
        </p>
      </header>

      <section
        className={cn(
          'flex items-start gap-4 rounded-2xl border p-6',
          chain.valid ? 'border-emerald-300 bg-emerald-50' : 'border-red-400 bg-red-50',
        )}
      >
        {chain.valid ? (
          <ShieldCheck className="h-8 w-8 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : (
          <ShieldAlert className="h-8 w-8 shrink-0 text-red-700" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-stone-900">
            {chain.valid
              ? `${chain.eventCount} catatan transaksi utuh`
              : `Catatan #${chain.brokenEventId} tidak cocok`}
          </h2>
          {chain.valid ? (
            <p className="mt-1 break-all text-sm text-stone-700">
              Segel terakhir: <span className="font-mono text-xs">{chain.headHash}</span>
            </p>
          ) : (
            <p className="mt-1 text-sm font-semibold text-red-800">{chain.reason}</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-stone-900">Kepatuhan Koperasi</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs text-stone-600">
                <th className="py-3 pr-3">Koperasi</th>
                <th className="px-3 py-3 text-right">Disahkan</th>
                <th className="px-3 py-3 text-right">Di jalan</th>
                <th className="px-3 py-3 text-right">Nilai dikirim</th>
                <th className="px-3 py-3 text-right">Nilai diterima</th>
                <th className="px-3 py-3 text-right">Ditolak</th>
                <th className="px-3 py-3 text-right">Jumlah kurang</th>
                <th className="px-3 py-3 text-right">Di bawah acuan</th>
                <th className="px-3 py-3 text-right">Keberatan petani</th>
                <th className="py-3 pl-3 text-right">Laporan terbuka</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {compliance.map((row) => (
                <tr key={row.cooperativeId}>
                  <th scope="row" className="py-3 pr-3 font-semibold text-stone-900">
                    {row.cooperativeName}
                    <span className="block text-xs font-normal text-stone-500">{row.regency}</span>
                  </th>
                  <td className="px-3 py-3 text-right tabular-nums">{row.verifiedDeliveries}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{row.inTransitDeliveries}</td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatRupiah(row.dispatchedValue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatRupiah(row.acceptedValue)}
                  </td>
                  <ConcernCell count={row.rejectedDeliveries} />
                  <ConcernCell count={row.shortageLines} />
                  <ConcernCell count={row.belowBenchmarkLines} />
                  <ConcernCell count={row.disputedPurchases} />
                  <ConcernCell count={row.unresolvedReports} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-stone-900">Keberatan Petani</h2>
        {disputes.length > 0 ? (
          <ul className="mt-2 divide-y divide-stone-100">
            {disputes.map((dispute) => (
              <li key={dispute.itemId} className="py-4 text-sm">
                <p className="font-semibold text-stone-900">
                  {dispute.farmerName}, {dispute.cooperativeName}
                </p>
                <p className="text-stone-600">
                  {dispute.commodityName}, {dispute.quantity.toLocaleString('id-ID')} {dispute.unit}{' '}
                  dengan harga {formatRupiah(dispute.unitPrice)}/{dispute.unit}
                </p>
                <p className="mt-1 text-stone-900">{dispute.note}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-stone-600">Belum ada keberatan dari petani.</p>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-stone-900">Catatan Transaksi Terbaru</h2>
        {events.length > 0 ? (
          <ol className="mt-2 divide-y divide-stone-100">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:justify-between sm:gap-6"
              >
                <div>
                  <p className="font-semibold text-stone-900">
                    {ACTION_LABELS[event.action] ?? event.action}
                  </p>
                  <p className="text-xs text-stone-600">
                    {ENTITY_LABELS[event.entityType] ?? event.entityType} #{event.entityId}, oleh{' '}
                    {DEMO_PERSONAS.find((p) => p.role === event.actorRole)?.roleLabel ??
                      event.actorRole}
                  </p>
                </div>
                <div className="text-xs text-stone-600 sm:text-right">
                  <p>{formatWib(event.occurredAt, '')}</p>
                  <p className="font-mono" title={event.hash}>
                    {event.hash.slice(0, 16)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-stone-600">
            Belum ada transaksi yang tercatat sejak pencatatan ini aktif.
          </p>
        )}
      </section>
    </div>
  );
}
